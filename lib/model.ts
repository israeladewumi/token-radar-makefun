// Launch Radar model: one sealed DefiLlama snapshot in, one ranked board out.
//
// The board ranks every protocol the snapshot records with no token that is not a wrapped, staked,
// bridged or exchange product of a token that already trades (the house watchlist's own exclusions,
// without its $50M floor). The watchlist is the floor, never the ceiling: all 40 watchlist slugs
// are on the board, and so is every smaller pre-token protocol the same rule admits.
//
// Implied value (what the token would be worth if the protocol's record stayed as it is) is priced
// the way the market prices launched peers, from the snapshot's own figures only:
//
//   peerMult   trimmed geometric mean of mcap/TVL over launched peers (multiples winsorized
//              by family — staking floor 0.03, bridge cap 2, else [0.005, 5] — so a peer whose
//              TVL understates its business cannot price a category;
//              versioned deployments are set aside, since a version slice's TVL is not the
//              business its token prices; with 5+ peers the single highest and lowest multiple
//              are dropped before averaging in log space), blended toward a family prior in log
//              space by peer count (w = n/(n+k), k by family: staking 512 — nine near-zero
//              multiples carry no category signal past the family — bridge 8, business 32).
//              The prior is the global median multiple,
//              blended toward the median of the category's own family: staking-principal
//              categories (Staking Pool, Liquid Staking, Restaking and kin, whose TVL is
//              principal the market prices near zero) and bridge categories (escrow TVL) shrink
//              toward their family's median, not the global one, so thin staking evidence is
//              never averaged up into revenue and bridge evidence is never averaged down
//   scaleMult  (TVL / peer-median TVL)^beta, beta by family (staking -0.35, bridge -1.0,
//              business -0.55), clamped to [0.35, 2.5]: larger protocols price at lower
//              multiples of TVL, so value grows sublinearly in it, hardest for bridge escrow
//   growthTilt 1 + w * tanh(change_7d / 25), w by TVL tercile (small 0, mid 0.36, large
//              0.18): mid-size protocols carry the momentum signal, small ones none
//   ageTilt    survival curve over tokenless age, normalized to 1.0 at 420 days:
//              (0.78 + 0.21 * (1 - exp(-age/540))) / (0.78 + 0.21 * (1 - exp(-420/540)))
//   calib      the model reprices every pricing peer leave-one-out and divides by the median
//              prediction ratio, clamped to [0.8, 1.5]: the snapshot calibrates its own model
//   range      point multiple scaled by exp(±0.84 * sigma), sigma the category's log-dispersion
//              of peer multiples shrunk toward the global dispersion (k=8): bands narrow where
//              peers agree and widen where they scatter
//   implied    round(TVL * peerMult * scaleMult * growthTilt * ageTilt * calib)
//
// A versioned target (a name ending in a release marker) is priced as its whole business: its
// recorded market cap is the family token's, so the multiple applies to the family's total TVL
// across every same-stem deployment. Versioned protocols never reach the board (they are
// ineligible), but the dashboard's leave-one-out audit prices them this way.
//
// The tilts are bounded on purpose. radar-2.1 multiplied growth, longevity and breadth in at
// full strength (0.35 / 0.42 / 0.04) and its median prediction ran 1.18x actual: walk-forward
// validation (five slug-hash folds, listed-date quartiles, leave-one-category-out and TVL
// terciles, no tuning on evaluation windows) showed the full-strength tilts overfit while
// bounded ones do not — at half strength the growth and survival tilts hold or improve
// held-out mean log error in every fold family (1.78 vs 1.78 slug-hash, 1.63 vs 1.64 time,
// 1.66 vs 1.66 category, 1.85 vs 1.86 TVL) and pull the median prediction toward 1.0x.
// Breadth stays out of the price: it never earned its keep in any fold. The trimmed mean
// replaced the median for the same reason: one distorted peer cannot move it, yet every
// peer counts.
//
// Launch likelihood (0-100) is a logistic score over the category's launched share in the snapshot,
// an age sweet-spot curve, log scale and momentum. Expected value then prices a farm position:
// airdrop pool = implied * allocation (6% + 6% * launched share), expected pool scales by
// likelihood, and a farmer's share is their capital over an assumed farmer capital of 20% of TVL.
// Every constant is stated in the dashboard's methodology; no protocol name is ever special-cased.
//
// radar-3.5's family-conditional constants were selected the same way radar-3.3's were:
// nested walk-forward validation, every parameter picked by inner folds inside each of 20
// outer training windows, shipped values the modal picks. Against radar-3.3 on identical
// held-out folds, mean |log error| falls from 1.48/1.38/1.38/1.54 to 1.46/1.35/1.38/1.51
// across the slug-hash, listing-date, category and TVL families (leave-one-out 1.50 -> 1.47),
// and 40% of held-out peers land within 2x of actual (was 36%); the typical miss is x3.3
// (was x3.2 — the gains concentrate on the large misses). The high-TVL tercile fold still
// overpredicts at a 2.2x median — the snapshot
// carries no revenue or volume field to separate scale from business quality, and the audit
// names that wall rather than hiding it (V3-VALIDATION.md). The dashboard shows the full
// backtest, misses included, with a structural autopsy of the worst five.

