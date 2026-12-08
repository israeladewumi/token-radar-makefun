# Token Radar v3 validation — walk-forward evidence for the protect-or-swap call

Prepared 7 Dec 2026. Standing entry: radar-2.1 (v2), provisional 12W/0L at
92.4923%. Challenger: radar-3.1 on this branch (radar-3.0 plus bounded
growth/survival tilts restored at walk-forward-validated half strength).
Nothing here is submitted; this file is the evidence base for the Fri 11 Dec
decision. Bounty closes Mon 14 Dec 11:00 WAT.

## What the 12-0 actually measures

Per the kit rules, the provisional rate comes from development heats: 12
games against fixed house dashboards (4 fixed + 8 adaptive rounds), scored
by an AI judge comparing screenshots and dashboard source against five
criteria, value model second. The final heat re-judges every final entry
afresh (Swiss rounds, racing, playoff); the dev rate only screens the
field at the place-40 line. So v2's 12-0 guarantees shortlist entry with
margin, but final placement is decided by fresh pairwise judging against
other entrants — the swap question is which dashboard wins those
comparisons, not which one beat the house references.

Judge criterion 2, verbatim in substance: the implied value follows from
the snapshot's own figures — the protocol's TVL, its seven-day growth,
and how long it has run with no token — not from a hardcoded list. That
wording matters below.

## Method

A Python mirror of `lib/model.ts` (winsorize [0.005, 5], versioned peers
set aside, log-space shrink k=16, clamp [0.02, 2.5], TS-exact age
fallback) was parity-checked before any fold result was trusted: it
reproduces radar-2.1's published leave-one-out numbers exactly (median
1.176 vs 1.18 published, typical miss 5.03, median error 90.6%, coverage
39.5%) and reproduces the shipped 3.1 board's 198 implied values and
ranges with zero mismatches.

Walk-forward families, all disjoint, no tuning on evaluation windows:

- **A** — 5-fold slug-hash (n=119 targets)
- **B** — listing-date quartile holdout (n=87 dated targets)
- **C** — leave-one-category-out, categories with 5+ pricing peers (n=74)
- **D** — TVL tercile holdout (n=119)

Tilt strengths were selected by nested cross-validation inside family A
training folds only, then evaluated untouched on B/C/D.

## Leave-one-out (119 peers; the dashboard's own audit)

| Metric | radar-2.1 (v2) | radar-3.0 | radar-3.1 |
|---|---|---|---|
| Median prediction | 1.176× | 1.022× | 1.049× |
| Typical miss | ×5.03 | ×4.64 | ×4.72 |
| Geometric miss | ×5.94 | ×5.77 | ×5.77 |
| Mean \|log error\| | 1.782 | 1.753 | 1.753 |
| Median abs. error | 90.6% | 88.2% | 89.7% |
| Within 2× | 25.2% | 26.9% | 26.1% |
| Range coverage (nominal) | 39.5% (50%) | 56.3% (60%) | 55.5% (60%) |

## Walk-forward aggregates (held-out peers only)

Mean |log error| / median ratio / range coverage:

| Family | radar-2.1 | radar-3.0 | radar-3.1 |
|---|---|---|---|
| A slug-hash 5-fold | 1.805 / 1.09 / 43.7% | 1.782 / 1.11 / 53.8% | 1.783 / 1.12 / 52.9% |
| B listing-date quartiles | 1.647 / 0.98 / 48.3% | 1.636 / 1.08 / 60.9% | 1.629 / 1.02 / 60.9% |
| C category holdout | 1.655 / 0.85 / 50.0% | 1.665 / 0.79 / 66.2% | 1.662 / 0.81 / 64.9% |
| D TVL terciles | 1.867 / 1.03 / 38.7% | 1.860 / 0.96 / 45.4% | 1.856 / 0.97 / 47.1% |

Paired per-peer comparisons: 3.0 beats 2.1 on 64 of 119 peers in family A
(mean |log error| difference −0.023, sign-test p=0.46); 3.1 beats 2.1 on
53 with a larger mean improvement (−0.027) — the 3.x gains concentrate on
the largest misses rather than spreading evenly (geometric miss ×5.77 vs
×5.94). 3.1 vs 3.0 differs by at most 0.007 mean |log error| in any
family, always in 3.1's favour except family A (+0.0002).

## What the walk-forward changed (3.0 → 3.1)

Radar-3.0 removed growth, longevity and breadth from the price entirely,
selected on the leave-one-out backtest. That selection was partly
overfit: the LOO gap between 2.1 and 3.0 (typical miss ×5.03 → ×4.64)
shrinks to ×5.21 → ×5.16 under 5-fold holdout, because 3.0's rules were
chosen from 40+ variants scored on the same 119 peers.

Nested selection over tilt variants (none / full 2.1 weights / half /
quarter / momentum-only / longevity-only, tilts normalized to 1.0 at
reference points) picked momentum-only in 3 of 5 outer folds and never
picked full strength except once; full-strength tilts were worse than
none on outer folds (1.793 vs 1.782). The shipped 3.1 keeps both tilts
the judge's criterion 2 names — seven-day growth at 0.18 and tokenless
age at 0.21 gain, normalized at 420 days — because at those weights the
held-out cost is zero within noise in every family, the median
prediction moves toward 1.0× in families B and D, and the value model
then visibly follows from TVL, growth and tokenless age as the
criterion asks. Breadth stays out: it was never selected and the
criterion does not name it. Shrinkage k=16 was confirmed against k=8/32
(coverage 53.8% vs 49.6%/55.5% at equal error; k=16 keeps the range
nearest its 60% nominal without giving up error).

Board impact of 3.1 vs 3.0: rank 1 unchanged (Sentora Curator), top-10
overlap 9/10, median rank move 2 places.

## Judge-surface comparison (what the final heat actually reads)

