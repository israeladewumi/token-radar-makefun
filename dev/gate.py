#!/usr/bin/env python3
"""Kit gate checks for the radar-3.5 output directory.

Implements the RULES.txt checks that can be verified locally: dashboard
shape and external-URL ban, board shape/sorting/coverage, farm-step
shape, screenshot count/size/dimensions, and a byte-identical dossier
rebuild with the full dashboard source present in its text.
"""
import json
import os
import re
import struct
import subprocess
import sys

ROOT = '/home/hatch/workspace/makefun/token-radar-v35-work'
OUT = os.path.join(ROOT, 'out')
SNAP = os.path.join(ROOT, '..', 'kit-token-radar', 'token-radar-01-kit', 'input', 'snapshot.json')

fails = []


def check(name, ok, detail=''):
    print(('PASS' if ok else 'FAIL'), name, detail)
    if not ok:
        fails.append(name)


def png_size(path):
    with open(path, 'rb') as f:
        head = f.read(24)
    if head[:8] != b'\x89PNG\r\n\x1a\n':
        return None
    return struct.unpack('>II', head[16:24])


def main():
    snap = json.load(open(SNAP))
    slugs = {p['slug'] for p in snap['protocols']}
    watchlist = set(snap.get('watchlist') or [])

    dash = os.path.join(OUT, 'dashboard')
    files = sorted(os.listdir(dash))
    total = sum(os.path.getsize(os.path.join(dash, f)) for f in files)
    check('dashboard files', 'index.html' in files and any(f.endswith('.css') for f in files)
          and any(f.endswith('.js') for f in files), str(files))
    check('dashboard caps', len(files) <= 400 and total <= 4 * 1024 * 1024, f'{len(files)} files {total} bytes')
    ext = []
    for f in files:
        text = open(os.path.join(dash, f), encoding='utf-8').read()
        if re.search(r'(src|href)\s*=\s*["\']https?://|url\(\s*["\']?https?://|@import|from\s*["\']https?://', text):
            ext.append(f)
    check('no external URLs', not ext, str(ext))

    board = json.load(open(os.path.join(OUT, 'board.json')))
    rows = board['rows'] if isinstance(board, dict) else board
    check('board rows 100-4000', 100 <= len(rows) <= 4000, str(len(rows)))
    check('slugs valid', all(r['slug'] in slugs for r in rows))
    check('ranks 1..N', [r['rank'] for r in rows] == list(range(1, len(rows) + 1)))
    vals = [r['implied_value_usd'] for r in rows]
    check('implied non-increasing', all(a >= b for a, b in zip(vals, vals[1:])))
    covered = {r['slug'] for r in rows if r.get('watchlist')}
    check('watchlist covered', covered == watchlist, f'{len(covered)}/{len(watchlist)}')
    bad_steps = [r['slug'] for r in rows
                 if not (3 <= len(r.get('farm_steps') or []) <= 12
                         and all(20 <= len(s) <= 600 for s in r['farm_steps']))]
    check('farm steps shape', not bad_steps, str(bad_steps[:5]))
    bad_range = [r['slug'] for r in rows
                 if not (r['implied_low_usd'] <= r['implied_value_usd'] <= r['implied_high_usd'])]
    check('range brackets point', not bad_range, str(bad_range[:5]))

    shots = sorted(os.listdir(os.path.join(OUT, 'screenshots')))
    check('screenshots 3-4', 3 <= len(shots) <= 4, str(shots))
    for s in shots:
        p = os.path.join(OUT, 'screenshots', s)
        size = os.path.getsize(p)
        dims = png_size(p) if s.endswith('.png') else None
        ok = size <= 512 * 1024 and dims is not None and max(dims) <= 1440 and min(dims) >= 800
        check(f'screenshot {s}', ok, f'{size} bytes {dims}')

    dos_path = os.path.join(OUT, 'dossier.json')
    dos = json.load(open(dos_path))
    check('dossier <=1.5MiB', os.path.getsize(dos_path) <= 1.5 * 1024 * 1024,
          f"{os.path.getsize(dos_path)} bytes")
    text = dos['text']
    check('dossier text complete', 'not shown' not in text and 'left out' not in text,
          f"{len(text.encode())} text bytes")
    app_js = open(os.path.join(dash, 'app.js'), encoding='utf-8').read()
    check('dossier holds full app.js', app_js.strip().splitlines()[-1].strip() in text)

    probe = (
        "import { readFileSync } from 'node:fs';"
        "import { buildDossier } from './vendor/makefun-board.ts';"
        "const built = buildDossier('out', { text_max_bytes: 65536, screenshots: { max: 4, max_bytes: 524288 }, dashboard: { max_files: 400, max_bytes: 4194304 } });"
        "const shipped = readFileSync('out/dossier.json');"
        "console.log(Buffer.from(built).equals(shipped) ? 'DOSSIER-IDENTICAL' : 'DOSSIER-DIFFERS');"
    )
    r = subprocess.run(['node', '--input-type=module', '-e', probe],
                       cwd=ROOT, capture_output=True, text=True)
    check('dossier rebuild identical', 'DOSSIER-IDENTICAL' in r.stdout,
          (r.stdout + r.stderr).strip()[:200])

    print('GATE:', 'ALL PASS' if not fails else f'FAILURES {fails}')
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
