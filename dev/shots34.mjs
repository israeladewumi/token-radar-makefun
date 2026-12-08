// CDP screenshot + parity probe driver for Token Radar v3.4.
// Changes vs shots33: detail at 1440x1200 (modal fully framed, scrollbar hidden
// by CSS), filtered reframed so the filter controls + radar map + first rows
// are all in frame, board probe also reads the Largest-implied strip.
import { writeFileSync, mkdirSync } from 'node:fs';
const base = 'http://127.0.0.1:9224';
const outDir = '/home/hatch/workspace/makefun/token-radar-entry/dev/shots34';
mkdirSync(outDir, { recursive: true });
const pageUrl = 'file:///home/hatch/workspace/makefun/token-radar-entry/out34/dashboard/index.html';
const targets = await (await fetch(base + '/json/list')).json();
const page = targets.find(t => t.type === 'page');
if (!page) { console.error('no page target'); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map(); let errors = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION: ' + JSON.stringify(m.params.exceptionDetails?.exception?.description ?? m.params).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('CONSOLE ERROR: ' + m.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 400));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push('LOG ERROR: ' + m.params.entry.text);
};
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');

async function evalJs(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  return r.result?.result?.value ?? null;
}
async function waitFor(expr, label) {
  for (let i = 0; i < 100; i++) {
    if (await evalJs(expr)) return true;
    await sleep(150);
  }
  console.error('timeout waiting:', label);
  return false;
}
const results = [];
async function capture(name, w, h, hash, readyExpr, preExpr, probes) {
  errors = [];
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: pageUrl + hash });
  await waitFor(readyExpr, name);
  if (preExpr) { await evalJs(preExpr); await sleep(400); }
  await sleep(350);
  const probeOut = {};
  for (const [k, expr] of Object.entries(probes || {})) probeOut[k] = await evalJs(expr);
  const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const data = shot.result?.data;
  if (!data) { console.error('no screenshot data for', name); }
  else writeFileSync(outDir + '/' + name + '.png', Buffer.from(data, 'base64'));
  const rec = { name, w, h, errors: [...errors], probes: probeOut };
  results.push(rec);
  console.log(JSON.stringify(rec));
}

const boardReady = "document.querySelectorAll('#board tbody tr').length > 5";
await capture('1-board', 1440, 900, '', boardReady, null, {
  top3: "[...document.querySelectorAll('#board tbody tr')].slice(0,3).map(tr=>tr.innerText.replace(/\\s+/g,' ').slice(0,80))",
  parity: "document.body.innerText.includes('matches board.json exactly')",
  biggest: "[...document.querySelectorAll('section')].find(s=>s.innerText.startsWith('Largest implied'))?.innerText.replace(/\\s+/g,' ').slice(0,300)",
});
await capture('2-detail', 1440, 1440, '#p=sentora-curator', "!!document.querySelector('.detail-body')", null, {
  parity: "document.body.innerText.includes('At board weights this matches board.json exactly')",
  why: "document.querySelector('.detail-body .note13')?.innerText.slice(0,220)",
  flags: "[...document.querySelectorAll('.flag')].map(f=>f.innerText)",
  bars: "[...document.querySelectorAll('.factor .bar i')].map(i=>i.getAttribute('style'))",
});
await capture('3-filtered', 1440, 1440, '#cat=Lending', boardReady,
  "document.querySelector('#board .controls')?.scrollIntoView(); window.scrollBy(0,-90)", {
  rows: "document.querySelectorAll('#board tbody tr').length",
  first: "document.querySelector('#board tbody tr')?.innerText.replace(/\\s+/g,' ').slice(0,90)",
  catValue: "document.querySelector('#f-cat')?.value",
});
await capture('4-backtest', 1440, 1200, '', boardReady,
  "document.querySelector('.method')?.scrollIntoView(); window.scrollBy(0,-10)", {
  kpis: "[...document.querySelectorAll('.kpi')].map(k=>k.innerText.replace(/\\n/g,' '))",
  banner: "document.querySelector('.bt-banner')?.innerText?.slice(0,200) || document.body.innerText.match(/typical miss[^.]*\\./)?.[0]",
  scatter: "document.querySelectorAll('.method svg circle').length",
});
writeFileSync(outDir + '/probe.json', JSON.stringify(results, null, 2));
ws.close();