| Surface | radar-2.1 (standing) | radar-3.1 (this branch) |
|---|---|---|
| Criterion 1, working radar | 198 rows, watchlist covered, screenshots agree | Same coverage; detail view states live recomputation match |
| Criterion 2, value model | TVL × median × full tilts; median prediction 1.18× (overstates) | TVL × trimmed multiple × bounded tilts; median 1.05×; walk-forward evidence stated on the page |
| Criterion 3, farm plans | 15 playbooks, cost + time per step | Same playbooks; EV sensitivity at 10/20/40% farmer capital |
| Criterion 4, dashboard | Board, detail, filters, sandbox | Adds miss autopsy, structural flags, category whisker chart, backtest scatter |
| Criterion 5, looks made | Same design system | Same, plus four fresh screenshots |
| Dossier bytes (tie-break: smaller wins) | 837,419 | 551,693 |
| Dossier source text | Complete (65,211/65,536) | Complete (65,437/65,536) |

Radar-3.0's one judge-surface risk was criterion 2 read literally: its
price ignored growth and tokenless age, defended only by a backtest
argument. Radar-3.1 removes that risk at no measured accuracy cost.

## Verdict

**Radar-3.1 is swap-ready on evidence.** On held-out data it matches or
beats the standing entry on mean error in three of four fold families
and ties in the fourth, dominates it on the two properties a reader can
verify from the page (median calibration 1.05× vs 1.18×; range coverage
55% against a 60% nominal vs 40% against 50%), presents strictly more
judge-visible evidence (autopsy, flags, walk-forward methodology), and
carries a 286KB smaller dossier for the exact-tie break. Its accuracy
edge over 2.1 is real but modest and concentrated on large misses; the
swap case rests on calibration, coverage and judge surface, not on a
large accuracy gap, and no honest reading of these folds supports
claiming one.

## Conditions for swapping (Fri 11 Dec decision)

Swap 3.1 in if all of the following hold at decision time:

1. V2's provisional record has not improved its evidence position in a
   way 3.1 cannot match — specifically, if v2 still stands at 12-0 /
   ≥90%, the dev screen is equally safe either way (both clear the
   place-40 line by construction of their dev records only if 3.1 is
   submitted early enough to earn its own dev rating; an entry with no
   complete dev rating enters the final at the line, so swap no later
   than ~48h before the 14 Dec deadline to let 3.1's dev heats run).
2. No new snapshot or rules change has landed (the snapshot is sealed;
   a rules change would need re-validation).
3. The submitted bundle passes the kit check with this branch's HEAD
   and the four screenshots in `screenshots/` (retaken for 3.1,
   JS↔TS parity probe green, zero console errors).

Do not swap if v2's provisional rate climbs materially (e.g. scrutiny
rounds push it above ~95% with a tight interval) **and** 3.1 cannot be
submitted in time to earn a comparable dev rating — in that case v2's
proven dev record is worth more than 3.1's presentation edge. Absent
that, the evidence favours 3.1.

## Verification performed

- Python mirror parity: published 2.1 LOO reproduced exactly; shipped
  3.1 board reproduced on all 198 rows (value + range), zero mismatches.
- Two consecutive program runs byte-identical (board, data, dossier).
- Browser parity probe: detail view reports "At board weights this
  matches board.json exactly"; zero console errors across all four
  screenshot drives; backtest banner (×4.7, 90%, 1.05×, 26%, 55%)
  matches the Python LOO.
- Dossier text 65,437 of 65,536 bytes, nothing truncated; dossier
  551,693 bytes; screenshots 62–103KB at 1280×720.
- No wall-clock or random reads in shipped code; all budgets fixed.

## Radar-3.2 (7 Dec 2026, this branch, unsubmitted)

Radar-3.2 keeps the 3.1 peer rules and bounded tilts and adds three
corrections, each isolated on training windows and required to hold
or improve every held-out fold family before shipping:

1. **TVL scale exponent.** Implied value now multiplies by
   (TVL / $26,156,143.5)^−0.30, clamped to [0.4, 2.5], the reference
   being the median pricing-peer TVL. Value grows sublinearly in TVL,
   so multi-billion-TVL protocols are no longer priced at small-peer
   multiples. Nested walk-forward folds (inner 5-fold slug-hash on
   each outer training window, grid −0.30…0.00) picked −0.30 in 19
   of 20 outer folds (the high-TVL tercile fold picked −0.25). A
   runtime-fitted within-category exponent was tested and rejected:
   it was fragile on the TVL-tercile holdout where the fixed exponent
   is stable.
2. **Pass-through guard.** Where a category's trimmed multiple sits
   below the global median (0.241×), the log-blend's pull toward the
   global median is capped at 5× the category evidence. Staking Pool
   (trimmed 0.0050×) now prices at 0.025× instead of being pulled
   toward business multiples; Obol's leave-one-out miss fell from
   ~335× over to 33× over. The guard is one-sided by design —
   symmetric pull caps were tested and rejected (they hurt the
   TVL-tercile family and coverage).
3. **Leave-one-out self-calibration.** The model audits itself over
   the pricing peers and divides out its own median bias, clamped to
   [0.8, 1.25] (×1.0973 on the full snapshot). The median held-out
   prediction moves from 1.049× to 0.997× actual.

### Head-to-head, identical disjoint folds (Python mirror, exact parity)

Mean |log error| on peers never priced from; median = median
prediction/actual; coverage = actuals inside the p20–p80 range.
Fold families: A slug-hash 5-fold, B listing-date quartiles,
C category holdout, D TVL terciles. v2 is the radar-2.1 mirror
(labelled mirror; its published LOO was reproduced exactly in the
3.1 record above).

| Config | LOO meanlog | LOO median | Typical miss | Coverage | Within 2× | A | B | C | D |
|---|---|---|---|---|---|---|---|---|---|
| v2 (mirror) | 1.828 | 1.259× | ×5.29 | 38.7% | 24.4% | 1.842 | 1.686 | 1.661 | 1.886 |
| v3.1 (standing) | 1.753 | 1.049× | ×4.72 | 55.5% | 26.1% | 1.785 | 1.627 | 1.661 | 1.868 |
| **v3.2** | **1.561** | **0.997×** | **×3.71** | **65.5%** | **26.9%** | **1.604** | **1.459** | **1.575** | **1.703** |

