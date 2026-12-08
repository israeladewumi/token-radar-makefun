#!/usr/bin/env python3
"""Fold harness for radar-3.5: v3.3/v3.4 model parity + one-change-at-a-time tests.

Dev folds (used in prior tuning, reported for continuity):
  A slug-hash md5 5-fold, B listing-date quartiles, C leave-one-category-out,
  D TVL terciles (D2 = high TVL), plus LOO.
Fresh holdouts (never used to pick any shipped constant; the swap gate's
second leg):
  E sha256 slug-hash 5-fold, F sha1 slug-hash 5-fold,
  G primary-chain groups (>=5 pricing peers), H tokenless-age terciles,
  I TVL quartiles, J five seeded 80/20 splits (hash of slug+seed).
Metric: mean |log(pred/actual)| over held-out peers (natural log), with
median ratio, typical miss, range coverage and within-2x beside it.

Speed: a model is built from an exclusion set over precomputed peer lists,
and leave-one-out submodels are cached by exclusion pair, so a full
evaluation (LOO + 10 fold families, calibration nested throughout) runs in
seconds. The arithmetic mirrors lib/model.ts exactly (round4 at the same
points, calibration clamped the same way).
"""
import json
import math
import re
import hashlib
import statistics
from datetime import date

SNAP_PATH = '/home/hatch/workspace/makefun/kit-token-radar/token-radar-01-kit/input/snapshot.json'

VERSIONED = re.compile(r'\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$')
STAKING_CATS = {'Staking Pool', 'Liquid Staking', 'Liquid Restaking', 'Restaking', 'Restaked BTC'}
BRIDGE_CATS = {'Bridge', 'Canonical Bridge', 'Cross Chain Bridge'}


def js_round(x):
    return math.floor(x + 0.5)


def round4(n):
    return js_round(n * 1e4) / 1e4


def clamp(n, lo, hi):
    return min(hi, max(lo, n))


def age_days(as_of, listed_at):
    if listed_at is None:
        return None
    try:
        return max(0, (date.fromisoformat(as_of) - date.fromisoformat(listed_at)).days)
    except ValueError:
        return None


def is_pre_token(p):
    return p['mcap_usd'] is None and p['gecko_id'] is None and p['symbol'] is None


def is_peer(p):
    return p['mcap_usd'] is not None and p['mcap_usd'] > 0 and p['tvl_usd'] > 0 and p['category'] != 'CEX'


def is_pricing_peer(p):
    return is_peer(p) and not VERSIONED.search(p['name'])


def is_eligible(p):
    if not is_pre_token(p):
        return False
    if p['category'] in {'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX'}:
        return False
    if VERSIONED.search(p['name']):
        return False
    if re.search(r'\b(wrapped|staked|staking)\b', p['name'], re.I):
        return False
    if re.match(r'^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b', p['name']):
        return False
    return True


def percentile(sorted_vals, q):
    if len(sorted_vals) == 1:
        return sorted_vals[0]
    at = (len(sorted_vals) - 1) * q
    lo = math.floor(at)
    hi = min(len(sorted_vals) - 1, lo + 1)
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (at - lo)


def median_of(values):
    return percentile(sorted(values), 0.5) if values else None


def trimmed_mean(sorted_vals):
    if not sorted_vals:
        return None
    t = sorted_vals[1:-1] if len(sorted_vals) >= 5 else sorted_vals
    return math.exp(sum(math.log(m) for m in t) / len(t))


def category_family(cat):
    if cat in STAKING_CATS:
        return 'staking'
    if cat in BRIDGE_CATS:
        return 'bridge'
    return 'business'


def stem_of(name):
    return VERSIONED.sub('', name).strip().lower()


# Shipped radar-3.3/3.4 constants. Candidate hooks default to shipped behaviour.
BASE = dict(
    peer_shrink_k=32,
    peer_mult_min=0.02,
    peer_mult_max=2.5,
    family_blend_k=4,
    band_z=0.84,
    band_sigma_k=8,
    scale_beta=-0.55,
    scale_min=0.35,
    scale_max=2.5,
    calib_min=0.8,
    calib_max=1.5,
    momentum_weight=0.18,
    momentum_scale=25,
    longevity_base=0.78,
    longevity_gain=0.21,
    longevity_tau_days=540,
    age_peak_days=420,
    winsor_lo=0.005,
    winsor_hi=5.0,
    winsor_fam=None,
    scale_beta_fam=None,
    shrink_k_fam=None,
    momentum_w_tvl=None,
    size_kernel_fam=None,
    band_sigma_fam=None,
    family_calib=None,
    point_huber=None,
    scale_beta_hi=None,
    peer_winsor_hi=None,
)


