import { SCALE, computeWeightedConsensus, detectWeightCopying, detectCollusionCluster, computeEmissionSplit } from '../vendor/taoguard.js';

const el = id => document.getElementById(id);
const set = (id, text) => { el(id).textContent = text; };
const settings = { validators: 9, cartel: 35, kappa: 50, similarity: 98 };
const minerNames = ['Quartz', 'Atlas', 'Vega', 'Relay-X'];
const target = minerNames.length - 1;
const total = 1_000_001n;
const validatorSignal = SCALE / 2n;
const stageNames = ['ATTACK', 'DEFENSE', 'DETECTION', 'PROOF'];
const stageButtons = [...document.querySelectorAll('[data-step]')];
const oneDecimal = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat('en-US');
const percent = x => `${oneDecimal.format(Number(x) * 100 / Number(SCALE))}%`;
const bpsPercent = x => `${oneDecimal.format(x / 100)}%`;
const svgPct = x => Number(x) * 100 / Number(SCALE);
const sum = xs => xs.reduce((result, x) => result + x, 0n);
let snapshot;
let stage = 0;
let raf = null;
let startTime = 0;
let elapsed = 0;
let lastSecond = -1;

function allocate(amount, count) {
  if (!count) return [];
  const q = Math.floor(amount / count);
  return Array.from({ length: count }, (_, i) => BigInt(q + (i < amount % count ? 1 : 0)));
}

function scenario({ validators, cartel }) {
  const cartelCount = cartel === 0 ? 0 : Math.max(2, Math.floor(validators / 3));
  const honestCount = validators - cartelCount;
  const stakes = [...allocate(cartel * 100, cartelCount), ...allocate(10_000 - cartel * 100, honestCount)];
  // 60-point steps in a simplex grid keep non-cartel profiles distinct, all with zero Relay-X weight.
  const weights = stakes.map((_, i) => {
    if (i < cartelCount) return [100n, 0n, 0n, 900n];
    const j = i - cartelCount;
    const first = 170n + 60n * BigInt(j % 5);
    const second = 190n + 60n * BigInt(Math.floor(j / 5));
    return [first, second, 1000n - first - second, 0n];
  });
  return { stakes, weights, cartelCount };
}

function drawChart(consensus) {
  el('chart').innerHTML = minerNames.map((name, i) => {
    const raw = consensus.naiveScores[i];
    const safe = consensus.clippedScores[i];
    const cap = consensus.caps[i];
    // Fixed literals and numeric values only; no external or user-provided HTML.
    return `<div class="chart-row ${i === target ? 'target' : ''}">
      <span class="miner-name">${name}</span>
      <svg role="img" aria-label="${name}: naive ${percent(raw)}, clipped ${percent(safe)}, cap ${percent(cap)}" viewBox="0 0 100 24" preserveAspectRatio="none">
        <path d="M0 0v24M25 0v24M50 0v24M75 0v24M100 0v24" stroke="#334258" stroke-width="1" vector-effect="non-scaling-stroke"/>
        <rect y="3" width="${svgPct(raw)}" height="7" fill="#ffb980"/>
        <rect y="14" width="${svgPct(safe)}" height="7" fill="#70f1bc"/>
        <path d="M${svgPct(cap)} 1v22" stroke="#b9a6ff" stroke-linecap="round" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
      </svg><span class="chart-values" aria-hidden="true">${percent(raw)} / <b>${percent(safe)}</b></span></div>`;
  }).join('');
}

function renderNarration() {
  if (!snapshot) return;
  const { consensus, copyPairs, candidates, split, inputs, cartelCount } = snapshot;
  const cap = consensus.caps[target];
  const messages = [
    cartelCount ? `${cartelCount} simulated validators copy a vote for Relay-X. With ${inputs.cartel}% of stake, they lift its naive score to ${percent(consensus.naiveScores[target])}.` : 'There is no cartel stake in this scenario. Raise cartel stake to see copied votes move the naive score.',
    `A vote needs ${inputs.kappa}% stake backing to set the cap. Relay-X’s cap is ${percent(cap)}; its score goes from ${percent(consensus.naiveScores[target])} to ${percent(consensus.clippedScores[target])}.${inputs.cartel >= inputs.kappa ? ' Here the cartel meets κ, so clipping cannot remove its outlier weight.' : ''}`,
    `${copyPairs.length} matching ${copyPairs.length === 1 ? 'pair' : 'pairs'} and ${candidates.length} outlier ${candidates.length === 1 ? 'cluster' : 'clusters'} at this threshold. These signals warrant review, not automatic penalties.`,
    `${integer.format(split.miner)} miner + ${integer.format(split.validator)} validator + ${integer.format(split.dust)} dust = ${integer.format(total)} units. Lean proves conservation for all nonnegative integer inputs.`,
  ];
  set('stage-tag', `0${stage + 1} / ${stageNames[stage]}`);
  if (el('narration').textContent !== messages[stage]) set('narration', messages[stage]);
}

function showStage(index, emphasize = true) {
  stage = index;
  stageButtons.forEach((button, i) => {
    if (index === i) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  });
  ['naive', 'clipped', 'signal-card', 'ledger-panel'].forEach((id, i) => {
    el(id).closest('.panel').classList.toggle('demo-highlight', emphasize && i === index);
  });
  renderNarration();
}