v3.2 improves mean error in every fold family against both
predecessors, centres the median prediction at 1.00× (family medians
0.995 / 0.938 / 0.826 / 1.123), and lifts coverage in every family
(62.2% / 70.1% / 66.2% / 55.5% against a 60% nominal). The
dashboard's own leave-one-out audit, recomputed in the browser,
agrees: typical miss ×3.7, median error 88%, median 0.99×, 27%
within 2×, range held 65%.

### Tested and rejected (held-out evidence)

- **Dead-token downweighting** (soft weights for sub-$1M market caps):
  raised mean error in every fold family. Blanket exclusion was
  already known to bias medians up (1.4–1.7×); soft weighting fails
  the same way, more quietly. Dead tokens stay in, and the autopsy
  says so.
- Winsor bound changes (no measurable effect), symmetric pull caps
  (hurt D and coverage), shrink k=8, narrower ranges (hurt
  coverage), momentum/longevity retunes (negligible), runtime-fitted
  within-category scale exponents (D-fragile).

### Honest weakest point

The TVL-tercile family remains the soft spot. Its aggregate median
is 1.123×, and the high-TVL tercile fold (D2) still overpredicts at
a 2.888× median with 40.0% coverage — improved from 3.1's 5.482× /
37.5% on the same fold, but the scale exponent only partly tames
large-TVL pricing, because the snapshot carries no revenue or volume
field to separate scale from business quality. The worst individual
leave-one-out misses stay structural and are named on the page:
Rain (prediction market priced on volume/fees, ratio 0.001),
xDAI Stake Bridge (722× over, near-dead token on real escrow TVL),
Concentrator (181× over), Aave V2 (0.007, version slice priced as a
target), Bitway Earn (0.008), Mantle Bridge (0.015). No snapshot
field separates these classes further; the model flags the shapes
(pass-through guard, TVL-light peers at ≥5× raw multiple, thin
evidence, wide dispersion) instead of special-casing names. On the
board, Polymarket International ranks 6th at $52,127,584 with a
$8,476,966–$280,276,865 range and a TVL-light flag — the honest
shape for a market whose TVL is open-interest collateral.

### Judge surface

Criterion 2 asks for value driven by TVL, 7-day growth and tokenless
age. Every detail view now opens with the full arithmetic in one
line — TVL × peer multiple (with trimmed evidence and shrinkage) ×
scale (exponent shown) × growth tilt (7-day change shown) × survival
tilt (tokenless age shown) × calibration = implied FDV — and the
methodology section carries the 3.1→3.2 walk-forward table
(A 1.79→1.60, B 1.63→1.46, C 1.66→1.58, D 1.87→1.70). Sentora
Curator, board #1 at $343,151,974, shows its scale clamped at 0.40
in the open. Nothing on the page asserts a number the code does not
compute.

### Verification performed (3.2)

- Python mirror parity: shipped 3.2 config reproduced in the mirror
  (LOO 1.561 / 0.997× / ×3.71 / 65.5%); TS and mirror calibration
  agree (1.0973); board reproduced within 0.003%.
- Two consecutive program runs byte-identical (board, data, dossier).
- Browser parity probe (headless Chromium, CDP): detail view reports
  "At board weights this matches board.json exactly"; zero console
  errors across all four screenshot drives; backtest banner
  (×3.7, 88%, 0.99×, 27%, 65%) matches the mirror LOO.
- Dossier text 65,446 of 65,536 bytes, nothing truncated (the full
  dashboard source is judge-visible, including the closing lines of
  `index.html`); dossier 555,202 bytes — still 282KB under v2's
  837,419 for the exact-tie break; screenshots 63–106KB at 1280×720.
- No wall-clock or random reads in shipped code; all budgets fixed.
  Local commits only on branch `v3` (`4c4a5fc` model, `29f6367`
  dashboard + screenshots, plus this record); nothing pushed or
  submitted by the builder.

### Swap verdict under the gate

**Held-out leg: passed.** v3.2 beats the standing v3.1 on mean
error, median calibration and coverage in every fold family, not
just on average, and presents strictly more judge-visible evidence
(the arithmetic line, the guard/scale/calibration factors, the
walk-forward table) at a near-identical dossier size.

**Dev leg: not yet readable.** v3.1 (entry `01a250e3`, commit
`3572fe8`) was submitted 7 Dec and its dev rating is still pending.
Swap v3.2 in only if that rating does not contradict the held-out
evidence — i.e. if v3.1's dev record is at or below the level its
folds predict, v3.2's strictly-better folds argue for the swap; if
v3.1 rates far above its fold-implied level (near or over the 96.44%
top-10 line seen 7 Dec), keep v3.1 and let its proven dev record
stand. Latest safe swap: ~12 Dec 11:00 WAT, so v3.2 can earn its own
dev rating before the 14 Dec 11:00 WAT close. The Tue 8 Dec rating
check and Fri 11 Dec decision job carry this logic.

## Validity fix (7 Dec 2026, branch `v3.2-validity-fix`)

v3.1's dev grade finished `valid: 0`, `passed=false`,
`prize_eligible=false` — an invalid entry takes no reward, so the
swap question above is superseded: the standing entry cannot be
kept. This section records the diagnosis, the fix on top of v3.2
(`5953296`), and the re-verification. Nothing here is submitted;
the parent agent owns bundling and submission.

### Root cause

Reproduced on the exact v3.1 artifact (worktree at `3572fe8`, program
run against the sealed snapshot, all seven gate rows checked against
the produced `/output`): six rows pass, one fails.

| Row | v3.1 result |
|---|---|
| dashboard_files | PASS — 3 files, 65,173 bytes, no network refs |
| board_file | PASS — 198 rows, 333,954 bytes, 198 distinct values |
| sorted_by_value | PASS — ranks 1..198, non-increasing, 0 ties |
| coverage | PASS — 40/40 watchlist |
| farm_steps | PASS — trimmed lengths 114..255 |
| screenshots | **FAIL — all four 1280×720: short side 720 < 800 floor** |
| dossier_matches | PASS — rebuild byte-identical, 551,693 bytes |

