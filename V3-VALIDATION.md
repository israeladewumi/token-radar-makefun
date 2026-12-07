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
