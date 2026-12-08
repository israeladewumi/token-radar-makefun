// Screenshot + parity probe driver for radar-3.5 (CDP over Node's WebSocket).
// Usage: node dev/shots35.mjs <chrome-binary> <out-dir> <shots-dir>
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const chromeBin = process.argv[2];
const outDir = resolve(process.argv[3]);
const shotsDir = resolve(process.argv[4]);
mkdirSync(shotsDir, { recursive: true });
const PORT = 9333;

const chrome = spawn(chromeBin, [
  '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, '--window-size=1440,900',
  '--user-data-dir=/tmp/chrome35-shots', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function wsUrl() {
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* chrome not up yet */ }
    await sleep(250);
  }
  throw new Error('chrome did not start');
}

const ws = new WebSocket(await wsUrl());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map();
const consoleErrors = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    consoleErrors.push(msg.params.args.map((a) => a.value || a.description || '').join(' '));
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    consoleErrors.push('exception: ' + (msg.params.exceptionDetails?.text || ''));
  }
});
function send(method, params = {}) {
  return new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
}
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true });
  return r.result?.result?.value;
}
async function navigate(hash) {
  await send('Page.navigate', { url: `file://${outDir}/dashboard/index.html${hash}` });
  await sleep(1800);
}
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${shotsDir}/${name}`, Buffer.from(r.result.data, 'base64'));
  console.log('shot', name);
}

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// 1: board at page top.
await navigate('');
await evalJs('window.scrollTo(0,0)');
await sleep(300);
await shot('1-board.png');

// Probe: banner numbers and board sanity.
const banner = await evalJs("document.querySelector('.cred')?.textContent || ''");
const firstRow = await evalJs("document.querySelector('tbody tr.row .pn')?.textContent || ''");
const rowCount = await evalJs("document.querySelectorAll('tbody tr.row').length");
console.log('PROBE banner:', banner.replace(/\s+/g, ' ').slice(0, 220));
console.log('PROBE first row:', firstRow, '| rows on page:', rowCount);

// 2: detail for board #1.
await navigate('#p=sentora-curator');
await sleep(400);
const matchText = await evalJs("document.querySelector('.prov')?.textContent || ''");
const whyText = await evalJs("document.querySelector('.wb')?.textContent || ''");
const barsOk = await evalJs("[...document.querySelectorAll('.factor .bar i')].every(i => parseFloat(i.style.width) <= 100)");
console.log('PROBE detail match:', /matches board\\.json exactly/.test(matchText) ? 'MATCHES' : 'NO-MATCH: ' + matchText.slice(0, 160));
console.log('PROBE why:', whyText.replace(/\s+/g, ' ').slice(0, 200));
console.log('PROBE factor bars within tracks:', barsOk);
await shot('2-detail.png');

// 3: filtered board (category filter, controls in frame).
await navigate('#cat=Lending&sort=implied');
await sleep(400);
const filteredCount = await evalJs("document.querySelector('.pager')?.textContent || ''");
console.log('PROBE filtered:', filteredCount.replace(/\s+/g, ' ').slice(0, 120));
await shot('3-filtered.png');

// 4: backtest audit.
await navigate('#sec=backtest');
await sleep(500);
const btText = await evalJs("document.querySelector('#backtest')?.textContent.replace(/\\s+/g,' ').slice(0,200) || ''");
console.log('PROBE backtest:', btText);
await shot('4-backtest.png');

console.log('PROBE console errors:', consoleErrors.length ? consoleErrors.join(' | ') : 'none');
ws.close();
chrome.kill();
