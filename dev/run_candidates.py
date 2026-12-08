#!/usr/bin/env python3
"""One-change-at-a-time candidate evaluation for radar-3.5.

Each candidate changes exactly one mechanism from the shipped 3.3/3.4 model.
Winners (beat baseline on dev aggregate AND fresh aggregate) are then combined
and re-evaluated; the combination must pass the same two-leg gate.
"""
import json
import sys

sys.path.insert(0, '/home/hatch/workspace/makefun/token-radar-v35-work/dev')
from folds import BASE, Data, evaluate, SNAP_PATH  # noqa: E402

CANDIDATES = {
    'baseline': {},
    'scale_fam': dict(scale_beta_fam={'staking': -0.35, 'bridge': -1.0}),
    'shrink_fam': dict(shrink_k_fam={'staking': 512, 'bridge': 8}),
    'winsor_fam': dict(winsor_fam={'staking': (0.03, 5), 'bridge': (0.005, 2)}),
    'mom_tvl': dict(momentum_w_tvl=[0.0, 0.36, 0.18]),
    'mom_tvl_gentle': dict(momentum_w_tvl=[0.09, 0.27, 0.18]),
    'kernel_stk': dict(size_kernel_fam={'staking': 2.5}),
    'bands_fam': dict(band_sigma_fam={'staking': (1.15, 0.6), 'bridge': (0.6, 1.15)}),
    'fam_calib15': dict(family_calib=dict(shrink_k=15, clamp_lo=0.5, clamp_hi=2.0)),
    'scale_hi': dict(scale_beta_hi=-0.75),
    'huber': dict(point_huber=1.345),
    'P_full': dict(
        winsor_fam={'staking': (0.03, 5), 'bridge': (0.005, 2)},
        momentum_w_tvl=[0.0, 0.36, 0.18],
        scale_beta_fam={'staking': -0.35, 'bridge': -1.0},
        shrink_k_fam={'staking': 512, 'bridge': 8},
        size_kernel_fam={'staking': 2.5},
    ),
    'P_noshrink': dict(
        winsor_fam={'staking': (0.03, 5), 'bridge': (0.005, 2)},
        momentum_w_tvl=[0.0, 0.36, 0.18],
        scale_beta_fam={'staking': -0.35, 'bridge': -1.0},
        size_kernel_fam={'staking': 2.5},
    ),
    'P_bands': dict(
        winsor_fam={'staking': (0.03, 5), 'bridge': (0.005, 2)},
        momentum_w_tvl=[0.0, 0.36, 0.18],
        scale_beta_fam={'staking': -0.35, 'bridge': -1.0},
        shrink_k_fam={'staking': 512, 'bridge': 8},
        size_kernel_fam={'staking': 2.5},
        band_sigma_fam={'staking': (1.15, 0.6), 'bridge': (0.6, 1.15)},
    ),
}


def slim(res):
    keys = ['loo', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']
    out = {k: res[k] for k in keys}
    out['D2'] = res['D_folds'][2]
    out['dev_agg'] = res['dev_agg']
    out['fresh_agg'] = res['fresh_agg']
    return out


def main():
    snap = json.load(open(SNAP_PATH))
    data = Data(snap)
    only = sys.argv[1:] or list(CANDIDATES)
    results = {}
    try:
        results = json.load(open('/home/hatch/workspace/makefun/token-radar-v35-work/dev/candidates.json'))
    except Exception:
        results = {}
    for name in only:
        cfg = dict(BASE)
        cfg.update(CANDIDATES[name])
        res = evaluate(data, cfg, label=name)
        results[name] = slim(res)
        json.dump(results, open('/home/hatch/workspace/makefun/token-radar-v35-work/dev/candidates.json', 'w'), indent=1)
        print(f'--- {name} saved ---', flush=True)
    base = results.get('baseline')
    if base:
        print('\nGate vs baseline (dev_agg, fresh_agg; lower is better):')
        for name, r in results.items():
            if name == 'baseline':
                continue
            dev_ok = r['dev_agg'] < base['dev_agg']
            fresh_ok = r['fresh_agg'] < base['fresh_agg']
            loo_ok = r['loo']['meanlog'] < base['loo']['meanlog']
            print(f"{name}: dev {r['dev_agg']:.3f} vs {base['dev_agg']:.3f} ({'PASS' if dev_ok else 'fail'}), "
                  f"fresh {r['fresh_agg']:.3f} vs {base['fresh_agg']:.3f} ({'PASS' if fresh_ok else 'fail'}), "
                  f"LOO {r['loo']['meanlog']:.3f} vs {base['loo']['meanlog']:.3f} ({'PASS' if loo_ok else 'fail'})")


if __name__ == '__main__':
    main()