class Data:
    """Precomputed snapshot structures the fast model builds from."""

    def __init__(self, snap):
        self.snap = snap
        self.as_of = snap['as_of']
        self.protocols = snap['protocols']
        self.pricing = [p for p in self.protocols if is_pricing_peer(p)]
        self.peers = [p for p in self.protocols if is_peer(p)]
        self.peers_by_cat = {}
        for p in self.pricing:
            self.peers_by_cat.setdefault(p['category'] or 'Uncategorised', []).append(p)
        self.cats = sorted({p['category'] or 'Uncategorised' for p in self.protocols})
        self.median_age = {}
        for cat in self.cats:
            ages = [a for a in (age_days(self.as_of, p['listed_at']) for p in self.protocols
                                if (p['category'] or 'Uncategorised') == cat and is_eligible(p))
                    if a is not None]
            self.median_age[cat] = median_of(ages)
        self.stem_members = {}
        for p in self.protocols:
            self.stem_members.setdefault(stem_of(p['name']), []).append(p)
        self._pair_cache = {}

    def pair_model(self, excluded, cfg):
        key = (frozenset(excluded), id(cfg))
        m = self._pair_cache.get(key)
        if m is None:
            m = Model(self, set(excluded), cfg, calibrate=False)
            self._pair_cache[key] = m
        return m


