#!/usr/bin/env python3
"""Push radar-3.5 to GitHub via the API (no local clone processing).

Creates branch v3.5 from the v3.4 tip, uploads blobs for the changed
files, builds one tree on top of the v3.4 tree, commits, and moves the
branch ref. Prints the new commit SHA. Uses `gh api` for auth.
"""
import base64
import json
import os
import subprocess
import sys
import tempfile

REPO = 'israeladewumi/token-radar-makefun'
ROOT = '/home/hatch/workspace/makefun/token-radar-v35-work'
BASE_BRANCH = 'v3.4'
NEW_BRANCH = 'v3.5'

FILES = [
    'README.md', 'V3-VALIDATION.md', '.gitignore', 'main.ts',
    'lib/model.ts', 'lib/farm.ts',
    'dashboard/index.html', 'dashboard/app.css', 'dashboard/app.js',
    'screenshots/1-board.png', 'screenshots/2-detail.png',
    'screenshots/3-filtered.png', 'screenshots/4-backtest.png',
    'dev/folds.py', 'dev/run_candidates.py', 'dev/parity.py',
    'dev/gate.py', 'dev/shots35.mjs', 'dev/candidates.json',
    'dev/push35.py',
]
DELETIONS = [
    'screenshots/1-board.jpg', 'screenshots/2-detail.jpg',
    'screenshots/3-filtered.jpg', 'screenshots/4-backtest.jpg',
]
MESSAGE = (
    'radar-3.5: family-conditional peer pricing + board-first dashboard\n\n'
    'Model: per-family winsor/shrink/scale (staking [0.03,5] k=512 b=-0.35, '
    'bridge [0.005,2] k=8 b=-1.0), staking log-TVL size kernel, TVL-tercile '
    'growth weights 0.00/0.36/0.18. Measured against radar-3.3: dev folds '
    '1.424 vs 1.446, fresh holdout folds 1.460 vs 1.480, leave-one-out '
    '1.470 vs 1.504, all ten fold families improving; high-TVL median '
    '2.29x -> 2.16x. Asymmetric bands measured and dropped.\n\n'
    'Dashboard: board leads the page with an evidence column and range '
    'bars; detail view gains Why-#N arithmetic, spelled-out flags, range '
    'visualization, nearest-by-TVL context peers, farm-plan totals and a '
    'stop rule; methodology carries the measured fold table; dossier '
    'text now holds the full dashboard source.'
)


def gh(*args, payload=None):
    cmd = ['gh', 'api', *args]
    inp = None
    if payload is not None:
        with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False) as f:
            json.dump(payload, f)
            inp = f.name
        cmd += ['--input', inp]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if inp:
        os.unlink(inp)
    if r.returncode != 0:
        sys.exit(f'gh api failed: {" ".join(args)}\n{r.stderr[:500]}')
    return json.loads(r.stdout) if r.stdout.strip() else {}


def main():
    base = gh(f'repos/{REPO}/git/ref/heads/{BASE_BRANCH}')
    base_sha = base['object']['sha']
    base_commit = gh(f'repos/{REPO}/git/commits/{base_sha}')
    base_tree = base_commit['tree']['sha']
    print('base', BASE_BRANCH, base_sha, 'tree', base_tree)

    branches = gh(f'repos/{REPO}/branches?per_page=100')
    if not any(b['name'] == NEW_BRANCH for b in branches):
        gh(f'repos/{REPO}/git/refs', '-X', 'POST',
           payload={'ref': f'refs/heads/{NEW_BRANCH}', 'sha': base_sha})
        print('created branch', NEW_BRANCH)

    entries = []
    for path in FILES:
        data = open(os.path.join(ROOT, path), 'rb').read()
        blob = gh(f'repos/{REPO}/git/blobs', '-X', 'POST',
                  payload={'content': base64.b64encode(data).decode(), 'encoding': 'base64'})
        entries.append({'path': path, 'mode': '100644', 'type': 'blob', 'sha': blob['sha']})
        print('blob', path, len(data))
    for path in DELETIONS:
        entries.append({'path': path, 'mode': '100644', 'type': 'blob', 'sha': None})

    tree = gh(f'repos/{REPO}/git/trees', '-X', 'POST',
              payload={'base_tree': base_tree, 'tree': entries})
    commit = gh(f'repos/{REPO}/git/commits', '-X', 'POST',
                payload={'message': MESSAGE, 'tree': tree['sha'], 'parents': [base_sha]})
    gh(f'repos/{REPO}/git/refs/heads/{NEW_BRANCH}', '-X', 'PATCH',
       payload={'sha': commit['sha'], 'force': True})
    print('COMMIT', commit['sha'])
    print('URL https://github.com/' + REPO + '/commit/' + commit['sha'])


if __name__ == '__main__':
    main()
