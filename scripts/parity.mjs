import { normalizeWeights, computeWeightedConsensus, computeEmissionSplit } from '../sdk/dist/index.js';

const print = (items) => console.log(`[${items.join(', ')}]`);
const column = (stakes, rows, n, d, j) => {
  const { caps, naiveScores, clippedScores } = computeWeightedConsensus(stakes, rows, n, d);
  print([caps[j], naiveScores[j], clippedScores[j]]);
};
const emission = (i, d, t) => {
  const { miner, validator, dust } = computeEmissionSplit(i, d, t);
  print([miner, validator, dust]);
};
print(normalizeWeights([1n, 1n, 1n]));
print(normalizeWeights([0n, 0n, 0n]));
column([18n, 17n, 35n, 30n], [[20n, 80n], [20n, 80n], [100n, 0n], [90n, 10n]], 1n, 2n, 1);
const h = 2n ** 160n;
const votes = [[1n, 0n], [0n, 1n], [1n, 0n]];
column([h, h, 0n], votes, 1n, 2n, 0);
column([h - 1n, h + 1n, 0n], votes, 1n, 2n, 0);
column([0n, 0n], votes.slice(0, 2), 1n, 1n, 0);
emission(2n, 1n, 100n);
emission(0n, 0n, 100n);
emission(2n ** 600n + 1n, 2n ** 600n + 2n, 2n ** 512n + 7n);