class Model:
    """Peer statistics + scoring over the snapshot minus an exclusion set."""

    def __init__(self, data, excluded, cfg, calibrate=True):
        self.data = data
        self.excluded = excluded
        self.cfg = cfg
        self.as_of = data.as_of
        self.pricing = [p for p in data.pricing if p['slug'] not in excluded]
        self.family_calibs = {}
        gmults = sorted(self._winsor(p['mcap_usd'] / p['tvl_usd'],
                                      category_family(p['category'] or 'Uncategorised'))
                        for p in self.pricing)
        self.global_median = percentile(gmults, 0.5)
        self.global_mult = round4(self.global_median)
        lg = sorted(math.log(m) for m in gmults)
        self.global_sigma = (percentile(lg, 0.8) - percentile(lg, 0.2)) / (2 * 0.8416) if lg else 1.0
        tvls = sorted(p['tvl_usd'] for p in self.pricing)
        self.scale_ref = percentile(tvls, 0.5)
        self.tvl_t1 = percentile(tvls, 1 / 3)
        self.tvl_t2 = percentile(tvls, 2 / 3)
        self.family_pools = {}
        for fam in ('staking', 'bridge'):
            ms = sorted(self._winsor(p['mcap_usd'] / p['tvl_usd'], fam) for p in self.pricing
                        if category_family(p['category'] or 'Uncategorised') == fam)
            if ms:
                self.family_pools[fam] = dict(n=len(ms), median=percentile(ms, 0.5))
        self.stats = {cat: self._cat_stats(cat) for cat in data.cats}
        self.calib = self._calibrate() if calibrate else 1.0

    def _winsor(self, m, fam):
        wf = self.cfg.get('winsor_fam')
        if wf and fam in wf:
            lo, hi = wf[fam]
            return clamp(m, lo, hi)
        hi = self.cfg.get('peer_winsor_hi') or self.cfg['winsor_hi']
        return clamp(m, self.cfg['winsor_lo'], hi)

    def _shrink_k(self, fam):
        sk = self.cfg.get('shrink_k_fam')
        return sk[fam] if sk and fam in sk else self.cfg['peer_shrink_k']

    def _prior(self, cat):
        fam = category_family(cat)
        pool = self.family_pools.get(fam)
        if pool is None or fam == 'business':
            return self.global_median
        w = pool['n'] / (pool['n'] + self.cfg['family_blend_k'])
        return math.exp(w * math.log(pool['median']) + (1 - w) * math.log(self.global_median))

    def _shrink(self, value, prior, n, fam):
        if value is None or n == 0:
            return round4(clamp(prior, self.cfg['peer_mult_min'], self.cfg['peer_mult_max']))
        w = n / (n + self._shrink_k(fam))
        return round4(clamp(math.exp(w * math.log(value) + (1 - w) * math.log(prior)),
                            self.cfg['peer_mult_min'], self.cfg['peer_mult_max']))

    def _point(self, mults):
        if not mults:
            return None
        hub = self.cfg.get('point_huber')
        if hub is not None:
            xs = [math.log(m) for m in mults]
            mu = percentile(sorted(xs), 0.5)
            mad = percentile(sorted(abs(x - mu) for x in xs), 0.5)
            s = 1.4826 * mad
            if s <= 0:
                s = math.sqrt(sum((x - mu) ** 2 for x in xs) / len(xs)) or 1.0
            c = hub * s
            for _ in range(50):
                ws = [1.0 if abs(x - mu) <= c else c / abs(x - mu) for x in xs]
                new = sum(w * x for w, x in zip(ws, xs)) / sum(ws)
                if abs(new - mu) < 1e-12:
                    mu = new
                    break
                mu = new
            return math.exp(mu)
        return trimmed_mean(mults)

    def _cat_stats(self, cat):
        fam = category_family(cat)
        peers = [p for p in self.data.peers_by_cat.get(cat, []) if p['slug'] not in self.excluded]
        mults = sorted(self._winsor(p['mcap_usd'] / p['tvl_usd'], fam) for p in peers)
        n = len(mults)
        prior = self._prior(cat)
        mult = self._shrink(self._point(mults), prior, n, fam)
        bsf = self.cfg.get('band_sigma_fam')
        if bsf and fam in bsf:
            z_lo, z_hi = bsf[fam]
        else:
            z_lo = z_hi = self.cfg['band_z']
        if n >= 2:
            lg = sorted(math.log(m) for m in mults)
            sig_cat = (percentile(lg, 0.8) - percentile(lg, 0.2)) / (2 * 0.8416)
        else:
            sig_cat = self.global_sigma
        k = self.cfg['band_sigma_k']
        sigma = (n * sig_cat + k * self.global_sigma) / (n + k)
        return dict(
            category=cat, peers=n, mult=mult, prior=prior, sigma=sigma,
            mult_low=round4(clamp(mult * math.exp(-z_lo * sigma), self.cfg['peer_mult_min'], self.cfg['peer_mult_max'])),
            mult_high=round4(clamp(mult * math.exp(z_hi * sigma), self.cfg['peer_mult_min'], self.cfg['peer_mult_max'])),
            median_age_days=self.data.median_age.get(cat), peer_rows=peers,
        )

    def _stats_for(self, p):
        key = p['category'] or 'Uncategorised'
        s = self.stats.get(key)
        if s is not None:
            return s
        return dict(category=key, peers=0, mult=self.global_mult, prior=self.global_median,
                    sigma=self.global_sigma, mult_low=self.global_mult,
                    mult_high=self.global_mult, median_age_days=None, peer_rows=[])

    def _scale(self, tvl, fam):
        beta = self.cfg['scale_beta']
        sbf = self.cfg.get('scale_beta_fam')
        if sbf and fam in sbf:
            beta = sbf[fam]
        if self.cfg.get('scale_beta_hi') is not None and tvl > self.scale_ref:
            beta = self.cfg['scale_beta_hi']
        return round4(clamp((tvl / max(self.scale_ref, 1)) ** beta,
                            self.cfg['scale_min'], self.cfg['scale_max']))

    def _kernel_mult(self, p, stats, h):
        fam = category_family(p['category'] or 'Uncategorised')
        lt = math.log(max(p['tvl_usd'], 1))
        src = [q for q in self.pricing if category_family(q['category'] or 'Uncategorised') == fam]
        rows = [(self._winsor(q['mcap_usd'] / q['tvl_usd'], fam),
                 math.exp(-((math.log(q['tvl_usd']) - lt) ** 2) / (2 * h * h))) for q in src]
        rows.sort(key=lambda r: r[0])
        if len(rows) >= 5:
            rows = rows[1:-1]
        wsum = sum(w for _, w in rows)
        if wsum <= 0:
            return None
        wmean = math.exp(sum(w * math.log(m) for m, w in rows) / wsum)
        neff = wsum * wsum / sum(w * w for _, w in rows)
        return self._shrink(wmean, stats['prior'], neff, fam)

    def _family_tvl(self, p):
        members = [q for q in self.data.stem_members.get(stem_of(p['name']), [])
                   if q['slug'] not in self.excluded]
        return sum(q['tvl_usd'] for q in members) if len(members) >= 2 else None

    def score(self, p, calib=None):
        cfg = self.cfg
        stats = self._stats_for(p)
        age = age_days(self.as_of, p['listed_at'])
        age_used = age if age is not None else (stats['median_age_days'] if stats['median_age_days'] is not None else 365)
        growth = p['change_7d'] if (p['change_7d'] is not None and math.isfinite(p['change_7d'])) else 0
        mw = cfg['momentum_weight']
        mwt = cfg.get('momentum_w_tvl')
        if mwt is not None:
            terc = 0 if p['tvl_usd'] <= self.tvl_t1 else (1 if p['tvl_usd'] <= self.tvl_t2 else 2)
            mw = mwt[terc]
        momentum = round4(1 + mw * math.tanh(growth / cfg['momentum_scale']))
        survival = lambda a: cfg['longevity_base'] + cfg['longevity_gain'] * (1 - math.exp(-a / cfg['longevity_tau_days']))
        longevity = round4(survival(age_used) / survival(cfg['age_peak_days']))
        fam = category_family(p['category'] or 'Uncategorised')
        eff_tvl = p['tvl_usd']
        if VERSIONED.search(p['name']):
            ft = self._family_tvl(p)
            if ft is not None:
                eff_tvl = ft
        scale = self._scale(eff_tvl, fam)
        scaled = lambda m: round4(clamp(m * scale, cfg['peer_mult_min'], cfg['peer_mult_max']))
        mult = stats['mult']
        skf = cfg.get('size_kernel_fam')
        if skf and fam in skf and stats['peers'] >= 3:
            km = self._kernel_mult(p, stats, skf[fam])
            if km is not None:
                mult = km
        if calib is None:
            c = self.family_calibs.get(fam, self.calib) if cfg.get('family_calib') else self.calib
        else:
            c = calib
        tilt = momentum * longevity
        implied = max(1, js_round(eff_tvl * scaled(mult) * tilt * c))
        lo = max(1, js_round(eff_tvl * scaled(stats['mult_low']) * tilt * c))
        hi = max(implied, js_round(eff_tvl * scaled(stats['mult_high']) * tilt * c))
        return dict(implied=implied, low=lo, high=hi)

    def _calibrate(self):
        pairs = []
        for p in self.pricing:
            sub = self.data.pair_model(self.excluded | {p['slug']}, self.cfg)
            s = sub.score(p, calib=1.0)
            pairs.append((s['implied'] / p['mcap_usd'],
                          category_family(p['category'] or 'Uncategorised')))
        ratios = sorted(r for r, _ in pairs)
        glob = round4(clamp(1 / percentile(ratios, 0.5), self.cfg['calib_min'], self.cfg['calib_max']))
        fc = self.cfg.get('family_calib')
        self.family_calibs = {}
        if fc:
            for fam in ('staking', 'bridge', 'business'):
                fr = sorted(r for r, f in pairs if f == fam)
                if len(fr) < fc.get('min_n', 3):
                    continue
                raw = 1 / percentile(fr, 0.5)
                sk = fc.get('shrink_k')
                if sk is not None:
                    w = len(fr) / (len(fr) + sk)
                    raw = math.exp(w * math.log(raw) + (1 - w) * math.log(glob))
                self.family_calibs[fam] = round4(clamp(raw, fc.get('clamp_lo', 0.5), fc.get('clamp_hi', 2.0)))
        return glob