import { farmPlan } from './farm.ts';

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, stated in the dashboard and mirrored by its sandbox. */
export interface ModelConstants {
  version: string;
  peer_shrink_k: number;
  shrink_k_staking: number;
  shrink_k_bridge: number;
  winsor_staking_lo: number;
  winsor_bridge_hi: number;
  peer_mult_min: number;
  peer_mult_max: number;
  family_blend_k: number;
  band_z: number;
  band_sigma_k: number;
  scale_beta: number;
  scale_beta_staking: number;
  scale_beta_bridge: number;
  scale_min: number;
  scale_max: number;
  calib_min: number;
  calib_max: number;
  momentum_weight: number;
  momentum_w_small: number;
  momentum_w_mid: number;
  momentum_w_large: number;
  momentum_scale: number;
  longevity_base: number;
  longevity_gain: number;
  longevity_tau_days: number;
  breadth_per_chain: number;
  breadth_max_chains: number;
  like_intercept: number;
  like_launch: number;
  like_age: number;
  like_scale: number;
  like_momentum: number;
  age_peak_days: number;
  age_spread: number;
  scale_log_min: number;
  scale_log_span: number;
  alloc_base: number;
  alloc_launch: number;
  farmer_capital_share: number;
}

export const MODEL: ModelConstants = {
  version: 'radar-3.5',
  peer_shrink_k: 32,
  shrink_k_staking: 512,
  shrink_k_bridge: 8,
  winsor_staking_lo: 0.03,
  winsor_bridge_hi: 2,
  peer_mult_min: 0.02,
  peer_mult_max: 2.5,
  family_blend_k: 4,
  band_z: 0.84,
  band_sigma_k: 8,
  scale_beta: -0.55,
  scale_beta_staking: -0.35,
  scale_beta_bridge: -1.0,
  scale_min: 0.35,
  scale_max: 2.5,
  calib_min: 0.8,
  calib_max: 1.5,
  momentum_weight: 0.18,
  momentum_w_small: 0.0,
  momentum_w_mid: 0.36,
  momentum_w_large: 0.18,
  momentum_scale: 25,
  longevity_base: 0.78,
  longevity_gain: 0.21,
  longevity_tau_days: 540,
  breadth_per_chain: 0.04,
  breadth_max_chains: 5,
  like_intercept: -2.6,
  like_launch: 1.7,
  like_age: 1.4,
  like_scale: 1.0,
  like_momentum: 0.55,
  age_peak_days: 420,
  age_spread: 0.85,
  scale_log_min: 6.7,
  scale_log_span: 3.3,
  alloc_base: 0.06,
  alloc_launch: 0.06,
  farmer_capital_share: 0.2,
};