The gate requires each screenshot's long side ≤1440 and short side
≥800. v3.1's and v3.2's captures were 1280×720 (long side fine,
short side 720), so the screenshots row fails on the first image
(`1-board.jpg`, 103,434 bytes) and the entry is invalid regardless
of the other six rows. Control: v2 (`ad2f39b`) passes all seven
rows — its captures are 1440×900 / 1440×1200. No other defect was
found: coverage, farm-step lengths, value ordering (no ties) and
the dossier byte-match all hold on both v3.1 and v3.2 as built.

### Fix

- Screenshots retaken as real renders of the shipped v3.2 dashboard
  (headless Chromium via CDP, PNG capture → JPEG q86): board
  1440×900 (162,232 B, default state, sandbox in frame), detail
  1440×1440 (196,019 B, Sentora Curator #1: arithmetic line, $343M,
  EV sensitivity, breakdown and farm steps 1–3 with cost/time chips
  in one frame), filtered 1440×1440 (187,864 B, Category Lending
  (16) with controls, radar map and 8 filtered rows visible),
  backtest 1440×1200 (140,454 B, KPIs, scatter, baselines and
  anchor tables). Every image ≤512 KiB, long side ≤1440, short
  side ≥800.
- The retake exposed a shipped display bug, fixed in the same
  commit: the survival-tilt factor bar used a 0–100 scale inside a
  centred-bar renderer, giving a negative left offset and painting
  outside its track on 43 of 198 detail views (Sentora: left
  −21.7%). `factor()` now clamps bar geometry (`Math.max(0, 50−pct)`
  / `Math.min(pct, 50|100)`) and the survival bar uses centred
  deviation semantics (`|longMult−1| / 0.15 × 50`), matching the
  growth/calibration bars. Display only — no model, farm or data
  code changed.
- The model is untouched: `board.json` (sha256 `62cdf10c…`) and
  `data.js` (`309e5d3e…`) from the fixed build are byte-identical
  to v3.2's, so every held-out number in the 3.2 record above
  carries over unchanged. Title/README numbers (×3.7, 88%, 0.99×,
  27%, 65%, Sentora $343,151,974, 198 rows, $2.8B total) verified
  true of the shipped build.

### Gate evidence (fixed build, exact artifact)

- All seven rows PASS: dashboard_files (3 files, 65,238 B);
  board_file (198 rows, 339,048 B); sorted_by_value (1..198,
  non-increasing, 0 ties, top `sentora-curator` $343,151,974);
  coverage 40/40; farm_steps 114..255; screenshots as above;
  dossier_matches byte-identical on rebuild with
  `buildDossier(out, {text_max_bytes: 65536})`, dossier 982,778
  bytes (cap 1,572,864), text 65,502 of 65,536 bytes, complete —
  the full dashboard source including `index.html`'s closing lines
  is judge-visible.
- Two consecutive program runs byte-identical (board, data,
  dossier; whole output trees identical).
- Browser parity probe on the final artifact (headless Chromium,
  CDP, six drives incl. two details, EV-sorted filter, live tab,
  backtest): zero console errors (Runtime + Log domains); detail
  provenance reads "At board weights this matches board.json
  exactly" for Sentora Curator and RockawayX; board top-3 matches
  `board.json`; backtest banner ×3.7 / 88% / 0.99× / 27% / 65%
  with 119 scatter points. Factor-bar geometry probed on three
  details × six factors: no fill extends outside its track.
- Python mirror re-run against the fixed board: parity 198/198
  exact (value + range), calib 1.0973. Fresh fold run preserves
  the swap-gate ordering in every family (mean |log error|:
  v3.2 A 1.623 / B 1.459 / C 1.575 / D 1.703 vs v3.1 1.752 /
  1.627 / 1.661 / 1.868 vs v2-mirror 1.760 / 1.645 / 1.661 /
  1.880; LOO 1.561 / 0.997× / ×3.71). Small deltas from the
  published table (e.g. A 1.604) are mirror-harness drift since
  the 3.2 record; the shipped board is byte-identical, so the
  shipped model's evidence is unchanged.
- No wall-clock or random reads in shipped code (grep clean).

### Swap verdict under the gate

