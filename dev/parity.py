#!/usr/bin/env python3
"""Parity: Python mirror (TS-equivalent config) vs the shipped TS board.

TS radar-3.5 config = P_full mechanisms, symmetric bands (per-family
asymmetric bands measured and dropped 8 Dec 2026). This script
scores every board row with the mirror and compares implied/low/high.
"""
import json
import sys

sys.path.insert(0, '/home/hatch/workspace/makefun/token-radar-v35-work/dev')
from folds import BASE, Data, Model, SNAP_PATH, evaluate  # noqa: E402

TS_CFG = dict(
    BASE,
    winsor_fam={'staking': (0.03, 5), 'bridge': (0.005, 2)},
    momentum_w_tvl=[0.0, 0.36, 0.18],
    scale_beta_fam={'staking': -0.35, 'bridge': -1.0},
    shrink_k_fam={'staking': 512, 'bridge': 8},
    size_kernel_fam={'staking': 2.5},
)


def main():
    snap = json.load(open(SNAP_PATH))
    data = Data(snap)
    board = json.load(open('/home/hatch/workspace/makefun/token-radar-v35-work/out/board.json'))
    rows = board['rows'] if isinstance(board, dict) else board
    idx = {p['slug']: p for p in snap['protocols']}
    m = Model(data, set(), TS_CFG)
    print('mirror calib', m.calib, 'global', m.global_mult, 'scale_ref', m.scale_ref)
    mism = 0
    for r in rows:
        s = m.score(idx[r['slug']])
        if s['implied'] != r['implied_value_usd'] or s['low'] != r['implied_low_usd'] or s['high'] != r['implied_high_usd']:
            mism += 1
            if mism <= 8:
                print('MISMATCH', r['slug'], s, r['implied_value_usd'], r['implied_low_usd'], r['implied_high_usd'])
    print(f'board parity: {len(rows) - mism}/{len(rows)} exact')
    if '--folds' in sys.argv:
        evaluate(data, TS_CFG, label='TS-3.5-config')


if __name__ == '__main__':
    main()