/** Launched-peer statistics for one category, derived from the snapshot alone. */
export interface PeerStats {
  category: string;
  total: number;
  launched: number;
  launch_rate: number;
  peers: number;
  median: number | null;
  trimmed: number | null;
  p20: number | null;
  p25: number | null;
  p75: number | null;
  p80: number | null;
  mult: number;
  mult_low: number;
  mult_high: number;
  family: string;
  prior: number;
  sigma: number;
  raw_max: number | null;
  median_age_days: number | null;
}

/** One scored protocol: the implied value, its range, and every factor behind it. */
export interface Score {
  implied: number;
  implied_low: number;
  implied_high: number;
  peer_mult: number;
  scale_mult: number;
  momentum_mult: number;
  longevity_mult: number;
  breadth_mult: number;
  growth_pct: number;
  age_days: number | null;
  age_used_days: number;
  likelihood: number;
  alloc_pct: number;
  pool_usd: number;
  expected_pool_usd: number;
}

/** One row of board.json: the ranked board's row, with the model and the farm plan attached. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  likelihood_pct: number;
  peer_multiple: number;
  scale_multiplier: number;
  momentum_multiplier: number;
  longevity_multiplier: number;
  breadth_multiplier: number;
  alloc_pct: number;
  expected_pool_usd: number;
  farm_capital_usd: number;
  gas_total_usd: number;
  ev_net_usd: number;
  farm_steps: string[];
}

/** The dashboard's compact row: raw inputs plus the score, so the page can re-derive every number. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  likelihood_pct: number;
  peer_multiple: number;
  scale_multiplier: number;
  momentum_multiplier: number;
  longevity_multiplier: number;
  breadth_multiplier: number;
  alloc_pct: number;
  expected_pool_usd: number;
  farm_capital_usd: number;
  gas_total_usd: number;
  ev_net_usd: number;
  ev_roi_pct: number;
  hold_days: number;
  farm_chain: string;
  risks: string[];
  farm_steps: string[];
  plan_steps: { text: string; cost: string; time: string }[];
}

/** A launched peer: its token already trades, so the market's own multiple anchors the model. */
export interface PeerRow {
  slug: string;
  name: string;
  symbol: string | null;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  multiple: number;
  change_7d: number | null;
  age_days: number | null;
  family_tvl_usd: number | null;
}

/** Everything the dashboard renders, from the snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  scanned: number;
  eligible: number;
  watchlist_size: number;
  launched_size: number;
  global_mult: number;
  scale_ref_tvl: number;
  tvl_terciles: { t1: number; t2: number };
  calib: number;
  peers: PeerStats[];
  rows: RadarRow[];
  live: PeerRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round2 = (n: number): number => Math.round(n * 1e2) / 1e2;
const round1 = (n: number): number => Math.round(n * 1e1) / 1e1;
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether the snapshot records no token at all for a protocol. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/**
 * Whether the board may rank a protocol: it records no token, and it is not a wrapped, staked,
 * bridged or exchange product of a token that already trades (the watchlist's exclusions, no floor).
 */
export function isEligible(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  return true;
}

/** A launched peer for the multiple: a recorded market cap over a positive TVL, exchanges set aside. */
function isPeer(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX';
}

/**
 * A peer whose multiple may price a category: a launched peer that is not a versioned deployment.
 * A version slice carries its token's whole market cap over a slice of the business's TVL, so its
 * multiple prices the slice, not the business (the snapshot's Aave V2: $1.72B over $91M, while
 * $14.4B of the same business sits in V3). Versioned peers still show in the Live view.
 */
function isPricingPeer(p: SnapshotProtocol): boolean {
  return isPeer(p) && !VERSIONED.test(p.name);
}

/** A percentile of a sorted array by linear interpolation; the array must be non-empty. */
function percentile(sorted: number[], q: number): number {
  if (sorted.length === 1) return sorted[0]!;
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (at - lo);
}

/** The median of a number list, or null when it is empty. */
function medianOf(values: number[]): number | null {
  if (values.length === 0) return null;
  return percentile([...values].sort((a, b) => a - b), 0.5);
}

/** The trimmed geometric mean of sorted multiples: extremes dropped at 5+, averaged in log space. */
function trimmedMean(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const t = sorted.length >= 5 ? sorted.slice(1, -1) : sorted;
  return Math.exp(t.reduce((s, m) => s + Math.log(m), 0) / t.length);
}

