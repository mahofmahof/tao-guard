# TaoGuard

**Audit the vote. Verify the payout.** TaoGuard is a Yuma-inspired consensus audit toolkit. It compares naive and clipped miner scores on the same simulated votes, flags suspicious voting patterns, and accounts for every integer unit of a toy emission budget.

[Open the GitHub Pages demo](https://mahofmahof.github.io/tao-guard/) · [SDK](sdk/) · [Lean proofs](lean/TaoGuard.lean)

**2026 Bittensor Global Hackathon · HackQuest · Developer Tools & Infrastructure.** Submission brief: $3,000 track prize / $17,000 total pool; deadline January 12, 2027. The Pages URL is the deployment target; it will serve the cockpit once GitHub Pages is enabled and the workflow has run. This repository does not deploy a Bittensor subnet.

## Judge Guide (60 seconds)

| Time | What to do | What to look for |
| --- | --- | --- |
| 0–15s | Click **Run 15s Judge Demo**. | Three simulated validators with **35% of stake** copy the same vote. Relay-X gets a **31.5% naive score**, which drops to **0.0%** with **κ = 50%**. That's a score, not a share of a live payout. |
| 15–30s | Raise **Cartel stake** to **60%**. Keep κ at 50%. | Relay-X retains a **54.0% clipped score**. Splitting votes across more identities doesn't by itself change their total stake; enough coordinated stake can clear κ. |
| 30–45s | Open **Audit evidence**. | The default scenario flags **three matching pairs** and **one candidate cluster**. These are review signals, not proof of misconduct. |
| 45–60s | Check the **Emission ledger** and export the audit JSON. | The integer ledger balances. The export includes the exact input matrix, stake, caps, scores, flags, and split; large integers are decimal strings. |

## Architecture

```mermaid
flowchart LR
  A[Sandbox stakes and votes] --> B[TypeScript BigInt SDK]
  B --> C[Naive scores and kappa-clipped scores]
  B --> D[Vote similarity and outlier alerts]
  B --> E[Integer ledger with dust]
  C & D & E --> F[Static cockpit and audit JSON]
  G[Lean 4 arithmetic model] --> H[Proof and axiom audit]
  G --> I[Exact parity fixtures]
  B --> I
```

The browser imports the **same SDK build** as Node. There are no runtime dependencies, CDNs, wallet prompts, or RPC requests. CI compares the checked-in browser module byte-for-byte with the fresh build.

## Run locally and verify

Prerequisites: Node.js 22, npm, and Elan with the Lean version in `lean-toolchain`. Run from the repository root:

```bash
npm ci --prefix sdk
npm run build --prefix sdk
npm test --prefix sdk
scripts/verify-lean.sh
npm ci
npx playwright install chromium
npm run test:browser
```

To open the UI yourself, serve `app/` with any static HTTP server (for example, `python3 -m http.server --directory app 8080`) and open the server in a browser. The app uses ES modules and is not intended to run as a `file:` URL. After editing the SDK, run `npm run sync:app` to refresh the checked-in browser build. To publish the demo, set Pages to **GitHub Actions** in repository settings and push `main` or manually run the Pages workflow from `main`.

## SDK example

Run `npm run build --prefix sdk` first, then pass this snippet to `node --input-type=module` on stdin from the repository root. For consumers installing the package from this checkout, the import is `@taoguard/sdk`.

```js
import {
  computeWeightedConsensus, computeEmissionSplit,
  detectWeightCopying, detectCollusionCluster,
} from './sdk/dist/index.js';

const stakes = [18n, 17n, 65n];
const votes = [[10n, 90n], [10n, 90n], [100n, 0n]];
const round = computeWeightedConsensus(stakes, votes, 1n, 2n);
console.log(round.naiveScores[1], round.clippedScores[1]); // 315000000n, 0n
console.log(detectWeightCopying(votes, 9800));           // validators [0, 1]
console.log(detectCollusionCluster(stakes, votes, 2000, 9800)); // miner 1
console.log(computeEmissionSplit(2n, 1n, 100n));        // 66n, 33n, 1n
```

## What Lean proves

| Theorem | Guarantee |
| --- | --- |
| `emission_conservation` | Miner payout + validator payout + dust = total. |
| `emission_no_overpay` | Paid units never exceed the total. |
| `clip_upper_bound` | A clipped weight is at most its proposed cap. |
| `clip_nonneg` | Clipping stays nonnegative on the natural-number domain. |
| `zero_emission_zero_payout` | A zero budget produces zero miner and validator payouts. |
| `stake_cap_monotonic` | Raising a proposed cap cannot increase its supporting stake. |
| `kappa_support_monotonic` | Adding support while holding total stake fixed preserves κ eligibility. |
| `clipped_score_no_increase` | Clipping cannot increase a miner's raw stake-weighted score. |

Lean uses `Std`, not Mathlib. The verification script treats warnings as errors, audits the eight declarations for standard axioms only, and compares nine exact Lean/SDK vectors covering normalization, κ boundaries, zero stake, and emission. The proof applies to the Lean model; parity fixtures are checks on the TypeScript implementation, not a proof of the JavaScript runtime or all implementation paths.

## Scope & limitations

- **Local simulation, not chain equivalence.** This model captures the stake-backed κ clipping intuition. It does not implement a specific Subtensor runtime, its fixed-point formats, bonds and bond updates, validator permits, activity masks, or epoch and emission rules. No chain state is fetched or submitted. All displayed amounts are synthetic units, not TAO.
- **Clipping has a stake limit.** A cartel that meets κ can preserve its own outlier weight. Raising κ can suppress legitimate minority signals as well. Scores are compared before any redistribution or normalization; clipping alone does not establish payout fairness.
- **Detectors are heuristics.** Honest validators can agree, and coordinated validators can avoid the thresholds. The cluster search uses greedy complete-link candidates, not exhaustive clique enumeration. The SDK does not infer identities or automatically exclude validators from consensus.
- **The ledger proves accounting, not entitlement.** In the simulator, the miner signal is the sum of clipped scores and the validator signal is a fixed half-scale constant. Those inputs exercise the integer split, not Bittensor's reward policy. Zero combined signal sends the entire budget to dust.

MIT · mahofmahof
