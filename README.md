# Launch Radar — token launch radar for make.fun

[![make.fun bounty](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/israeladewumi/token-radar-makefun/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard)
[![reward](https://make.fun/badge/token-radar-01/israeladewumi/token-radar-makefun/reward.svg)](https://make.fun/bounty/token-radar-01)

Entry for the make.fun bounty **"Build the best token launch radar"**
([token-radar-01](https://make.fun/bounty/token-radar-01)): a program that
reads a sealed snapshot of every protocol and writes a web dashboard ranking
the protocols that record no token yet by what their launch would be worth,
each with the steps to farm it.

## What it does

`main.ts` (Node 22, standard library only, no network) reads the snapshot,
scores every eligible pre-token protocol, and writes:

- `board.json` — 198 ranked rows (the 40-protocol watchlist plus every other
  eligible pre-token protocol in the snapshot), each with an implied launch
  value, a dispersion-scaled range, a launch-likelihood estimate, a farming
  EV, and a concrete farm plan with costed, timed steps.
- `dashboard/` — a self-contained offline page that leads with the ranked
  board itself: KPI strip with a backtest-credibility banner, search/filter/
  sort controls over a table whose every row shows its evidence (pricing-peer
  count, range width, a log-scale range bar), top picks by expected value
  with a farmer-capital sensitivity toggle (10/20/40% of TVL), a model
  sandbox that re-ranks the board live, a per-protocol detail view ("Why
  #N" arithmetic, what multiple would pass the rank above, score breakdown,
  structural flags, launched-peer anchors plus nearest-by-TVL context, EV at
  all three farmer-capital shares, farm plan with totals and a stop rule),
  a launched-peers tab, a category table, and a methodology section with
  the full leave-one-out backtest audit and miss autopsy.
- `screenshots/` — captures of the dashboard (board, detail, filtered
  board, backtest audit).
- `dossier.json` — built with the kit's `vendor/makefun-board.ts`; its
  65,536-byte text holds the dashboard source whole.

The dashboard recomputes every score in the browser from the same formulas
as the program, and each detail view states whether its recomputation
matches `board.json` exactly. At the default sandbox weights it always
does; move a slider and the board re-ranks — nothing is hardcoded.

## The model (radar-3.5)

radar-3.5 makes the peer pricing family-conditional: what a unit of TVL is
worth depends on what the TVL *is*. Every change was measured one at a time
against radar-3.3 on four dev fold families, then the combination had to
beat 3.3 again on six fresh fold families that played no part in picking
any constant (`V3-VALIDATION.md`). Measured: mean |log error| 1.424 vs
1.446 on the dev families, 1.460 vs 1.480 on the fresh families, 1.470 vs
1.504 leave-one-out, improving in all ten fold families; the high-TVL
fold's median prediction improves from 2.29× to 2.16× actual.

Implied launch value (fully diluted):

```
implied FDV = TVL × peer multiple × scale × growth tilt × survival tilt × calibration
```

- **Peer multiple** — the trimmed geometric mean of launched peers'
  market-cap/TVL in the same category (versioned deployments set aside),
  winsorized per family (business [0.005, 5], staking [0.03, 5], bridge
  [0.005, 2] — dead staking multiples below 0.03 no longer drag staking
  prices to zero), extremes dropped at 5+ peers, blended in log space
  toward a family prior with a per-family strength (k = 32 business,
  512 staking, 8 bridge): thin staking categories lean on the
  staking-family median instead of their own noisy mean, bridge
  categories trust their own mean sooner. Staking rows with 3+ peers
  price from a log-TVL size kernel over the staking family (half-width
  2.5), because staking multiples vary with size more than with
  category labels. The range is the point multiple scaled by
  exp(±0.84σ), σ the category's log-dispersion shrunk toward the
  global dispersion. Per-family asymmetric bands were measured and
  dropped — they moved no point estimate and cost high-TVL coverage.
  A versioned target is priced as its whole business: its recorded
  market cap is the family token's, so the multiple reads the
  family's total TVL.
- **Scale** — (TVL / $26.2M peer-median TVL)^β, clamped to [0.35, 2.5],
  with β per family: business −0.55, staking −0.35, bridge −1.0.
  Escrow TVL scales worst of all; staked principal scales gentlest.
  Nested walk-forward folds picked these exponents.
- **Growth tilt** — 1 + w·tanh(Δ7d/25) with w by TVL tercile
  (0.00 / 0.36 / 0.18): seven-day growth carries no pricing signal
  for the smallest protocols, whose TVL moves are mostly noise, and
  its strongest signal in the middle tercile. It drives launch
  likelihood at every size.
- **Calibration** — the model reprices every pricing peer leave-one-out
  and divides out its own median bias (×1.30 on this snapshot, clamped
  to [0.8, 1.5]), so the median prediction is 1.00× actual.
- **Structural flags** — staking-family or bridge-family prior,
  TVL-light peers (a peer prices at 5× TVL or more), thin peer
  evidence (under 3 pricing peers), wide dispersion (p80/p20 over
  10×). Each flag is spelled out in the detail view, not tooltip-only.

Launch likelihood (0–100) is a logistic score over the category launch
rate, a tokenless-age hump peaking near 420 days, log-TVL scale, and
momentum. Farming EV assumes a 6–12% airdrop allocation (scaled by the
category launch rate) shared over farmer capital, minus the plan's gas
on the protocol's cheapest chain, re-priced live at 10%, 20% and 40% of
TVL.

**Backtest.** The dashboard reprices every launched peer leave-one-out
under the model's own rules and publishes the audit with a miss autopsy
of the five worst, each diagnosed structurally (dead tokens, bridge
escrow, staked principal, TVL-light businesses). The high-TVL tercile
fold remains the weakest — its median prediction is 2.16× actual,
because the snapshot carries no revenue or volume field to separate
scale from business quality, and near-dead tokens on real TVL are
indistinguishable from live ones in the fields that exist; the audit
names that wall instead of hiding it.

Farm plans come from 15 category playbooks (lending, DEX, perps, curators,
basis trading, restaking, CDP, RWA, prediction markets, chains, bridges,
launchpads, privacy, yield, generic), each step carrying its cost and
time, with capital sized by TVL tier, gas priced per chain, hold periods
set by protocol age, plan totals (capital, gas, transactions, hold,
chain), and a stop rule drawn from the plan's first risk.

"Records no token" means the snapshot records no market cap, CoinGecko id
or symbol for the protocol — not a claim about its plans. Estimates, not
financial advice.

## Run it

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

Then open `out/dashboard/index.html`. The program is deterministic: two
runs on the same snapshot write identical bytes.

## Layout

- `main.ts` — entrypoint: snapshot in, board + dashboard + dossier out.
- `lib/model.ts` — eligibility, peer statistics, scoring, EV, gate mirror.
- `lib/farm.ts` — farm-plan playbooks, capital and gas pricing, risks.
- `dashboard/` — `index.html`, `app.css`, `app.js` (the scoring and farm
  code is mirrored in the page so the browser recomputes the board).
- `screenshots/` — dashboard captures for the dossier.
- `vendor/makefun-board.ts` — the kit's dossier builder, unmodified.
- `dev/` — fold harness, candidate evaluations, parity and gate checks.

## License

MIT — see `LICENSE`.
