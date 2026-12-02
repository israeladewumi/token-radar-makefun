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
- `dashboard/` — a self-contained offline page: KPI strip, top picks by
  expected value, search/filter/sort controls, a model sandbox that re-ranks
  the board live, a radar map, the ranked board, a per-protocol detail view
  (score breakdown, launched-peer anchors, risks, farm plan), a launched-peers
  tab, and a methodology section.
- `screenshots/` — three captures of the dashboard.
- `dossier.json` — built with the kit's `vendor/makefun-board.ts`.

The dashboard recomputes every score in the browser from the same formulas
as the program, and each detail view states whether its recomputation
matches `board.json` exactly. At the default sandbox weights it always
does; move a slider and the board re-ranks — nothing is hardcoded.

## The model (radar-2.0)

Implied launch value (fully diluted):

```
implied FDV = TVL × peer multiple × momentum × longevity × breadth
```

- **Peer multiple** — the median market-cap/TVL of launched peers in the
  same category, winsorized to [0.005, 5] and shrunk toward the global
  median by sample size (weight n/(n+6)), clamped to [0.02, 2.5]. The
  p25–p75 band gives the value range.
- **Momentum** — `1 + 0.35·tanh(change_7d / 25)`, so one hot week cannot
  dominate.
- **Longevity** — `0.78 + 0.42·(1 − exp(−age_days / 540))`: survivors
  price higher; missing listing dates fall back to the category median age.
- **Breadth** — +4% per extra chain, capped at +20%.

Launch likelihood (0–100) is a logistic score over the category launch
rate, a tokenless-age hump peaking near 420 days, log-TVL scale, and
momentum. Farming EV assumes a 6–12% airdrop allocation (scaled by the
category launch rate) shared over farmer capital of 20% of TVL, minus the
plan's gas on the protocol's cheapest chain.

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