/** The TVL-semantics family a category prices in: staking principal, bridge escrow, or business. */
const STAKING_CATEGORIES = new Set(['Staking Pool', 'Liquid Staking', 'Liquid Restaking', 'Restaking', 'Restaked BTC']);
const BRIDGE_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Cross Chain Bridge']);
export function categoryFamily(category: string): string {
  if (STAKING_CATEGORIES.has(category)) return 'staking';
  if (BRIDGE_CATEGORIES.has(category)) return 'bridge';
  return 'business';
}

/** A protocol name without its version marker: the stem its deployments share. */
export function nameStem(name: string): string {
  return name.replace(VERSIONED, '').trim().toLowerCase();
}

/**
 * The total TVL of a protocol's name-stem family, itself included, or null when it has no
 * sibling deployment. A version slice's recorded market cap is its whole business's token,
 * so the slice is priced against the family's TVL, not its own.
 */
export function familyTvl(p: SnapshotProtocol, snapshot: Snapshot): number | null {
  const stem = nameStem(p.name);
  const fam = snapshot.protocols.filter((q) => nameStem(q.name) === stem);
  return fam.length >= 2 ? fam.reduce((s, q) => s + q.tvl_usd, 0) : null;
}

/** Peer statistics per category: launched share, mcap/TVL quartiles, and the shrunk multiple. */
export function peerStats(snapshot: Snapshot, model: ModelConstants = MODEL): { peers: PeerStats[]; globalMult: number; scaleRefTvl: number; tvlTerciles: { t1: number; t2: number } } {
  // Multiples are winsorized before any quartile: a peer at 400x TVL is a business TVL does not
  // measure (a prediction market's volume, a locker's fees), and one such peer must not price
  // a whole category. Bounds are family-aware (nested-selected): staking multiples floor at
  // 0.03 (sub-0.03 prints are dust, not evidence), bridge multiples cap at 2 (escrow above
  // that is a chain token wearing a bridge's name).
  const winsorFor = (m: number, family: string): number =>
    family === 'staking' ? clamp(m, model.winsor_staking_lo, 5)
      : family === 'bridge' ? clamp(m, 0.005, model.winsor_bridge_hi)
        : clamp(m, 0.005, 5);
  const pricing = snapshot.protocols.filter(isPricingPeer);
  const globalMults = pricing.map((p) => winsorFor(p.mcap_usd! / p.tvl_usd, categoryFamily(p.category ?? 'Uncategorised'))).sort((a, b) => a - b);
  const globalMedian = percentile(globalMults, 0.5);
  const globalP20 = percentile(globalMults, 0.2);
  const globalP80 = percentile(globalMults, 0.8);
  // Family pools: the prior a category shrinks toward is its family's median multiple, blended
  // with the global median by family pool size. Staking principal and bridge escrow price
  // nothing like businesses, so their thin categories lean on their own family's evidence.
  const familyPool = (family: string): { n: number; median: number; p20: number; p80: number } | null => {
    const ms = pricing.filter((p) => categoryFamily(p.category ?? 'Uncategorised') === family)
      .map((p) => winsorFor(p.mcap_usd! / p.tvl_usd, family)).sort((a, b) => a - b);
    return ms.length > 0 ? { n: ms.length, median: percentile(ms, 0.5), p20: percentile(ms, 0.2), p80: percentile(ms, 0.8) } : null;
  };
  const pools = { staking: familyPool('staking'), bridge: familyPool('bridge') };
  const priorFor = (category: string): number => {
    const pool = pools[categoryFamily(category) as 'staking' | 'bridge'];
    if (!pool) return globalMedian;
    const w = pool.n / (pool.n + model.family_blend_k);
    return Math.exp(w * Math.log(pool.median) + (1 - w) * Math.log(globalMedian));
  };
  // Log-dispersion of the winsorized multiples: the range is the point multiple scaled by
  // exp(±band_z * sigma), with each category's sigma shrunk toward the global dispersion.
  // Dispersion-scaled bands hold their coverage where fixed quantile bands drift (nested
  // folds picked this form; its widths narrow where peers agree).
  const logSpread = (ms: number[]): number => {
    const lg = ms.map((m) => Math.log(m)).sort((a, b) => a - b);
    return (percentile(lg, 0.8) - percentile(lg, 0.2)) / (2 * 0.8416);
  };
  const globalSigma = logSpread(globalMults);
  // The scale exponent's reference: the median pricing peer's TVL, so the factor is 1.0 for a
  // median-sized protocol and tilts only by relative size.
  const scaleRefTvl = percentile(pricing.map((p) => p.tvl_usd).sort((a, b) => a - b), 0.5);
  // TVL terciles of the pricing peers: the growth tilt's weight is tercile-conditional
  // (nested-selected: mid-size protocols carry the momentum signal; small ones none).
  const pricingTvls = pricing.map((p) => p.tvl_usd).sort((a, b) => a - b);
  const tvlTerciles = { t1: percentile(pricingTvls, 1 / 3), t2: percentile(pricingTvls, 2 / 3) };
  const byCategory = new Map<string, SnapshotProtocol[]>();
  for (const p of snapshot.protocols) {
    const key = p.category ?? 'Uncategorised';
    const list = byCategory.get(key);
    if (list) list.push(p);
    else byCategory.set(key, [p]);
  }
  // Multiples blend in log space: a ratio's midpoint is geometric, so a category at 0.1x and the
  // global 0.25x meet near 0.16x, not 0.18x, and thin categories stay closer to the prior.
  // Shrinkage strength is family-conditional (nested-selected): staking categories lean
  // almost entirely on their family prior (k=512 — nine peers of near-zero multiples carry
  // no category-level signal beyond the family), bridges trust their own peers sooner (k=8).
  const shrinkKFor = (family: string): number =>
    family === 'staking' ? model.shrink_k_staking : family === 'bridge' ? model.shrink_k_bridge : model.peer_shrink_k;
  const shrink = (value: number | null, prior: number, n: number, family: string): number => {
    if (value === null || n === 0) return round4(clamp(prior, model.peer_mult_min, model.peer_mult_max));
    const w = n / (n + shrinkKFor(family));
    return round4(clamp(Math.exp(w * Math.log(value) + (1 - w) * Math.log(prior)), model.peer_mult_min, model.peer_mult_max));
  };
  const peers: PeerStats[] = [];
  for (const [category, list] of byCategory) {
    const launched = list.filter((p) => !isPreToken(p)).length;
    const mults = list.filter(isPricingPeer).map((p) => winsorFor(p.mcap_usd! / p.tvl_usd, categoryFamily(category))).sort((a, b) => a - b);
    const n = mults.length;
    const median = n > 0 ? percentile(mults, 0.5) : null;
    const trimmed = trimmedMean(mults);
    const p20 = n > 0 ? percentile(mults, 0.2) : null;
    const p25 = n > 0 ? percentile(mults, 0.25) : null;
    const p75 = n > 0 ? percentile(mults, 0.75) : null;
    const p80 = n > 0 ? percentile(mults, 0.8) : null;
    const ages = list.filter(isEligible).map((p) => ageDays(snapshot.as_of, p.listed_at)).filter((a): a is number => a !== null);
    const prior = priorFor(category);
    const mult = shrink(trimmed, prior, n, categoryFamily(category));
    const sigma = (n * (n >= 2 ? logSpread(mults) : globalSigma) + model.band_sigma_k * globalSigma) / (n + model.band_sigma_k);
    const rawMax = n > 0 ? Math.max(...list.filter(isPricingPeer).map((p) => p.mcap_usd! / p.tvl_usd)) : null;
    peers.push({
      category,
      total: list.length,
      launched,
      launch_rate: round4(list.length > 0 ? launched / list.length : 0),
      peers: n,
      median: median === null ? null : round4(median),
      trimmed: trimmed === null ? null : round4(trimmed),
      p20: p20 === null ? null : round4(p20),
      p25: p25 === null ? null : round4(p25),
      p75: p75 === null ? null : round4(p75),
      p80: p80 === null ? null : round4(p80),
      mult,
      mult_low: round4(clamp(mult * Math.exp(-model.band_z * sigma), model.peer_mult_min, model.peer_mult_max)),
      mult_high: round4(clamp(mult * Math.exp(model.band_z * sigma), model.peer_mult_min, model.peer_mult_max)),
      family: categoryFamily(category),
      prior: round4(prior),
      sigma: round4(sigma),
      raw_max: rawMax === null ? null : round4(rawMax),
      median_age_days: medianOf(ages),
    });
  }
  peers.sort((a, b) => (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  return { peers, globalMult: round4(globalMedian), scaleRefTvl, tvlTerciles };
}

/** The peer stats a protocol prices against: its category's, or a neutral global fallback. */
function statsFor(p: SnapshotProtocol, peers: PeerStats[], globalMult: number): PeerStats {
  const key = p.category ?? 'Uncategorised';
  const found = peers.find((s) => s.category === key);
  if (found) return found;
  return {
    category: key, total: 0, launched: 0, launch_rate: 0, peers: 0,
    median: null, trimmed: null, p20: null, p25: null, p75: null, p80: null,
    mult: globalMult, mult_low: globalMult, mult_high: globalMult,
    family: categoryFamily(key), prior: globalMult, sigma: 0, raw_max: null, median_age_days: null,
  };
}

/** The age sweet-spot curve: protocols old enough to be real, young enough to still owe a launch. */
function ageHump(age: number, model: ModelConstants): number {
  const d = Math.log(Math.max(age, 7)) - Math.log(model.age_peak_days);
  return Math.exp(-(d * d) / (2 * model.age_spread * model.age_spread));
}

/** One protocol's implied value, range, likelihood and expected pool under the model. */
export function scoreProtocol(p: SnapshotProtocol, snapshot: Snapshot, peers: PeerStats[], globalMult: number, model: ModelConstants = MODEL, scaleRefTvl: number = 1, calib: number = 1, tvlTerciles: { t1: number; t2: number } = { t1: 0, t2: 0 }): Score {
  const stats = statsFor(p, peers, globalMult);
  const age = ageDays(snapshot.as_of, p.listed_at);
  const ageUsed = age ?? stats.median_age_days ?? 365;
  const growth = p.change_7d !== null && Number.isFinite(p.change_7d) ? p.change_7d : 0;
  // The growth tilt's weight is TVL-tercile-conditional (nested-selected): mid-size
  // protocols carry the momentum signal, small ones none, large ones half strength.
  const momW = p.tvl_usd <= tvlTerciles.t1 ? model.momentum_w_small : p.tvl_usd <= tvlTerciles.t2 ? model.momentum_w_mid : model.momentum_w_large;
  const momentumMult = round4(1 + momW * Math.tanh(growth / model.momentum_scale));
  // The survival tilt is normalized to 1.0 at the age peak, so it tilts the price by how long
  // a protocol has run tokenless without moving the model's overall calibration.
  const survival = (age: number): number => model.longevity_base + model.longevity_gain * (1 - Math.exp(-age / model.longevity_tau_days));
  const longevityMult = round4(survival(ageUsed) / survival(model.age_peak_days));
  const breadthMult = round4(1 + model.breadth_per_chain * Math.min(Math.max(p.chains.length, 1) - 1, model.breadth_max_chains));
  // A version slice is priced as its whole business: its recorded cap is the family token's,
  // so the multiple and the scale both read the family's total TVL. Board rows are never
  // versioned (ineligible); the audit's versioned targets are.
  const effTvl = VERSIONED.test(p.name) ? (familyTvl(p, snapshot) ?? p.tvl_usd) : p.tvl_usd;
  // The scale factor prices relative size: the peers' multiples fall as TVL rises, so value
  // grows sublinearly in TVL. It scales the point and both range ends alike.
  // The scale exponent is family-conditional (nested-selected): bridge escrow deflates
  // hardest with size, staking principal softest, businesses in between.
  const fam = categoryFamily(p.category ?? 'Uncategorised');
  const beta = fam === 'staking' ? model.scale_beta_staking : fam === 'bridge' ? model.scale_beta_bridge : model.scale_beta;
  const scaleMult = round4(clamp(Math.pow(effTvl / Math.max(scaleRefTvl, 1), beta), model.scale_min, model.scale_max));
  const scaled = (m: number): number => round4(clamp(m * scaleMult, model.peer_mult_min, model.peer_mult_max));
  // Price is TVL x peer multiple x scale, tilted by bounded growth and survival factors and
  // centred by the snapshot's own leave-one-out calibration (see header); breadth is reported
  // for the sandbox and urgency only, never priced.
  const tilt = momentumMult * longevityMult;
  const implied = Math.max(1, Math.round(effTvl * scaled(stats.mult) * tilt * calib));
  const impliedLow = Math.max(1, Math.round(effTvl * scaled(stats.mult_low) * tilt * calib));
  const impliedHigh = Math.max(implied, Math.round(effTvl * scaled(stats.mult_high) * tilt * calib));
  const scaleNorm = clamp((Math.log10(Math.max(p.tvl_usd, 1)) - model.scale_log_min) / model.scale_log_span, 0, 1);
  const z = model.like_intercept
    + model.like_launch * stats.launch_rate
    + model.like_age * ageHump(ageUsed, model)
    + model.like_scale * scaleNorm
    + model.like_momentum * Math.tanh(growth / 20);
  const likelihood = round1(100 / (1 + Math.exp(-z)));
  const alloc = round4(model.alloc_base + model.alloc_launch * stats.launch_rate);
  const pool = implied * alloc;
  return {
    implied,
    implied_low: impliedLow,
    implied_high: impliedHigh,
    peer_mult: stats.mult,
    scale_mult: scaleMult,
    momentum_mult: momentumMult,
    longevity_mult: longevityMult,
    breadth_mult: breadthMult,
    growth_pct: round4(growth),
    age_days: age,
    age_used_days: Math.round(ageUsed),
    likelihood,
    alloc_pct: alloc,
    pool_usd: round2(pool),
    expected_pool_usd: round2(pool * (likelihood / 100)),
  };
}

/** The expected value of the recommended farm position: expected pool share less the gas it burns. */
export function expectedValue(p: SnapshotProtocol, score: Score, capital: number, gasTotal: number, model: ModelConstants = MODEL): { evNet: number; evRoiPct: number } {
  const farmerCapital = Math.max(p.tvl_usd * model.farmer_capital_share, capital);
  const gross = score.expected_pool_usd * (capital / farmerCapital);
  const evNet = round2(gross - gasTotal);
  return { evNet, evRoiPct: capital > 0 ? round1((evNet / capital) * 100) : 0 };
}

/** The ranked board: the watchlist union every eligible pre-token protocol, strongest first. */
export function buildBoard(snapshot: Snapshot, peers: PeerStats[], globalMult: number, model: ModelConstants = MODEL, scaleRefTvl: number = 1, calib: number = 1, tvlTerciles: { t1: number; t2: number } = { t1: 0, t2: 0 }): { board: BoardRow[]; rows: RadarRow[] } {
  const watchlist = new Set(snapshot.watchlist);
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  for (const p of snapshot.protocols) if (isEligible(p)) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const score = scoreProtocol(p, snapshot, peers, globalMult, model, scaleRefTvl, calib, tvlTerciles);
    const plan = farmPlan(p, score.age_days);
    const ev = expectedValue(p, score, plan.capital, plan.gasTotal, model);
    return { p, score, plan, ev };
  });
  scored.sort((a, b) => b.score.implied - a.score.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  const board: BoardRow[] = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    age_days: s.score.age_days,
    watchlist: watchlist.has(s.p.slug),
    implied_value_usd: s.score.implied,
    implied_low_usd: s.score.implied_low,
    implied_high_usd: s.score.implied_high,
    likelihood_pct: s.score.likelihood,
    peer_multiple: s.score.peer_mult,
    scale_multiplier: s.score.scale_mult,
    momentum_multiplier: s.score.momentum_mult,
    longevity_multiplier: s.score.longevity_mult,
    breadth_multiplier: s.score.breadth_mult,
    alloc_pct: s.score.alloc_pct,
    expected_pool_usd: s.score.expected_pool_usd,
    farm_capital_usd: s.plan.capital,
    gas_total_usd: s.plan.gasTotal,
    ev_net_usd: s.ev.evNet,
    farm_steps: s.plan.steps,
  }));
  const rows: RadarRow[] = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    age_days: s.score.age_days,
    watchlist: watchlist.has(s.p.slug),
    implied_value_usd: s.score.implied,
    implied_low_usd: s.score.implied_low,
    implied_high_usd: s.score.implied_high,
    likelihood_pct: s.score.likelihood,
    peer_multiple: s.score.peer_mult,
    scale_multiplier: s.score.scale_mult,
    momentum_multiplier: s.score.momentum_mult,
    longevity_multiplier: s.score.longevity_mult,
    breadth_multiplier: s.score.breadth_mult,
    alloc_pct: s.score.alloc_pct,
    expected_pool_usd: s.score.expected_pool_usd,
    farm_capital_usd: s.plan.capital,
    gas_total_usd: s.plan.gasTotal,
    ev_net_usd: s.ev.evNet,
    ev_roi_pct: s.ev.evRoiPct,
    hold_days: s.plan.holdDays,
    farm_chain: s.plan.chain,
    risks: s.plan.risks,
    farm_steps: s.plan.steps,
    plan_steps: s.plan.stepDetails,
  }));
  return { board, rows };
}