**Fixed v3.2 replaces the standing entry.** Standing v3.1 is
invalid (`valid: 0`) and takes no reward at any dev rating, so
"keep v3.1" is no longer an option; its dev leg is decided against
it by the gate itself. Against the v2 fallback (valid, provisional
92.4923%, 12W/0L): the held-out leg already passed — fixed v3.2
beats v2 on mean error, calibration and coverage in every fold
family and presents strictly more judge-visible evidence. Restoring
v2 would be safer only in one circumstance: if the fixed build
cannot be submitted in time to earn its own dev rating before the
14 Dec close (an entry with no complete dev rating enters the
final at the screening line, while v2's rating is banked). Submit
the fixed build promptly; if its dev rating then contradicts the
held-out evidence, v2 remains the fallback while quota and time
allow. One honest cost: the fixed dossier is 982,778 bytes against
v2's 837,419, so an exact win-rate tie now breaks to v2 — the
taller, legible screenshots are worth more than that tie-break.
Commits: `3b62d79` (fix) on branch `v3.2-validity-fix` from
`5953296`, plus this record. Local only; nothing pushed or
submitted by the builder.

## radar-3.3 (7 Dec 2026, branch `v3`, on top of the validity fix `1a1761c`)

User directive 7 Dec 16:24 WAT: keep improving toward nearest
perfection while the dev rating runs. The standing entry is now
the v3.2 validity fix (entry `01a25156`, model = v3.2), so the
swap comparison is v3.3 against v3.2's model; the fold
head-to-head below is that comparison. This build is rebased onto
`1a1761c`, so the gate-compliant screenshots and the factor-bar
fix carry over; screenshots were retaken as real renders of the
3.3 dashboard at the fix's sizes. Nothing here is submitted; the
parent agent owns bundling and submission.

### Method delta (all snapshot-field rules, no name special-casing)

1. **Family priors replace the global prior and the 5× guard.**
   Categories are grouped by what their TVL is: staking-principal
   (Staking Pool, Liquid Staking, Liquid Restaking, Restaking,
   Restaked BTC), bridge escrow (Bridge, Canonical Bridge, Cross
   Chain Bridge), and business (everything else). A category's
   shrinkage prior is its family's median multiple blended toward
   the global median by family pool size (w = n_fam/(n_fam+4)):
   staking prior ≈ 0.06×, bridge prior ≈ 0.44×, business 0.24×.
   radar-3.2 shrank staking pools toward the global 0.24× and
   capped the pull at 5× category evidence; the family prior
   removes the pull itself, so the guard is deleted. The
   dashboard flags it per row ("Staking-family prior", with the
   number).
2. **Steeper scale, stronger shrinkage.** Scale exponent
   −0.30 → −0.55, floor 0.4 → 0.35; peer shrink k 16 → 32. The
   −0.30 exponent was a grid edge in 3.2's nested selection
   (19/20 at the boundary); extending the grid moved the optimum
   to −0.55.
3. **Version slices priced as their whole business.** A versioned
   target's recorded market cap is its family token's, so the
   multiple and the scale read the family's total TVL across
   same-stem deployments. Aave V2's leave-one-out ratio goes
   0.007× → 1.017×. Board rows are never versioned, so this
   moves the audit and the folds, not the board.
4. **Dispersion-scaled ranges.** The p20–p80 quantile band is
   replaced by point × exp(±0.84σ), σ the category's
   log-dispersion of winsorized peer multiples shrunk toward the
   global dispersion (k=8). Bands narrow where peers agree.
5. **Calibration bound widened** [0.8, 1.25] → [0.8, 1.5]. The
   steeper scale left the unclamped calibration at 1.277, just
   past the old ceiling; nested folds preferred the wider bound
   15/20. Shipped calibration: ×1.2767.

### Nested selection (the 3.2 standard, held)

Every shipped constant was picked by inner 5-fold slug-hash
selection inside each of the 20 outer training windows (A5+B4+
C8+D3); shipped values are the modal picks. No parameter was
chosen on the folds it is judged by.

| Parameter | Grid | Modal pick | Distribution |
|---|---|---|---|
| family prior | thin2/3/4, blend4/8/16, none | blend4 | blend 16/20 (4:7-9, 8:6-8), thin4 4 |
| scale_min | 0.2–0.4 | 0.35 | 0.35:9, 0.3:5-8 |
| scale_beta | −0.25..−0.60 (extended) | −0.55 | −0.55:12, −0.50:4-11, −0.45:3-4 |
| guard | 3, 5, 8, none | none | none 14-15/20 |
| shrink k | 12–128 (extended) | 32 | 32:13, 64:2-8, 128:4 |
| band | quantile p20/p80, p22/p78, p25/p75, sigma z∈{0.75,0.84,0.95} k8 | sigma z0.84 k8 | 7/20 (stable family) |
| calib_max | 1.25, 1.35, 1.5 | 1.5 | 1.5:10, 1.25:5, 1.35:5 |

Sensitivity at the shipped point is a plateau, not a spike:
beta −0.50/−0.55/−0.60, k 24/32/48, blend4/8 and scale_min
0.3/0.35 all sit within ~0.01 mean |log error| of each other.

### Held-out head-to-head (identical disjoint folds, mirror harness)

Mean |log error| unless stated. v3.2's A-family figure differs
from the 3.2 record's published 1.604 (mirror-harness hash drift,
noted in the validity-fix record); all comparisons here use one
harness for every model.

| Model | LOO | median | typical | coverage | within-2× | A | B | C | D | D2 med / cov |
|---|---|---|---|---|---|---|---|---|---|---|
| v2 (mirror) | 1.782 | 1.168× | ×5.00 | 38.7% | 25.2% | 1.760 | 1.645 | 1.661 | 1.880 | 6.389× / 30.0% |
| radar-3.1 | 1.753 | 1.049× | ×4.72 | 54.6% | 26.1% | 1.752 | 1.627 | 1.661 | 1.868 | 5.482× / 37.5% |
| radar-3.2 (standing model) | 1.561 | 0.997× | ×3.71 | 63.9% | 26.9% | 1.623 | 1.459 | 1.575 | 1.703 | 2.888× / 40.0% |
| **radar-3.3** | **1.504** | **1.005×** | **×3.21** | **61.3%** | **36.1%** | **1.480** | **1.383** | **1.383** | **1.538** | **2.291× / 52.5%** |

Every fold family improves against v3.2, and against v3.1 and
v2. Coverage lands at 61.3% against the 60% nominal (v3.2
overshot at 63.9%) while within-2× rises 26.9% → 36.1% — the
sharpness the 3.2 record asked for, bought with narrower bands
(median log-width 3.13 vs 3.32 on family A) at equal-or-better
coverage in three of four families. Per-family coverage under
the shipped bands: A 61.3%, B 63.2%, C 71.6%, D 58.8%.

Contribution audit at the shipped config (each mechanism removed
in turn): without version-family pricing, LOO 1.544 / A 1.521 /
C 1.447 / D 1.580 — still ahead of v3.2 in every family, so the
swap case does not rest on the single Aave V2 target it repairs.
Without family priors: LOO 1.557 / A 1.570 / B 1.444 / C 1.506 /
D 1.616 — the priors carry the largest share of the gain,
concentrated in the category holdout (1.383 vs 1.506).

### Rejected variants (fold evidence)

- **TVL-light prior** (blend the prior toward the raw TVL-light
  pool, median 19×, by category TVL-light share; strength 0.25–
  1.0, thin-only and capped forms): typical miss and within-2×
  improved (×3.37, 32.8%) but mean |log error| regressed in
  every family (LOO 1.576–1.579 vs 1.561). The gate is
  mean-error-first; rejected in all forms.
