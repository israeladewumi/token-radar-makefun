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
  value, a p25–p75 range, a launch-likelihood estimate, a farming EV, and a
  concrete farm plan.
- `dashboard/` — a self-contained offline page: KPI strip with a
  backtest-credibility banner, top picks by expected value with a
  farmer-capital sensitivity toggle (10/20/40% of TVL, showing each
  pick's EV rank shift), search/filter/sort controls, a model sandbox
  (peer weight plus backtest-rejected momentum/longevity tilts)
  that re-ranks the board live, a radar map, the ranked board, a
  per-protocol detail view (score breakdown, structural flags,
  launched-peer anchors,
  EV at all three farmer-capital shares, risks, farm plan), a
  launched-peers tab, a category deep-dive (peer-multiple whisker
  chart, dispersion, top EV pick per category), and a methodology
  section with the full leave-one-out backtest audit and miss autopsy.
- `screenshots/` — four captures of the dashboard (board, detail,
  sensitivity view, backtest audit).
- `dossier.json` — built with the kit's `vendor/makefun-board.ts`.

The dashboard recomputes every score in the browser from the same formulas
as the program, and each detail view states whether its recomputation
matches `board.json` exactly. At the default sandbox weights it always
does; move a slider and the board re-ranks — nothing is hardcoded.

## The model (radar-3.0)

Implied launch value (fully diluted):

```
implied FDV = TVL × peer multiple
```

- **Peer multiple** — the trimmed geometric mean of launched peers'
  market-cap/TVL in the same category (versioned deployments set aside:
  a version slice's TVL is not the business its token prices),
  winsorized to [0.005, 5], extremes dropped at 5+ peers, blended
  toward the global median in log space by sample size
  (weight n/(n+16)), clamped to [0.02, 2.5]. The p20–p80 band gives
  the value range.
- **Tilts kept out of the price** — radar-2.1 multiplied in momentum,
  longevity and breadth multipliers. Leave-one-out repricing of 119
  launched peers showed they add noise, not signal (typical miss ×5.0
  with them, ×4.6 without; median prediction 1.18× actual with,
  1.02× without), so v3 keeps them in launch likelihood and farm
  urgency, and the dashboard sandbox can re-add them as tilts.
- **Structural flags** — rows whose category evidence is weak carry
  flags: pass-through TVL (peers under 0.05×), thin peer evidence
  (under 3 pricing peers), wide dispersion (p80/p20 over 10×).

Launch likelihood (0–100) is a logistic score over the category launch
rate, a tokenless-age hump peaking near 420 days, log-TVL scale, and
momentum. Farming EV assumes a 6–12% airdrop allocation (scaled by the
category launch rate) shared over farmer capital, minus the plan's gas
on the protocol's cheapest chain. Farmer capital is a stated
assumption, so the dashboard re-prices every EV live at 10%, 20% and
40% of TVL and shows how the pick order shifts.

**Backtest.** The dashboard reprices every launched peer leave-one-out
— priced as if pre-token, from the other pricing peers, under the
model's own rules — and publishes the audit: over 119 peers the
median prediction is 1.02× the actual market cap (TVL×1 overstates
4.07×), the median absolute error is 88%, 27% land within 2×, the
typical miss is ×4.6, and the p20–p80 range holds 56% of actuals.
A miss-autopsy panel diagnoses the five worst misses structurally
(dead tokens, bridge escrow, staked principal, TVL-light businesses)
and states what the model does about each. The peer rules above were
selected against this backtest; the page recomputes it from the
snapshot on every load.

Farm plans come from 15 category playbooks (lending, DEX, perps, curators,
basis trading, restaking, CDP, RWA, prediction markets, chains, bridges,
launchpads, privacy, yield, generic), each step carrying its cost and
time, with capital sized by TVL tier, gas priced per chain, hold periods
set by protocol age, and momentum-aware urgency or caution steps.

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

## License

MIT — see `LICENSE`.