function render() {
  const inputs = Object.fromEntries(Object.keys(settings).map(id => [id, Number(el(id).value)]));
  for (const [id, value] of Object.entries(inputs)) set(`${id}-value`, `${value}${id === 'validators' ? '' : '%'}`);
  const { stakes, weights, cartelCount } = scenario(inputs);
  const consensus = computeWeightedConsensus(stakes, weights, BigInt(inputs.kappa), 100n);
  const copyPairs = detectWeightCopying(weights, inputs.similarity * 100);
  const candidates = detectCollusionCluster(stakes, weights, 2000, inputs.similarity * 100);
  const minerSignal = sum(consensus.clippedScores);
  const split = computeEmissionSplit(minerSignal, validatorSignal, total);
  snapshot = { model: 'taoguard-audit-v1', scope: 'local simulation', inputs, minerNames, cartelCount, stakes, weights,
    scale: SCALE, consensus, copyPairs, candidates, minerSignal, validatorSignal, total, split };
  set('naive', percent(consensus.naiveScores[target]));
  set('clipped', percent(consensus.clippedScores[target]));
  set('delta', `${oneDecimal.format(svgPct(consensus.naiveScores[target] - consensus.clippedScores[target]))} points removed from Relay-X`);
  set('audit-signal', candidates.length ? `${candidates.length} ${candidates.length === 1 ? 'cluster' : 'clusters'}` : 'No cluster');
  set('audit-detail', `${copyPairs.length} matching vote ${copyPairs.length === 1 ? 'pair' : 'pairs'}`);
  set('alert', candidates.length ? 'REVIEW' : 'NO CLUSTER');
  el('alert').classList.toggle('alert', candidates.length > 0);
  const strongest = candidates.reduce((best, current) => !best || current.stakeShareBps > best.stakeShareBps ? current : best, null);
  set('cluster-detail', strongest ? `Largest candidate: ${strongest.validators.map(i => `V${i + 1}`).join(', ')} hold ${bpsPercent(strongest.stakeShareBps)} of stake and favor ${minerNames[strongest.miner]} by at least ${oneDecimal.format(strongest.outlierGapBps / 100)} points over the outsider median.` : `${copyPairs.length} matching vote ${copyPairs.length === 1 ? 'pair' : 'pairs'}. No candidate meets the stake and outsider-gap rules.`);
  set('stake-hint', inputs.cartel >= inputs.kappa ? 'The cartel clears κ. Strong enough coordinated stake can survive clipping.' : 'The cartel is below κ. Try increasing cartel stake until it meets κ.');
  for (const [id, amount] of Object.entries({ ...split, total })) set(id, integer.format(amount));
  set('conservation', split.miner + split.validator + split.dust === total ? 'CONSERVES' : 'MISMATCH');
  drawChart(consensus);
  renderNarration();
}

function setClock(ms) {
  const second = Math.floor(ms / 1000);
  if (lastSecond !== second) set('timer', `${String(second).padStart(2, '0')} / 15s`);
  lastSecond = second;
  el('progress-fill').style.width = `${ms / 150}%`;
}

function stopDemo(label = 'Run 15s Judge Demo') {
  if (raf !== null) cancelAnimationFrame(raf);
  raf = null;
  el('pause').hidden = true;
  set('pause', 'Pause');
  el('run').innerHTML = `<span aria-hidden="true">▶</span> ${label}`;
}

function tick(now) {
  elapsed = Math.min(15000, now - startTime);
  const index = Math.min(3, Math.floor(elapsed / 3750));
  if (index !== stage) showStage(index);
  setClock(elapsed);
  if (elapsed < 15000) raf = requestAnimationFrame(tick);
  else stopDemo('Replay 15s Judge Demo');
}

function resetInputs() {
  for (const [id, value] of Object.entries(settings)) el(id).value = String(value);
  render();
}

el('run').addEventListener('click', () => {
  stopDemo('Restart 15s Judge Demo');
  resetInputs();
  showStage(0);
  elapsed = 0;
  setClock(elapsed);
  el('pause').hidden = false;
  startTime = performance.now();
  raf = requestAnimationFrame(tick);
});
el('pause').addEventListener('click', () => {
  if (raf !== null) {
    cancelAnimationFrame(raf);
    raf = null;
    set('pause', 'Resume');
  } else {
    startTime = performance.now() - elapsed;
    raf = requestAnimationFrame(tick);
    set('pause', 'Pause');
  }
});
stageButtons.forEach((button, i) => button.addEventListener('click', () => {
  stopDemo();
  setClock(i * 3750);
  showStage(i);
}));
for (const id of Object.keys(settings)) el(id).addEventListener('input', () => {
  stopDemo();
  setClock(0);
  render();
});
el('reset').addEventListener('click', () => {
  stopDemo();
  setClock(0);
  resetInputs();
  showStage(0, false);
});
el('export').addEventListener('click', () => {
  const data = JSON.stringify(snapshot, (_, value) => typeof value === 'bigint' ? String(value) : value, 2);
  const url = URL.createObjectURL(new Blob([`${data}\n`], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'taoguard-audit.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
render();
