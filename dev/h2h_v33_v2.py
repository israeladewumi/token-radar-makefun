#!/usr/bin/env python3
"""Step 1 head-to-head: v3.3 (shipped config) vs v2 (mirror), one harness.

Reproduces the V3-VALIDATION 3.3 table's v2/v3.3 columns independently.
Shipped 3.3 = V32 + version_family, family_prior blend k=4, scale_min 0.35,
scale_beta -0.55, guard off, shrink k=32, sigma band z=0.84 k=8, calib_max 1.5.
"""
import sys
sys.path.insert(0, 'dev')
from mirror import *

snap = load_snapshot()

V33 = dict(V32, version_family=True, family_prior='blend', family_blend_k=4,
           scale_min=0.35, scale_beta=-0.55, guard_pull_max=None,
           peer_shrink_k=32, band_sigma=(0.84, 0.84), band_sigma_k=8,
           calib_max=1.5)

# Parity: shipped 3.3 board reproduction (out33/board.json if present)
import os, json
for bp in ('out33/board.json', 'out/board.json'):
    if os.path.exists(bp):
        m = Model(snap['protocols'], snap['as_of'], V33)
        board = json.load(open(bp))
        rows = board['rows'] if isinstance(board, dict) else board
        idx = {p['slug']: p for p in snap['protocols']}
        mism = sum(1 for r in rows
                   if (lambda s: s['implied'] != r['implied_value_usd']
                       or s['low'] != r['implied_low_usd']
                       or s['high'] != r['implied_high_usd'])(m.score(idx[r['slug']])))
        print(f'{bp} parity vs V33 mirror: {len(rows)-mism}/{len(rows)} exact, calib {m.calib:.4f}')
        break

res = {}
for name, cfg in [('v2-mirror', V2), ('v3.2-standing', V32), ('v3.3-shipped', V33)]:
    res[name] = evaluate_all(snap, cfg, label=name)

print()
print('Per-family coverage / median / within2:')
for name in res:
    r = res[name]
    for fam in ('A', 'B', 'C', 'D'):
        f = r[fam]
        print(f"  {name} {fam}: meanlog {f['meanlog']:.3f} med {f['median']:.3f}x "
              f"cov {f['coverage']*100:.1f}% w2 {f['within2']*100:.1f}%")
    d2 = r['folds']['D'][2]
    print(f"  {name} D2: med {d2['median']:.3f}x cov {d2['coverage']*100:.1f}% meanlog {d2['meanlog']:.3f}")

# Paired per-peer LOO comparison v3.3 vs v2
p33 = {s: e for s, e in zip([p['slug'] for p in res['v3.3-shipped']['pricing']],
                            [abs(__import__('math').log(i / a)) for i, l, h, a in res['v3.3-shipped']['loo_pairs']])}
p2 = {s: e for s, e in zip([p['slug'] for p in res['v2-mirror']['pricing']],
                           [abs(__import__('math').log(i / a)) for i, l, h, a in res['v2-mirror']['loo_pairs']])}
wins = sum(1 for s in p33 if p33[s] < p2[s])
print(f"\nLOO paired: v3.3 beats v2 on {wins}/{len(p33)} peers")