def metrics(pairs):
    if not pairs:
        return dict(n=0)
    ratios = [pr / ac for pr, _, _, ac in pairs]
    logs = [abs(math.log(r)) for r in ratios]
    return dict(
        n=len(pairs), meanlog=sum(logs) / len(logs),
        median=percentile(sorted(ratios), 0.5),
        typical=math.exp(statistics.median(logs)),
        coverage=sum(1 for pr, lo, hi, ac in pairs if lo <= ac <= hi) / len(pairs),
        within2=sum(1 for r in ratios if 0.5 <= r <= 2) / len(pairs),
    )


def predict(data, excluded, targets, cfg):
    m = Model(data, set(excluded), cfg)
    out = []
    for p in targets:
        s = m.score(p)
        out.append((s['implied'], s['low'], s['high'], p['mcap_usd']))
    return out


def eval_family(data, cfg, folds):
    pairs = []
    fold_ms = []
    for fold in folds:
        fp = predict(data, {p['slug'] for p in fold}, fold, cfg)
        pairs.extend(fp)
        fold_ms.append(metrics(fp))
    return metrics(pairs), fold_ms


def eval_loo(data, cfg):
    pairs = []
    for p in data.peers:
        sub = Model(data, {p['slug']}, cfg)
        s = sub.score(p)
        pairs.append((s['implied'], s['low'], s['high'], p['mcap_usd']))
    return metrics(pairs)


