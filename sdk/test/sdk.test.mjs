import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SCALE, normalizeWeights, computeWeightedConsensus as consensus,
  computeEmissionSplit as split, detectWeightCopying as copies, detectCollusionCluster as clusters,
} from '../dist/index.js';

const scenario = [[20n, 80n], [20n, 80n], [100n, 0n], [90n, 10n]];
const stakes = [18n, 17n, 35n, 30n];

test('normalization is integer L1 with deterministic floor loss', () => {
  assert.deepEqual(normalizeWeights([1n, 1n, 1n]), [333333333n, 333333333n, 333333333n]);
  assert.deepEqual(normalizeWeights([2n ** 300n, 2n ** 300n]), [SCALE / 2n, SCALE / 2n]);
});
test('empty rows and abstentions normalize safely', () => {
  assert.deepEqual(normalizeWeights([]), []);
  assert.deepEqual(normalizeWeights([0n, 0n]), [0n, 0n]);
});
test('positive stake, not validator count, determines the cap', () => {
  const weights = [[0n, 1n], [0n, 1n], [1n, 0n]];
  assert.deepEqual(consensus([1n, 1n, 3n], weights, 1n, 2n).caps, [SCALE, 0n]);
});
test('kappa boundary is inclusive and exact even for enormous stakes', () => {
  const h = 2n ** 160n;
  const matrix = [[1n, 0n], [0n, 1n]];
  assert.deepEqual(consensus([h, h], matrix, 1n, 2n).caps, [SCALE, SCALE]);
  assert.deepEqual(consensus([h - 1n, h + 1n], matrix, 1n, 2n).caps, [0n, SCALE]);
});
test('minority cartel inflation is clipped without renormalizing clipped rows', () => {
  assert.deepEqual(consensus(stakes, scenario, 1n, 2n), {
    caps: [900000000n, 100000000n],
    clippedWeights: [[200000000n, 100000000n], [200000000n, 100000000n], [900000000n, 0n], [900000000n, 100000000n]],
    naiveScores: [690000000n, 310000000n], clippedScores: [655000000n, 65000000n],
  });
});
test('cartel clears the cap if it controls enough stake', () => {
  assert.equal(consensus([30n, 30n, 20n, 20n], scenario, 1n, 2n).caps[1], 800000000n);
});
test('100% kappa and zero-stake rows: only supported weights set caps', () => {
  assert.deepEqual(consensus([0n, 1n, 3n], [[1n, 10n], [1n, 0n], [2n, 1n]], 1n, 1n).caps, [666666666n, 0n]);
});
test('zero total stake emits zero signals; empty matrix has empty outputs', () => {
  assert.deepEqual(consensus([0n], [[1n, 2n]], 1n, 2n), {
    caps: [0n, 0n], clippedWeights: [[0n, 0n]], naiveScores: [0n, 0n], clippedScores: [0n, 0n],
  });
  assert.deepEqual(consensus([], [], 1n, 2n), { caps: [], clippedWeights: [], naiveScores: [], clippedScores: [] });
});
test('staked abstentions count in the kappa denominator', () => {
  assert.deepEqual(consensus([4n, 6n], [[1n], [0n]], 1n, 2n).caps, [0n]);
});
test('raising kappa cannot raise a cap; clipping cannot raise a raw score', () => {
  let previous = [SCALE, SCALE];
  for (let k = 1n; k <= 100n; k++) {
    const result = consensus(stakes, scenario, k, 100n);
    result.caps.forEach((x, j) => assert.ok(x <= previous[j]));
    result.clippedScores.forEach((x, j) => assert.ok(x <= result.naiveScores[j]));
    previous = result.caps;
  }
});
test('emission split assigns floor remainder as dust', () => {
  assert.deepEqual(split(2n, 1n, 100n), { miner: 66n, validator: 33n, dust: 1n });
  assert.deepEqual(split(5n, 0n, 100n), { miner: 100n, validator: 0n, dust: 0n });
});
test('zero signals leave all emission in dust; zero total pays nothing', () => {
  assert.deepEqual(split(0n, 0n, 12n), { miner: 0n, validator: 0n, dust: 12n });
  assert.deepEqual(split(100n, 2n, 0n), { miner: 0n, validator: 0n, dust: 0n });
});
test('exhaustive small emission grid conserves and never overpays', () => {
  for (let t = 0n; t < 32n; t++) for (let i = 0n; i < 12n; i++) for (let d = 0n; d < 12n; d++) {
    const { miner, validator, dust } = split(i, d, t);
    assert.equal(miner + validator + dust, t);
    assert.ok(miner + validator <= t && dust >= 0n);
    if (i + d) assert.ok(dust <= 1n);
  }
});
test('emission handles products beyond 512 bits', () => {
  const i = (1n << 600n) + 1n;
  const t = (1n << 512n) + 7n;
  const { miner, validator, dust } = split(i, i + 1n, t);
  assert.equal(miner, t / 2n);
  assert.equal(validator, t / 2n);
  assert.equal(dust, 1n);
});
test('copying flags proportional vectors and ignores abstentions', () => {
  assert.deepEqual(copies([[2n, 1n], [20n, 10n], [0n, 0n]], 10_000), [{ validators: [0, 1], similarityBps: 10_000 }]);
});
test('similarity threshold uses exact total variation with inclusive bps boundary', () => {
  const matrix = [[97n, 3n], [100n, 0n]];
  assert.deepEqual(copies(matrix, 9700), [{ validators: [0, 1], similarityBps: 9700 }]);
  assert.deepEqual(copies(matrix, 9701), []);
});
test('cartel detector requires sufficient stake and substantial outsider gap', () => {
  assert.deepEqual(clusters(stakes, scenario, 3500, 10000), [{ validators: [0, 1], miner: 1, stakeShareBps: 3500, outlierGapBps: 8000 }]);
  assert.deepEqual(clusters(stakes, scenario, 3501, 10000), []);
  assert.deepEqual(clusters([1n, 1n, 1n], [[2n, 3n], [2n, 3n], [1n, 1n]], 5000, 10000), []);
});
test('cartel does not group similarity chains or treat abstention as outsider evidence', () => {
  const result = clusters([25n, 25n, 25n, 25n], [[0n, 100n], [5n, 95n], [10n, 90n], [100n, 0n]], 5000, 9500);
  assert.deepEqual(result.map(({ validators }) => validators), [[0, 1], [1, 2]]);
  assert.deepEqual(clusters([1n, 1n, 1n], [[0n, 7n], [0n, 7n], [0n, 0n]], 5000, 10000), []);
});
test('input failures are explicit and operations never mutate inputs', () => {
  assert.throws(() => normalizeWeights([-1n]), RangeError);
  assert.throws(() => normalizeWeights([1]), RangeError);
  assert.throws(() => consensus([1n], [[1n], [2n]], 1n, 2n), RangeError);
  assert.throws(() => consensus([1n], [[1n]], 0n, 1n), RangeError);
  assert.throws(() => consensus([1n], [[1n]], 2n, 1n), RangeError);
  assert.throws(() => split(1n, 1n, -1n), RangeError);
  assert.throws(() => copies([[1n], []], 1000), RangeError);
  assert.throws(() => copies([], 10001), RangeError);
  assert.throws(() => clusters([], [], 1.5, 1), RangeError);
  const rows = Object.freeze(scenario.map(row => Object.freeze([...row])));
  assert.doesNotThrow(() => consensus(Object.freeze([...stakes]), rows, 1n, 2n));
});
