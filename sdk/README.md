# @taoguard/sdk

Zero-runtime-dependency ES module for Node 22 and modern browsers. Build from the checkout with `npm ci --prefix sdk && npm run build --prefix sdk`. Use `npm pack ./sdk` to create a local package if needed. No claim of npm publication or Bittensor runtime compatibility.

## API and integer conventions

All stakes, raw weights, κ ratio terms, allocation signals, and budgets are nonnegative `bigint`. Stake and weight order is stable: one stake per matrix row, one miner per column. Matrices must be rectangular. Invalid ranges and malformed matrices throw `RangeError`. Detector thresholds use integer basis points (`0..10_000`).

| Function | Result |
| --- | --- |
| `normalizeWeights(weights)` | Each nonzero-mass row becomes `floor(weight × SCALE / sum)`, where `SCALE = 1_000_000_000n`. All-zero rows stay zero. Floors can leave the row sum slightly short of `SCALE`; no residual is redistributed. |
| `computeWeightedConsensus(stakes, matrix, kappaNum, kappaDen)` | `{ caps, clippedWeights, naiveScores, clippedScores }`. For each column, sort normalized votes high to low and take the first whose cumulative positive stake reaches κ, including ties at the boundary. κ must be in `(0,1]`. Comparison uses `support × kappaDen >= totalStake × kappaNum` and includes staked abstentions in total stake. Cap each vote with `min(weight, cap)`; scores are floored stake-weighted means before and after clipping. No clipped row is renormalized. Zero total stake yields zero caps and scores. |
| `computeEmissionSplit(incentive, dividend, totalEmission)` | `{ miner, validator, dust }`. Divide the budget proportionally using two independent floors and place the remainder in dust. If both signals are zero, the entire budget is dust. BigInt intermediates do not wrap. |
| `detectWeightCopying(matrix, thresholdBps)` | Array of `{ validators: [i, j], similarityBps }` for nonzero rows, in pair order. Similarity is `floor(10_000 × (1 − total variation))` over exact normalized distributions, so a proportional copy scores `10_000`. The threshold is inclusive. |
| `detectCollusionCluster(stakes, matrix, minStakeShareBps, simBps)` | Array of `{ validators, miner, stakeShareBps, outlierGapBps }`. Require positive stake, a common strict top choice, pairwise similarity, configured stake share relative to **all** stake, and the weakest member's weight at least 20 percentage points above the lower median of active outsider weights for that miner. Candidates are greedily seeded in row order, deduplicated, and can overlap. No active outsiders means no alert. |

All reported indices are zero-based. Similarity and stake shares are exact rational comparisons (reported basis points are floored); the outlier rule compares fixed-point normalized weights. These diagnostics are review signals, not identity, attribution, or proof of collusion. They don't change scores or payouts.