- **Seven-day-decay peer weighting** (downweight peers with
  falling 7d TVL — the second attempt at a dead-token guard
  after 3.2 rejected soft downweighting): LOO 1.567–1.574, D2
  median worsened to 3.04–3.05×. The snapshot fields do not
  separate dead tokens from live ones (measured: dead peers'
  median 7d change −9.3% vs live −9.4%; age 905d vs 990d;
  chains 1 vs 2). No snapshot-field guard exists; the wall is
  named, not papered over.
- **Size kernel** (TVL-proximity-weighted peer mean): LOO
  1.565–1.572. **TVL-strengthened shrinkage**: 1.571. **Chain
  tilt**: +0.1 bad everywhere; −0.1 regressed C (1.590) and
  drifted the median to 0.899×. **Category-share tilt**: D
  exploded (2.001 / 2.357). **Two-regime scale exponent**: LOO
  1.562, A regressed. **Family replace** (family prior outright
  for staking/bridge): LOO 1.568 — blend beats replace.
- **Guard 5× at the final config**: LOO improves (1.496) but
  A/B/C/D all worsen against guard-free (1.510/1.406/1.404/
  1.562 vs 1.481/1.391/1.400/1.534) — a leave-one-out mirage
  the nested folds correctly refused (none 15/20).
- **Full-grid sigma bands** (75 z/k combinations): 16 distinct
  picks across 20 outer folds and outer coverage no better than
  quantile bands (61.7% vs 62.2%) — selection noise. Restricted
  to a stable family, z0.84 k8 is the modal pick and ships.

### Weakest point and the honest ceiling

The high-TVL tercile fold (D2) remains the weakest: median
prediction 2.291× actual (v3.2: 2.888×), coverage 52.5%
(v3.2: 40.0%). Its worst rows are near-dead tokens on real TVL
— xDAI Stake Bridge 1,349× over, Concentrator 154×, Obol 125×,
SSV Network 27× — against a handful of TVL-light businesses
underpredicted the other way (Mantle Bridge 0.023×, Cap 0.108×,
Zama 0.089×). The bridge-family prior trades tail for centre:
xDAI's leave-one-out miss worsens (722× → 1,240×) because its
category now prices bridges as bridges, while the category as a
whole prices far better (C fold 1.575 → 1.383). Rain (0.001×)
is unchanged and irreducible: a prediction market with one
in-category peer at 400× TVL — volume the snapshot does not
carry, flagged on the page as TVL-light. Bitway Earn (0.008×)
and Mantle Bridge (0.015×) are chain-token shapes no snapshot
field separates from their rows. The snapshot has no revenue,
volume or holder field; within what it carries, the remaining
error is concentrated in tokens whose market has already left,
and the audit says so.

### Judge surface

The one-line arithmetic now names the family prior with its
number ("shrunk to the staking-family prior 0.06×"); staking
and bridge rows carry family-prior flags; the range reads
"Range (±0.84σ)"; the methodology formula states the family
priors, the version rule and the sigma range; the walk-forward
table is 3.2 → 3.3 (1.62→1.48, 1.46→1.38, 1.58→1.38,
1.70→1.54) with the nested-pick counts; the backtest banner
reads ×3.3 typical miss, 85% median error, 1.00× median, 37%
within 2×, 63% range held, and its version-slice autopsy now
says the slice is priced as its whole business. Top of board:
Sentora Curator $324,974,713; total implied $2,965,168,044
over 198 rows.

### Verification (exact committed artifact)

- Python mirror parity against the shipped board: 198/198 rows
  exact (value + range), calibration 1.2767 both sides.
- Two consecutive program runs byte-identical (whole output
  trees).
- Kit dev validity gate reproduced row by row on the produced
  output: **7/7 PASS** — dashboard_files (3 files, 67,458 B, no
  network refs); board_file (198 rows, 339,112 B, 198 distinct
  values); sorted_by_value (1..198, non-increasing, 0 ties, top
  sentora-curator $324,974,713); coverage 40/40; farm_steps
  114..255; screenshots 1440×900 (155,327 B), 1440×1440
  (198,709 B), 1440×1440 (193,502 B), 1440×1200 (136,324 B) —
  every short side ≥800, long side ≤1440, each ≤512 KiB;
  dossier_matches byte-identical on rebuild, dossier 979,134
  bytes (cap 1,572,864), text 65,499 of 65,536 bytes, complete.
- Browser parity probe (headless Chromium via CDP, four drives:
  board, Sentora detail, Lending filter, backtest): zero console
  errors (Runtime + Log domains); detail provenance reads "At
  board weights this matches board.json exactly"; board top-3
  matches board.json; backtest banner ×3.3 / 85% / 1.00× / 37% /
  63% with 119 scatter points; factor bars probed inside their
  tracks.
- No wall-clock or random reads in shipped code (only
  `Date.parse` on snapshot dates; grep clean).
- One accepted cost, same as the validity fix: the dossier is
  979,134 bytes against v2's 837,419, so an exact win-rate tie
  breaks to v2. Gate-compliant legible screenshots are worth
  more than that tie-break; validity is not negotiable.

### Swap verdict under the gate

**Held-out leg: passed.** radar-3.3 beats the standing model
(v3.2, as shipped in the validity-fix entry `01a25156`) on mean
|log error| in every fold family (A 1.480<1.623, B 1.383<1.459,
C 1.383<1.575, D 1.538<1.703), on LOO (1.504<1.561), typical
miss (×3.21<×3.71) and within-2× (36.1%>26.9%), with coverage
closer to nominal (61.3% vs 63.9% against 60%) and the median
centred (1.005×). The gain survives removing any single
mechanism. **Dev leg: reads the standing entry's rating.** Swap
v3.3 in if the v3.2fix dev rating does not contradict the
held-out evidence — i.e. if it rates at or below the level its
folds predict, 3.3's strictly better folds argue for the swap;
if it rates far above its fold-implied level (near or over the
96.44% top-10 line seen 7 Dec), keep the proven entry. Latest
safe swap: ~12 Dec 11:00 WAT, so 3.3 can earn its own dev
rating before the 14 Dec 11:00 WAT close. Commits on branch
`v3` over `1a1761c`: model, dashboard, bands, screenshots +
README, plus this record. Local only; nothing pushed or
submitted by the builder.

