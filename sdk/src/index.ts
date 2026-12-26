/** One full unit in normalized weights and consensus outputs. */
export const SCALE = 1_000_000_000n;
const BPS = 10_000n;
const sum = (xs: readonly bigint[]) => xs.reduce((a, b) => a + b, 0n);
const min = (a: bigint, b: bigint) => a < b ? a : b;
const abs = (a: bigint) => a < 0n ? -a : a;
function natural(x: bigint): void {
  if (typeof x !== 'bigint' || x < 0n) throw new RangeError('expected a nonnegative bigint');
}
function bps(x: number): bigint {
  if (!Number.isInteger(x) || x < 0 || x > 10_000) throw new RangeError('expected integer basis points in [0, 10000]');
  return BigInt(x);
}
function validateMatrix(matrix: readonly (readonly bigint[])[], stakes?: readonly bigint[]): number {
  if (stakes && stakes.length !== matrix.length) throw new RangeError('expected one stake per row');
  if (stakes) for (const stake of stakes) natural(stake);
  const width = matrix[0]?.length ?? 0;
  for (const row of matrix) {
    if (row.length !== width) throw new RangeError('expected a rectangular matrix');
    for (const weight of row) natural(weight);
  }
  return width;
}

/** L1 normalization via floor division. Sum <= SCALE; an all-zero row stays zero. */
export function normalizeWeights(weights: readonly bigint[]): bigint[] {
  for (const weight of weights) natural(weight);
  const total = sum(weights);
  return weights.map(weight => total === 0n ? 0n : weight * SCALE / total);
}

export interface ConsensusResult {
  /** Per-miner maximum normalized weight backed by at least kappa of total stake. */
  caps: bigint[];
  clippedWeights: bigint[][];
  /** Stake-weighted mean of normalized weights, rounded down. */
  naiveScores: bigint[];
  /** Stake-weighted mean of clipped weights, rounded down. */
  clippedScores: bigint[];
}

/** Audit-model stake quantile. Kappa is in (0, 1]; zero stake cannot set the cap. */
export function computeWeightedConsensus(
  stakes: readonly bigint[], weightsMatrix: readonly (readonly bigint[])[], kappaNum: bigint, kappaDen: bigint,
): ConsensusResult {
  const width = validateMatrix(weightsMatrix, stakes);
  natural(kappaNum); natural(kappaDen);
  if (kappaNum === 0n || kappaNum > kappaDen) throw new RangeError('kappa must be in (0, 1]');
  const rows = weightsMatrix.map(normalizeWeights);
  const totalStake = sum(stakes);
  const active = stakes.flatMap((stake, i) => stake > 0n ? [i] : []);
  const caps = Array.from({ length: width }, (_, col) => {
    const ordered = [...active].sort((a, b) => rows[a][col] === rows[b][col] ? a - b : rows[a][col] > rows[b][col] ? -1 : 1);
    let support = 0n;
    for (const i of ordered) {
      support += stakes[i];
      if (support * kappaDen >= totalStake * kappaNum) return rows[i][col];
    }
    return 0n;
  });
  const clippedWeights = rows.map(row => row.map((weight, col) => min(weight, caps[col])));
  const scores = (matrix: bigint[][]) => caps.map((_, col) => totalStake === 0n ? 0n :
    active.reduce((acc, i) => acc + stakes[i] * matrix[i][col], 0n) / totalStake);
  return { caps, clippedWeights, naiveScores: scores(rows), clippedScores: scores(clippedWeights) };
}

export interface EmissionSplit { miner: bigint; validator: bigint; dust: bigint }
/** Proportional integer allocation. If both signals are zero, all emission remains dust. */
export function computeEmissionSplit(incentive: bigint, dividend: bigint, totalEmission: bigint): EmissionSplit {
  natural(incentive); natural(dividend); natural(totalEmission);
  const signals = incentive + dividend;
  const miner = signals === 0n ? 0n : totalEmission * incentive / signals;
  const validator = signals === 0n ? 0n : totalEmission * dividend / signals;
  return { miner, validator, dust: totalEmission - miner - validator };
}

interface Profile { raw: readonly bigint[]; mass: bigint }
const profiles = (matrix: readonly (readonly bigint[])[]): Profile[] => matrix.map(raw => ({ raw, mass: sum(raw) }));
/** Exact floor of 10,000 * (1 - total variation). Ignore abstentions. */
function similarity(a: Profile, b: Profile): bigint | null {
  if (a.mass === 0n || b.mass === 0n) return null;
  const denom = 2n * a.mass * b.mass;
  const distance = a.raw.reduce((acc, weight, i) => acc + abs(weight * b.mass - b.raw[i] * a.mass), 0n);
  return (denom - distance) * BPS / denom;
}

export interface CopyPair { validators: [number, number]; similarityBps: number }
export function detectWeightCopying(matrix: readonly (readonly bigint[])[], thresholdBps: number): CopyPair[] {
  validateMatrix(matrix);
  const threshold = bps(thresholdBps);
  const rows = profiles(matrix);
  const result: CopyPair[] = [];
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
    const score = similarity(rows[i], rows[j]);
    if (score !== null && score >= threshold) result.push({ validators: [i, j], similarityBps: Number(score) });
  }
  return result;
}

export interface CollusionCluster { validators: number[]; miner: number; stakeShareBps: number; outlierGapBps: number }
/** Greedy complete-link candidates with a shared strict top pick and >=20 pp outsider gap. */
export function detectCollusionCluster(
  stakes: readonly bigint[], weightsMatrix: readonly (readonly bigint[])[], minStakeShareBps: number, simBps: number,
): CollusionCluster[] {
  const width = validateMatrix(weightsMatrix, stakes);
  const minShare = bps(minStakeShareBps);
  const threshold = bps(simBps);
  const totalStake = sum(stakes);
  if (totalStake === 0n) return [];
  const rows = profiles(weightsMatrix);
  const active = stakes.flatMap((s, i) => s > 0n && rows[i].mass > 0n ? [i] : []);
  const normalized = weightsMatrix.map(normalizeWeights);
  const similarities = active.map(i => new Map(active.map(j => [j, similarity(rows[i], rows[j]) ?? -1n])));
  const lookup = new Map(active.map((i, k) => [i, similarities[k]]));
  const seen = new Set<string>();
  const result: CollusionCluster[] = [];
  for (let miner = 0; miner < width; miner++) {
    const candidates = active.filter(i => rows[i].raw.every((value, col) => col === miner || rows[i].raw[miner] > value));
    for (const seed of candidates) {
      const group = [seed];
      for (const i of candidates) if (i !== seed && group.every(j => lookup.get(i)!.get(j)! >= threshold)) group.push(i);
      if (group.length < 2) continue;
      group.sort((a, b) => a - b);
      const key = `${miner}:${group.join(',')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const stake = group.reduce((acc, i) => acc + stakes[i], 0n);
      if (stake * BPS < minShare * totalStake) continue;
      const members = new Set(group);
      const outside = active.filter(i => !members.has(i)).map(i => normalized[i][miner]);
      if (!outside.length) continue;
      outside.sort((a, b) => a === b ? 0 : a < b ? -1 : 1);
      const median = outside[Math.floor((outside.length - 1) / 2)];
      const weakest = group.reduce((acc, i) => min(acc, normalized[i][miner]), SCALE);
      const gap = weakest - median;
      if (gap * BPS < 2_000n * SCALE) continue;
      result.push({ validators: group, miner, stakeShareBps: Number(stake * BPS / totalStake), outlierGapBps: Number(gap * BPS / SCALE) });
    }
  }
  return result;
}
