# radar-3.0 (v3 branch) — what changed vs radar-2.1 (v2, live entry)

Prepared 4 Dec 2026 while v2 sits at a provisional 12-0 judge record.
Nothing here is submitted; main still holds v2.

## Model changes (selected by leave-one-out backtest, 119 peers)

| Metric | radar-2.1 | radar-3.0 |
|---|---|---|
| Median prediction | 1.18x actual | 1.02x actual |
| Typical miss | x5.03 | x4.64 |
| Median abs. error | 90.6% | 88.2% |
| Within 2x | 25.2% | 26.9% |
| Range coverage | 39.5% (p25-p75) | 56.3% (p20-p80) |

1. Category multiple: median -> trimmed geometric mean (extremes dropped
   at 5+ peers). Robust to one distorted peer; every peer still counts.
2. Price = TVL x peer multiple. Momentum/longevity/breadth multipliers
   removed from price: with them the backtest is worse on every metric.
   They remain in launch likelihood, farm urgency, and as sandbox tilts
   (default off).
3. Range p25-p75 -> p20-p80 (the old band held 40% vs 50% nominal).

Variant search (40+ configs): shrinkage k grid, geomean/trimmean,
empirical-Bayes shrinkage, family hierarchy, dispersion-scaled k,
TVL-weighted means, dead-token and bridge exclusions, rest exponents.
Excluding dead/bridge peers biased medians up (median ratio 1.4-1.7)
and was rejected; EB matched trimmean on calibration but not typical
miss. Paired per-peer |log error| vs v2: 59 better / 60 worse — the
gain is calibration and mid-field accuracy, not breadth. Worst misses
are unchanged: they are structural (see autopsy), not noise.

## Worst-miss diagnosis (all structural)

- Rain (1696x under): prediction market; mcap prices volume/fees,
  TVL is open-interest collateral. No snapshot field can see it.
- xDAI Stake Bridge (1385x over), Concentrator (210x), Obol (313x):
  dead or near-dead tokens (mcap < $1M) over real TVL.
- Bitway Earn (128x under): chain token in a Basis Trading row.
- SSV/Obol class: staking principal is not revenue (multiples ~0.003).
- Aave V2: version slice (already set aside from pricing).

## Dashboard additions

- Miss-autopsy panel: five worst misses with structural cause class
  and the model's response, computed from snapshot fields only.
- Structural flags on detail views: pass-through TVL (category
  trimmed multiple < 0.05x), thin peer evidence (< 3 peers), wide
  dispersion (p80/p20 > 10x).
- Sandbox reframed: peer weight + momentum/longevity tilts defaulting
  off, labelled backtest-rejected.

## Data freshness

Snapshot is sealed grader input (as_of 2026-11-14); the program reads
/input/snapshot.json at grading, so no refresh ships in the repo.
Live DefiLlama check 4 Dec: 2 of 198 board rows now show tokens —
doppler-finance (XDP, $11.9M mcap vs $22.5M implied, inside range)
and infinifi (INFI, $1.0M vs $17.1M implied, below range). In a
refreshed snapshot both would move to the peer set.

## Verification

Gate mirror clean (board issue check, dossier caps), dossier text
65,400/65,536 bytes whole (no truncation), JS<->TS parity exact on
all 198 rows, two runs byte-identical, zero console errors,
4 screenshots 1280x720 <= 131KB.