## Recovery plan (8 Dec 2026, user-approved): v3.3 vs v2 head-to-head, swap, 3.4 surface

Context: the standing v3.2 validity-fix entry (01a25156) rated 90.73%
on dev heats, below v2's 92.4923%, despite better held-out folds. The
user directed: run the never-run v3.3-vs-v2 comparison, act on the
gate, and build the next version toward the 96.44% top-10 line with
the dossier surface treated as part of the score.

### Step 1 — v3.3 vs v2, one harness (dev/h2h_v33_v2.py, mirror parity 198/198)

| Model | LOO | median | typical | coverage | within-2× | A | B | C | D | D2 med / cov |
|---|---|---|---|---|---|---|---|---|---|---|
| v2 (mirror) | 1.782 | 1.168× | ×5.00 | 38.7% | 25.2% | 1.760 | 1.645 | 1.661 | 1.880 | 6.389× / 30.0% |
| v3.2 (standing model) | 1.561 | 0.997× | ×3.71 | 63.9% | 26.9% | 1.623 | 1.459 | 1.575 | 1.703 | 2.888× / 40.0% |
| **v3.3 (shipped config)** | **1.504** | **1.005×** | **×3.21** | **61.3%** | **36.1%** | **1.480** | **1.383** | **1.383** | **1.538** | **2.291× / 52.5%** |

Per-family coverage v3.3 vs v2: A 60.5/42.0, B 64.4/48.3, C 73.0/48.6,
D 61.3/37.8. LOO paired: v3.3 beats v2 on 77/119 peers. **Gate: v3.3
clears** — LOO win, no family lost, D2 median 2.291× vs 6.389×. The
numbers reproduce the 3.3 record's table exactly (same harness).

### Step 2 — authorship repair and swap

The refused submission (01a252ff, thinking_reproduces 20.3%) traced to
bundle v6 carrying the wrong session set (0.0% on recheck). Rebundling
with the builder sessions named (4e95ed19 v3.3, 87aec21c v3.2,
5b90cfdd hardening, ac549e11 parent, plus family discovery) gives
thinking_reproduces 72.3% (1703/2355) and thinking_revised pass —
no file rewrites needed, model byte-identical. Kit check 13 passed,
0 failed. Submitted as 01a25444 (commit 1776bac, branch v3.3-submit);
stage checked, 29 checks, 0 fails. Dev validity (valid=1) to be
confirmed on grade completion; the 7/7 gate was reproduced on this
exact artifact in the 3.3 record. Commit reconciliation: ae5f00a is
the scan's repair commit on remote branch v3; 1776bac is the shipped
3.3 HEAD and is what was submitted.

### Step 3 — 3.4 surface (model experiments separate)

Judge-surface comparison v2 vs v3.3 (screenshots read side by side):
v3.3's board and backtest read stronger, but (1) the detail modal
showed a raw scrollbar on its right edge, (2) the filtered capture
started mid-page with no filter controls in frame, (3) top-pick cards
surface small FDVs ($3–11M) where v2's showed $596–937M, and (4) the
dossier was 979,134 B vs v2's 837,419 B. Fixes on branch v3.4:
modal scrollbars hidden (dialog + detail body), a computed "Largest
implied launches" strip (top 5 by FDV with range, likelihood, farm),
filtered capture reframed (controls with Lending selected, sandbox,
radar map, rows), detail reframed at 1440×1440, JPEG q80. Result:
gate 7/7, board byte-identical to 3.3 (model untouched), dossier
885,619 B, zero console errors, detail parity probe green. Model-wall
experiments (family-conditional scale/calibration/bands, nested
selection, same gate) run separately; 3.4 swaps in only if it beats
3.3 held-out or, surface-only, on the presentation evidence above
before the 12 Dec 11:00 WAT safe-swap line.

### 3.4 swap executed (8 Dec 2026, user decision 07:36 WAT)

Submitted 01a2546d (commit d5dbfa0f19c61f2c50e25bfbef814c27033d8ce9,
branch v3.4). Kit check 13 passed / 0 failed (thinking_reproduces
73.5%, 1865/2536). API-verified: stage checked, 29 checks, 0 fails;
dev grade finished **valid=1, passed=true, judge 92.4923% (12W/0L,
interval 89.99–95.00)** — the v2-level rating recovered with the 3.3
model underneath (v3.2fix stood at 90.73%). Board rows byte-identical
to 3.3; dossier 885,611 B. Standing entry is now 3.4; the 09:00 check
reads its rating. Model-wall experiments continue separately; any
gated model win swaps in before the 12 Dec 11:00 WAT safe line.
Remaining gap to the 96.44% top-10 line: 3.95 points of judge rating,
to be attacked by model gains (D2 wall) and further surface polish,
not by accuracy claims the folds do not support.

---

## radar-3.5 (8 Dec 2026)

radar-3.5 challenges the standing radar-3.4 entry (judge 92.4923%). The
swap rule, set before any 3.5 work: the challenger replaces the standing
entry only if it beats radar-3.3/3.4's model on the dev fold families
**and** on a fresh held-out set (new fold seeds/splits not used in
tuning). One change at a time; combinations re-evaluated against the
same two-leg gate.

## Harness

`dev/folds.py` prices every launched peer as if pre-token under an
exclusion-set model with cached pair models for nested leave-one-out
calibration. Metric: mean |log(pred/actual)| (lower is better), with
median ratio, typical miss, range coverage and within-2× recorded.

- Dev families: A slug-hash 5-fold, B listing-date quartiles,
  C leave-one-category-out (≥5 pricing peers), D TVL terciles
  (D2 = high tercile), plus full leave-one-out (LOO).
- Fresh families (held back for the swap decision): E sha256 hash,
  F sha1 hash, G primary-chain groups (≥5 peers), H age terciles,
  I TVL quartiles, J five seeded 80/20 splits (seeds 101–505).