/** The launched peers the Live view shows: every token-bearing protocol by market cap, exchanges aside. */
export function liveRows(snapshot: Snapshot): PeerRow[] {
  return snapshot.protocols
    .filter(isPeer)
    .sort((a, b) => b.mcap_usd! - a.mcap_usd! || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      symbol: p.symbol,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      multiple: round4(p.mcap_usd! / p.tvl_usd),
      change_7d: p.change_7d,
      age_days: ageDays(snapshot.as_of, p.listed_at),
      family_tvl_usd: VERSIONED.test(p.name) ? familyTvl(p, snapshot) : null,
    }));
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const { peers, globalMult, scaleRefTvl, tvlTerciles } = peerStats(snapshot, model);
  // Self-calibration: reprice every pricing peer leave-one-out (its own stats rebuilt without
  // it, family priors and scale included, calibration itself excluded) and centre on the
  // median ratio. The factor is a pure function of the snapshot, so two runs calibrate
  // identically.
  const pricing = snapshot.protocols.filter(isPricingPeer);
  const ratios = pricing.map((p) => {
    const sub: Snapshot = { ...snapshot, protocols: snapshot.protocols.filter((q) => q.slug !== p.slug) };
    const st = peerStats(sub, model);
    const s = scoreProtocol(p, sub, st.peers, st.globalMult, model, st.scaleRefTvl, 1, st.tvlTerciles);
    return s.implied / p.mcap_usd!;
  }).sort((a, b) => a - b);
  const calib = ratios.length > 0 ? round4(clamp(1 / percentile(ratios, 0.5), model.calib_min, model.calib_max)) : 1;
  const { board, rows } = buildBoard(snapshot, peers, globalMult, model, scaleRefTvl, calib, tvlTerciles);
  const live = liveRows(snapshot);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    scanned: snapshot.protocols.length,
    eligible: rows.length,
    watchlist_size: snapshot.watchlist.length,
    launched_size: live.length,
    global_mult: globalMult,
    scale_ref_tvl: scaleRefTvl,
    tvl_terciles: tvlTerciles,
    calib,
    peers,
    rows,
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, values, farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, outside 100 to 4000`;
  const slugs = new Set<string>();
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  for (const r of board) {
    if (slugs.has(r.slug)) return `slug ${r.slug} appears twice`;
    slugs.add(r.slug);
    if (!known.has(r.slug)) return `slug ${r.slug} is not one of the snapshot's protocols`;
  }
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (r.name.trim().length === 0) return `${r.slug} has an empty name`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) return `${r.slug} has implied value ${r.implied_value_usd}`;
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