def dev_folds(data):
    targets = data.peers
    h5 = lambda s: int(hashlib.md5(s.encode()).hexdigest(), 16) % 5
    A = [[p for p in targets if h5(p['slug']) == i] for i in range(5)]
    dated = sorted([p for p in targets if p['listed_at']], key=lambda p: (p['listed_at'], p['slug']))
    n = len(dated)
    B = [dated[(i * n) // 4: ((i + 1) * n) // 4] for i in range(4)]
    by_cat = {}
    for p in targets:
        by_cat.setdefault(p['category'] or 'Uncategorised', []).append(p)
    C = [v for k, v in by_cat.items() if len(data.peers_by_cat.get(k, [])) >= 5]
    by_tvl = sorted(targets, key=lambda p: (p['tvl_usd'], p['slug']))
    n = len(by_tvl)
    D = [by_tvl[(i * n) // 3: ((i + 1) * n) // 3] for i in range(3)]
    return dict(A=A, B=B, C=C, D=D)


def fresh_folds(data):
    targets = data.peers
    h256 = lambda s: int(hashlib.sha256(s.encode()).hexdigest(), 16) % 5
    h1 = lambda s: int(hashlib.sha1(s.encode()).hexdigest(), 16) % 5
    E = [[p for p in targets if h256(p['slug']) == i] for i in range(5)]
    F = [[p for p in targets if h1(p['slug']) == i] for i in range(5)]
    by_chain = {}
    for p in targets:
        by_chain.setdefault(p['chains'][0] if p['chains'] else 'None', []).append(p)
    G = [v for v in by_chain.values() if len(v) >= 5]
    aged = sorted([p for p in targets if age_days(data.as_of, p['listed_at']) is not None],
                  key=lambda p: (age_days(data.as_of, p['listed_at']), p['slug']))
    n = len(aged)
    H = [aged[(i * n) // 3: ((i + 1) * n) // 3] for i in range(3)]
    by_tvl = sorted(targets, key=lambda p: (p['tvl_usd'], p['slug']))
    n = len(by_tvl)
    I = [by_tvl[(i * n) // 4: ((i + 1) * n) // 4] for i in range(4)]
    J = []
    for seed in (101, 202, 303, 404, 505):
        J.append([p for p in targets
                  if int(hashlib.md5(f"{p['slug']}|{seed}".encode()).hexdigest(), 16) % 5 == 0])
    return dict(E=E, F=F, G=G, H=H, I=I, J=J)


def evaluate(data, cfg, label=''):
    loo = eval_loo(data, cfg)
    res = dict(loo=loo)
    for name, folds in dev_folds(data).items():
        m, fm = eval_family(data, cfg, folds)
        res[name] = m
        res[name + '_folds'] = fm
    for name, folds in fresh_folds(data).items():
        m, fm = eval_family(data, cfg, folds)
        res[name] = m
        res[name + '_folds'] = fm
    res['dev_agg'] = statistics.mean(res[k]['meanlog'] for k in 'ABCD')
    res['fresh_agg'] = statistics.mean(res[k]['meanlog'] for k in 'EFGHIJ')
    if label:
        d2 = res['D_folds'][2]
        print(f"{label}: LOO {loo['meanlog']:.3f} med {loo['median']:.3f}x typ x{loo['typical']:.2f} "
              f"cov {loo['coverage']*100:.1f}% w2 {loo['within2']*100:.1f}% | "
              f"A {res['A']['meanlog']:.3f} B {res['B']['meanlog']:.3f} C {res['C']['meanlog']:.3f} D {res['D']['meanlog']:.3f} "
              f"(D2 med {d2['median']:.2f}x cov {d2['coverage']*100:.1f}%) | dev {res['dev_agg']:.3f} | "
              f"E {res['E']['meanlog']:.3f} F {res['F']['meanlog']:.3f} G {res['G']['meanlog']:.3f} "
              f"H {res['H']['meanlog']:.3f} I {res['I']['meanlog']:.3f} J {res['J']['meanlog']:.3f} | fresh {res['fresh_agg']:.3f}",
              flush=True)
    return res


if __name__ == '__main__':
    snap = json.load(open(SNAP_PATH))
    data = Data(snap)
    evaluate(data, dict(BASE), label='v3.4(=3.3 model)')