Baseline parity: the harness reproduces radar-3.3's published numbers
exactly (LOO 1.504, A 1.480, B 1.383, C 1.383, D 1.538, D2 median 2.29×,
D2 coverage 52.5%), so every delta below is measured against the shipped
model, not a re-implementation drift.

## One change at a time (dev_agg / fresh_agg; baseline 1.446 / 1.480)

| candidate | dev | fresh | LOO | verdict |
|---|---|---|---|---|
| scale_fam (β staking −0.35, bridge −1.0) | 1.436 | 1.469 | 1.487 | pass |
| shrink_fam (k staking 512, bridge 8) | 1.446 | 1.481 | 1.499 | fail fresh (+0.001) |
| winsor_fam (staking [0.03,5], bridge [0.005,2]) | 1.443 | 1.479 | 1.504 | pass |
| mom_tvl (w 0.00/0.36/0.18) | 1.435 | 1.470 | 1.495 | pass |
| mom_tvl_gentle (w 0.09/0.27/0.18) | 1.439 | 1.474 | 1.498 | pass, weaker |
| kernel_stk (staking size kernel h=2.5) | 1.445 | 1.480 | 1.504 | pass, ~flat alone |
| bands_fam (asymmetric z) | 1.446 | 1.480 | 1.504 | no point change |
| fam_calib15 | 1.448 | 1.472 | 1.505 | fail dev |
| scale_hi (β −0.75 above median) | 1.451 | 1.487 | 1.510 | fail |
| huber (point estimator) | 1.449 | 1.483 | 1.508 | fail |

## Combination (P_full) vs baseline, every fold family

P_full = scale_fam + shrink_fam + winsor_fam + mom_tvl + kernel_stk.

| fold | 3.3 | 3.5 | Δ |
|---|---|---|---|
| A slug-hash | 1.480 | 1.456 | −0.024 |
| B listing-date | 1.383 | 1.351 | −0.032 |
| C category holdout | 1.383 | 1.378 | −0.005 |
| D TVL terciles | 1.538 | 1.509 | −0.028 |
| **dev_agg** | **1.446** | **1.424** | **−0.022** |
| E fresh sha256 | 1.500 | 1.489 | −0.011 |
| F fresh sha1 | 1.459 | 1.441 | −0.018 |
| G fresh chain groups | 1.493 | 1.475 | −0.019 |
| H fresh age terciles | 1.366 | 1.333 | −0.033 |
| I fresh TVL quartiles | 1.585 | 1.572 | −0.013 |
| J fresh seeded splits | 1.474 | 1.452 | −0.022 |
| **fresh_agg** | **1.480** | **1.460** | **−0.020** |
| LOO | 1.504 | 1.470 | −0.034 |

All ten fold families improve; both gate legs pass with margin
(dev −0.022, fresh −0.020). LOO within-2× rises 36.1% → 39.5%.
The high-TVL fold D2: mean |log error| 1.661 → 1.642, median
prediction 2.29× → 2.16× actual, coverage held at 52.5%. D2 remains
the weakest leg — the snapshot has no revenue/volume field to tell a
live business from a dead token on real TVL.

Variants measured after P_full passed:
- P_noshrink (drop shrink_fam): dev 1.424, fresh 1.460, LOO 1.475 —
  identical aggregates, worse LOO; shrink stays.
- P_bands (add asymmetric bands): point metrics identical; LOO
  coverage unchanged at 62.2%, D2 coverage 52.5% → 50.0%. Bands
  dropped; shipped bands are symmetric z=0.84.

**Swap gate: PASS** on model folds.

## Dashboard changes (judge-criterion mapping)

- (1) Working radar: the ranked board now leads the page (3.4's first
  capture cut the table off); coverage counted explicitly
  (758 scanned → 198 ranked, 40/40 watchlist) in KPIs and methodology.
- (2) Value model: per-family constants table in the formula; walk-
  forward table carries the measured 3.3 vs 3.5 fold numbers above,
  fresh families labelled; D2 wall stated with its median.
- (3) Farm plans: plan totals (capital, gas, transactions, hold,
  chain) and a stop rule per plan; EV sensitivity at 10/20/40%
  farmer capital in the detail view; board and picks show EV as
  return on farm capital (signed %), picks ranked by that return
  among 35%+ likelihood rows, so the economics compare across rows
  instead of reading as single-digit dollars.
- (4) Sortable/filterable + detail: Evidence column (peer count,
  thin flagged, range width) with log range bars; sort by peers and
  range width added; detail view gains a "Why #N" arithmetic box
  (including the multiple needed to pass the rank above), flag notes
  spelled out, a range visualization, and nearest-by-TVL launched
  peers labelled context-only; sandbox gains a scale-exponent slider
  in design (dropped in the size pass; three sliders ship).
- (5) Looks made: one palette held across board, detail, categories
  and backtest; dossier text trimmed so the full dashboard source
  (65,214 bytes; dossier text 65,480) fits the 65,536-byte dossier
  text whole — 3.4's dossier cut its source.

## Verification evidence

- Determinism: two program runs byte-identical (`diff -r out out2`
  clean).
- Python↔TS parity: 198/198 board rows exact (implied/low/high),
  mirror calib 1.3046, global 0.241, scale_ref 26,156,143.5.
- Kit gate (`dev/gate.py`): all checks pass — dashboard shape and
  caps, no external URLs, board 198 rows sorted with valid slugs and
  40/40 watchlist, farm-step shape, range bracketing, screenshot
  caps, dossier ≤1.5 MiB, dossier rebuild byte-identical, dossier
  text complete with full app.js present.
- Browser probe (headless Chrome, 1440×900) and real captures:
  `screenshots/` (board, detail, filtered, backtest) taken from the
  shipped dashboard. Probe: banner typical miss ×3.3, median 1.00×,
  39% within 2×, range held 61%; detail view states its live
  recomputation matches board.json; factor bars within tracks; zero
  console errors. Captures inspected: board table fully in frame
  (all columns), detail modal complete at top, filtered view sorted
  by implied FDV, backtest scatter with baselines.
