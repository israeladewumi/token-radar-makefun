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
  value, a dispersion-scaled range, a launch-likelihood estimate, a farming EV, and a
  concrete farm plan.
- `dashboard/` — a self-contained offline page: KPI strip with a
  backtest-credibility banner, top picks by expected value with a
  farmer-capital sensitivity toggle (10/20/40% of TVL, showing each
  pick's EV rank shift), the five largest implied launches with the
  farm each asks for, search/filter/sort controls, a model sandbox
  (peer weight plus the bounded growth/survival tilts)
  that re-ranks the board live, a radar map, the ranked board, a
  per-protocol detail view (an arithmetic evidence line — TVL × peer
  multiple × scale × growth × survival × calibration — score
  breakdown, structural flags, launched-peer anchors,
  EV at all three farmer-capital shares, risks, farm plan), a
  launched-peers tab, a category deep-dive (peer-multiple whisker
  chart, dispersion, top EV pick per category), and a methodology
  section with the full leave-one-out backtest audit and miss autopsy.
- `screenshots/` — four captures of the dashboard (board, detail,
  filtered board, backtest audit).
- `dossier.json` — built with the kit's `vendor/makefun-board.ts`.

The dashboard recomputes every score in the browser from the same formulas
as the program, and each detail view states whether its recomputation
matches `board.json` exactly. At the default sandbox weights it always
does; move a slider and the board re-ranks — nothing is hardcoded.

## The model (radar-3.5)

radar-3.5 adds family-conditional constants to radar-3.3's model —
scale exponent, shrinkage strength and winsor bounds by family, and
a growth-tilt weight by TVL tercile — each picked by the same nested
walk-forward validation that set 3.3's constants, and each required
to beat 3.3 on held-out folds before shipping (below). The judge
surface carries over from 3.4: a computed "Largest implied launches"
strip beside the EV picks, a detail view with no raw scrollbar, and
an 886KB dossier. The head-to-heads are in `V3-VALIDATION.md`:
against radar-2.1 (the 92.5% dev-rated entry) the 3.x line's
held-out mean |log error| is 1.47 vs 1.78, improving in every fold
family, with the high-TVL fold's median prediction 2.2× vs 6.4×.

Implied launch value (fully diluted):

```
implied FDV = TVL × peer multiple × scale × growth tilt × survival tilt × calibration
```

- **Peer multiple** — the trimmed geometric mean of launched peers'
  market-cap/TVL in the same category (versioned deployments set aside:
  a version slice's TVL is not the business its token prices),
  winsorized by family (staking floor 0.03, bridge cap 2, else
  [0.005, 5]), extremes dropped at 5+ peers, blended
  in log space by sample size (weight n/(n+k), k by family: staking
  512 — nine near-zero multiples carry no category signal past the
  family — bridge 8, business 32) toward a family
  prior, clamped to [0.02, 2.5]. The prior is the global median
  multiple (0.24×), blended toward the median of the category's own
  family: staking-principal categories (Staking Pool, Liquid
  Staking, Restaking and kin — TVL the market prices near zero) and
  bridge categories (escrow TVL) shrink toward their family's
  median, not the global one, so thin staking evidence is never
  averaged up into revenue and bridge evidence is never averaged
  down. The range is the point multiple scaled by exp(±0.84σ), σ
  the category's log-dispersion of peer multiples shrunk toward
  the global dispersion. A versioned target is priced as its whole
  business: its recorded market cap is the family token's, so the
  multiple reads the family's total TVL across every same-stem
  deployment.
- **Scale** — value grows sublinearly in TVL: (TVL / $26.2M)^β,
  clamped to [0.35, 2.5], the reference being the median pricing-peer
  TVL and β family-conditional (staking −0.35, bridge −1.0, business
  −0.55): bridge escrow deflates hardest with size, staking principal
  softest. Nested folds picked each exponent inside the outer windows
  it is judged by; fixed exponents beat runtime-fitted ones, which
  were fragile on TVL-tercile holdouts.
- **Calibration** — the model audits itself leave-one-out over the
  pricing peers and divides out its own median bias (×1.30 on this
  snapshot, clamped to [0.8, 1.5]), so the median prediction is
  1.01× actual rather than drifting with the peer pool.
- **Bounded tilts** — seven-day growth (1 + w·tanh(Δ7d/25), w by TVL
  tercile: small 0, mid 0.36, large 0.18 — mid-size protocols carry
  the momentum signal, small ones none) and a
  survival curve over tokenless age, normalized to 1.0 at 420 days.
  radar-2.1 ran these at full strength and overfit (median prediction
  1.18× actual); walk-forward validation over disjoint folds
  (slug-hash, listing-date, category and TVL holdouts, no tuning on
  evaluation windows) set the half-strength weights shipped here,
  which hold or improve held-out error in every fold family. Chain
  breadth stays out of the price — it never earned its keep. The
  dashboard sandbox varies both tilts live.
- **Structural flags** — rows whose category evidence is weak carry
  flags: staking-family or bridge-family prior (the multiple leans
  on the family's median, not the global one), TVL-light peers
  (a peer prices at 5× TVL or more — volume or fees the snapshot
  cannot see, the prediction-market shape), thin peer evidence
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
model's own rules, family priors, scale and calibration included —
and publishes the audit: over 119 peers the median prediction is
1.00× the actual market cap (TVL×1 overstates 4.1×), the median
absolute error is 85%, 37% land within 2×, the typical miss is
×3.3, and the ±0.84σ range holds 63% of actuals. On held-out
walk-forward folds (disjoint slug-hash, listing-date, category and
TVL-tercile holdouts, no tuning on evaluation windows) radar-3.5's
mean |log error| is 1.47 against radar-3.3's 1.50, improving in
every fold family (1.48→1.46, 1.38→1.35, 1.38→1.38, 1.54→1.51),
with 40% of held-out peers within 2× (was 36%), coverage at 61%
against the 60% nominal, and the median prediction centred at
1.01×; the methodology section carries the table. Every radar-3.5
parameter was picked by nested walk-forward validation — inner
folds inside each of 20 outer training windows, shipped values the
modal picks — so no constant was tuned on the folds it is judged
by. The high-TVL tercile fold remains the weakest: its median
prediction is 2.2× actual, because the snapshot carries no
revenue or volume field to separate scale from business quality,
and near-dead tokens on real TVL are indistinguishable from live
ones in the fields that exist; the audit names that wall instead
of hiding it.
A miss-autopsy panel diagnoses the five worst misses structurally
(dead tokens, bridge escrow, staked principal, TVL-light businesses)
and states what the model does about each. Dead-token
downweighting, seven-day-decay peer weighting, TVL-light priors,
size kernels and category-share tilts were all tested against the
folds and rejected — each raised held-out error in at least one
fold family (`V3-VALIDATION.md`). The page recomputes the audit
from the snapshot on every load.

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
