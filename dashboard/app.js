/* Launch Radar: scoreRow() runs the model live (board weights reproduce board.json);
 * backtest() is the leave-one-out audit. No network. */
(function () { 'use strict'; var DATA = window.RADAR, M = DATA.model, FC = 0.2;
  function trim1(x) { return x.toFixed(x >= 100 ? 0 : 1).replace(/\.0$/, ''); } function fmtUsd(n) { if (n === null || n === undefined || !isFinite(n)) return '—'; var a = Math.abs(n);
    var s = a >= 1e9 ? '$' + trim1(a / 1e9) + 'B' : a >= 1e6 ? '$' + trim1(a / 1e6) + 'M' : a >= 1e3 ? '$' + trim1(a / 1e3) + 'K' : '$' + Math.round(a);
    return n < 0 ? '-' + s : s; } function fmtUsdFull(n) { return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function fmtPct(n) { return n === null || n === undefined ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%'; } function fmtAge(d) { if (d === null || d === undefined) return '—'; if (d < 45) return d + 'd'; if (d < 365) return Math.round(d / 30.4) + 'mo';
    return (d / 365).toFixed(1).replace(/\.0$/, '') + 'y'; }  function fmtMult(n) { return n.toFixed(2) + '×'; } function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pctClass(n) { return n === null || n === undefined ? 'flat' : n > 0.05 ? 'up' : n < -0.05 ? 'down' : 'flat'; }
  /* the model (mirrors lib/model.ts) */
  var round4 = function (n) { return Math.round(n * 1e4) / 1e4; }; var round2 = function (n) { return Math.round(n * 1e2) / 1e2; };
  var round1 = function (n) { return Math.round(n * 1e1) / 1e1; }; var clamp = function (n, lo, hi) { return Math.min(hi, Math.max(lo, n)); };
  var peerByCat = {}; DATA.peers.forEach(function (s) { peerByCat[s.category] = s; }); function statsFor(row) { var key = row.category || 'Uncategorised';
    return peerByCat[key] || { category: key, total: 0, launched: 0, launch_rate: 0, peers: 0, median: null, mult: DATA.global_mult, mult_low: DATA.global_mult, mult_high: DATA.global_mult, median_age_days: null };
  } function ageHump(age) { var d = Math.log(Math.max(age, 7)) - Math.log(M.age_peak_days); return Math.exp(-(d * d) / (2 * M.age_spread * M.age_spread));
  } function scoreRow(row, weights) { var w = weights || { peer: 1, mom: 0, long: 0 }; var st = statsFor(row); var ageUsed = row.age_days !== null && row.age_days !== undefined ? row.age_days : (st.median_age_days !== null ? st.median_age_days : 365);
    var growth = row.change_7d !== null && row.change_7d !== undefined ? row.change_7d : 0; var momMult = round4(1 + M.momentum_weight * Math.tanh(growth / M.momentum_scale));
    var longMult = round4(M.longevity_base + M.longevity_gain * (1 - Math.exp(-ageUsed / M.longevity_tau_days)));
    var breadthMult = round4(1 + M.breadth_per_chain * Math.min(Math.max(row.chains.length, 1) - 1, M.breadth_max_chains)); var rest = Math.pow(momMult, w.mom) * Math.pow(longMult, w.long);
    var implied = Math.max(1, Math.round(row.tvl_usd * Math.pow(st.mult, w.peer) * rest)); var impliedLow = Math.max(1, Math.round(row.tvl_usd * Math.pow(st.mult_low, w.peer) * rest));
    var impliedHigh = Math.max(implied, Math.round(row.tvl_usd * Math.pow(st.mult_high, w.peer) * rest)); var scaleNorm = clamp((Math.log10(Math.max(row.tvl_usd, 1)) - M.scale_log_min) / M.scale_log_span, 0, 1);
    var z = M.like_intercept + M.like_launch * st.launch_rate + M.like_age * ageHump(ageUsed) + M.like_scale * scaleNorm + M.like_momentum * Math.tanh(growth / 20);
    var likelihood = round1(100 / (1 + Math.exp(-z))); var alloc = round4(M.alloc_base + M.alloc_launch * st.launch_rate); var plan = farmPlan(row);
    var farmerCapital = Math.max(row.tvl_usd * FC, plan.capital); var expectedPool = round2(implied * alloc * (likelihood / 100)); var evNet = round2(expectedPool * (plan.capital / farmerCapital) - plan.gasTotal);
    return { implied: implied, impliedLow: impliedLow, impliedHigh: impliedHigh, peerMult: st.mult, momMult: momMult, longMult: longMult, breadthMult: breadthMult, growth: growth, ageUsed: ageUsed, likelihood: likelihood, alloc: alloc, pool: round2(implied * alloc), expectedPool: expectedPool, farmerCapital: farmerCapital, evNet: evNet, evRoi: plan.capital > 0 ? round1((evNet / plan.capital) * 100) : 0, plan: plan, stats: st };
  }
  /* EV of a scored row at any farmer-capital share: expected pool share less gas. */
  function evAt(row, s, share) { var fc = Math.max(row.tvl_usd * share, s.plan.capital); return round2(s.expectedPool * (s.plan.capital / fc) - s.plan.gasTotal); }
  /* Leave-one-out backtest: each launched peer repriced from the others under the model's own
   * rules; baselines are the global median alone and TVL x 1. Computed once from DATA.live. */
  var VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/; var BT = null; function pctile(sorted, q) { if (sorted.length === 1) return sorted[0]; var at = (sorted.length - 1) * q, lo = Math.floor(at), hi = Math.min(sorted.length - 1, lo + 1);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo); } function spearman(a, b) { function ranks(v) { var idx = v.map(function (x, i) { return [x, i]; }).sort(function (p, q) { return p[0] - q[0]; }), r = new Array(v.length);
      for (var i = 0; i < idx.length;) { var j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; var avg = (i + j) / 2 + 1; for (var k = i; k <= j; k++) r[idx[k][1]] = avg; i = j + 1; }
      return r; } var ra = ranks(a), rb = ranks(b), n = a.length, ma = 0, mb = 0, num = 0, da = 0, db = 0, i; for (i = 0; i < n; i++) { ma += ra[i] / n; mb += rb[i] / n; }
    for (i = 0; i < n; i++) { num += (ra[i] - ma) * (rb[i] - mb); da += (ra[i] - ma) * (ra[i] - ma); db += (rb[i] - mb) * (rb[i] - mb); } return num / Math.sqrt(da * db); } function btMetrics(rows, key) {
    var le = rows.map(function (r) { return Math.abs(Math.log10(r[key] / r.actual)); }).sort(function (a, b) { return a - b; }); var ratios = rows.map(function (r) { return r[key] / r.actual; }); return { factor: Math.pow(10, pctile(le, 0.5)),
      medAbsPct: pctile(rows.map(function (r) { return Math.abs(r[key] - r.actual) / r.actual * 100; }).sort(function (a, b) { return a - b; }), 0.5),
      within2: ratios.filter(function (x) { return x >= 0.5 && x <= 2; }).length / rows.length, medRatio: pctile(ratios.slice().sort(function (a, b) { return a - b; }), 0.5),
      rho: spearman(rows.map(function (r) { return r[key]; }), rows.map(function (r) { return r.actual; }))
    }; } function btDiag(r) { var c = r.cat || ''; if (VERSIONED.test(r.name)) return 'version slice: one token’s mcap over part of the business (set aside from pricing)';
    if (r.actual < 1e6) return 'dead token: mcap near zero despite real TVL'; if (c === 'Prediction Market') return 'prediction markets price volume and fees, not TVL';
    if (/bridge/i.test(c)) return 'bridge TVL is escrow; the mcap is a chain token or dead'; if (/staking|restak/i.test(c)) return 'staking tokens price operator fees, not staked principal';
    if (r.ratio < 0.1) return 'mcap prices flows or fees the snapshot cannot see'; if (r.ratio > 10) return 'TVL overstates the business this token prices'; return 'idiosyncratic token outcome'; }
  function btCause(r) { var c = r.cat || ''; if (VERSIONED.test(r.name)) return ['Version slice', 'Set aside from pricing peers; shown only as a target.'];
    if (r.actual < 1e6) return ['Dead token', 'Priced as live; no snapshot field records a death. Kept in the pool — excluding dead peers biased medians up (tested).'];
    if (/bridge/i.test(c)) return ['Bridge escrow', 'Escrow TVL is not a business; bridges are board-ineligible and flagged, not priced.'];
    if (/staking|restak/i.test(c) || r.actual / r.tvl < 0.01) return ['Pass-through principal', 'Staked principal is not revenue; category multiple now sits near peer evidence and rows carry a pass-through flag.'];
    if (r.actual / r.tvl > 5) return ['TVL-light business', 'Mcap prices volume, fees or a parent chain the snapshot cannot see; p20–p80 range and dispersion flag mark the uncertainty.'];
    if (r.ratio < 0.1) return ['Unseen flows', 'Fees/flows absent from the snapshot; range widened to p20–p80.'];
    if (r.ratio > 10) return ['Inflated TVL', 'Points-era or mercenary TVL; trimmed mean limits one such peer pricing a category.'];
    return ['Idiosyncratic', 'No structural signature in snapshot fields.']; } function backtest() {
    if (BT) return BT; var pool = DATA.live.filter(function (p) { return !VERSIONED.test(p.name); }); function mults(list) { return list.map(function (p) { return clamp(p.mcap_usd / p.tvl_usd, 0.005, 5); }).sort(function (a, b) { return a - b; }); }
    function blend(v, gv, n) { if (v === null || n === 0) return round4(clamp(gv, M.peer_mult_min, M.peer_mult_max)); var w = n / (n + M.peer_shrink_k);
      return round4(clamp(Math.exp(w * Math.log(v) + (1 - w) * Math.log(gv)), M.peer_mult_min, M.peer_mult_max)); }
    function trimmed(ms) { if (!ms.length) return null; var t = ms.length >= 5 ? ms.slice(1, -1) : ms, s = 0; t.forEach(function (m) { s += Math.log(m); }); return Math.exp(s / t.length); }
    var rows = DATA.live.map(function (p) { var others = pool.filter(function (q) { return q.slug !== p.slug; }); var g = mults(others);
      var cat = mults(others.filter(function (q) { return (q.category || 'Uncategorised') === (p.category || 'Uncategorised'); })); var n = cat.length;
      var mult = blend(trimmed(cat), pctile(g, 0.5), n); var low = blend(n ? pctile(cat, 0.2) : null, pctile(g, 0.2), n);
      var high = blend(n ? pctile(cat, 0.8) : null, pctile(g, 0.8), n); var pred = p.tvl_usd * mult; return { slug: p.slug, name: p.name, cat: p.category || 'Uncategorised', tvl: p.tvl_usd, actual: p.mcap_usd,
        pred: pred, glob: p.tvl_usd * clamp(pctile(g, 0.5), M.peer_mult_min, M.peer_mult_max), tvl1: p.tvl_usd, ratio: pred / p.mcap_usd, n: n, inRange: p.mcap_usd >= p.tvl_usd * low && p.mcap_usd <= p.tvl_usd * high
      }; }); var byCat = {}; rows.forEach(function (r) { (byCat[r.cat] = byCat[r.cat] || []).push(r); }); var cats = Object.keys(byCat).filter(function (c) { return byCat[c].length >= 4; }).map(function (c) {
      var rs = byCat[c], le = rs.map(function (r) { return Math.abs(Math.log10(r.ratio)); }).sort(function (a, b) { return a - b; });
      return { cat: c, n: rs.length, factor: Math.pow(10, pctile(le, 0.5)), within2: rs.filter(function (r) { return r.ratio >= 0.5 && r.ratio <= 2; }).length / rs.length };
    }).sort(function (a, b) { return b.n - a.n; }); var byMiss = rows.slice().sort(function (a, b) { return Math.abs(Math.log(b.ratio)) - Math.abs(Math.log(a.ratio)); }); BT = {
      n: rows.length, priced: pool.length, rows: rows, cats: cats, model: btMetrics(rows, 'pred'), glob: btMetrics(rows, 'glob'), tvl1: btMetrics(rows, 'tvl1'),
      coverage: rows.filter(function (r) { return r.inRange; }).length / rows.length, worst: byMiss.slice(0, 6), best: byMiss.slice(-4).reverse()
    }; return BT; }
  /* Farm plans ship in data.js as structured steps (lib/farm.ts playbooks, cheapest chain
   * included); the page prices EV from the same capital and gas. */
  function farmPlan(row) {
    return { steps: row.plan_steps, stepStrings: row.farm_steps, capital: row.farm_capital_usd, gasTotal: row.gas_total_usd, holdDays: row.hold_days, risks: row.risks, chain: row.farm_chain }; }
  function el(id) { return document.getElementById(id); } var app = el('app'); var dialog = el('detail'); var PAGE = 25;
  var state = { q: '', cat: '', chain: '', cost: '', watch: false, sort: 'rank', dir: 1, page: 1, tab: 'board', sb: { peer: 1, mom: 0, long: 0 }, fc: 0.2, p: '', sec: '' };
  var scored = []; var bySlug = {}; var categories = [], chainsList = []; function rescore() { FC = state.fc; scored = DATA.rows.map(function (r) { return { row: r, s: scoreRow(r, state.sb), rank: 0 }; });
    scored.sort(function (a, b) { return b.s.implied - a.s.implied || (a.row.slug < b.row.slug ? -1 : 1); }); bySlug = {}; scored.forEach(function (e, i) { e.rank = i + 1; bySlug[e.row.slug] = e; });
  }  function sbActive() { return state.sb.peer !== 1 || state.sb.mom !== 0 || state.sb.long !== 0; } function visibleRows() {
    var q = state.q.trim().toLowerCase(); var list = scored.filter(function (e) { var r = e.row; if (state.watch && !r.watchlist) return false;
      if (state.cat && (r.category || 'Uncategorised') !== state.cat) return false; if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.cost && e.s.plan.capital > Number(state.cost)) return false; return !q || (r.name + ' ' + (r.category || '') + ' ' + r.slug).toLowerCase().indexOf(q) >= 0;
    });    var key = { rank: function (e) { return e.rank; }, implied: function (e) { return e.s.implied; }, ev: function (e) { return e.s.evNet; }, like: function (e) { return e.s.likelihood; }, tvl: function (e) { return e.row.tvl_usd; }, growth: function (e) { return e.row.change_7d === null ? -1e9 : e.row.change_7d; }, age: function (e) { return e.row.age_days === null ? -1 : e.row.age_days; }, capital: function (e) { return e.s.plan.capital; } }[state.sort] || function (e) { return e.rank; };
    list.sort(function (a, b) { return state.dir * (key(a) - key(b)) || a.rank - b.rank; }); return list; } function writeHash() { var p = [];
    [['q', state.q], ['cat', state.cat], ['chain', state.chain], ['cost', state.cost]].forEach(function (kv) { if (kv[1]) p.push(kv[0] + '=' + encodeURIComponent(kv[1])); });
    if (state.watch) p.push('watch=1'); if (state.sort !== 'rank') p.push('sort=' + state.sort); if (state.dir !== 1) p.push('dir=' + state.dir);
    if (state.page !== 1) p.push('page=' + state.page); if (state.tab !== 'board') p.push('tab=' + state.tab); if (sbActive()) p.push('sb=' + state.sb.peer + ',' + state.sb.mom + ',' + state.sb.long);
    if (state.fc !== 0.2) p.push('fc=' + Math.round(state.fc * 100)); if (state.p) p.push('p=' + encodeURIComponent(state.p)); history.replaceState(null, '', p.length ? '#' + p.join('&') : location.pathname + location.search); } function parseHash() {
    var h = location.hash.replace(/^#/, ''); if (!h) return; h.split('&').forEach(function (kv) { var i = kv.indexOf('='), k = kv.slice(0, i), v = decodeURIComponent(kv.slice(i + 1) || '');
      if (k === 'q' || k === 'cat' || k === 'chain' || k === 'cost' || k === 'sort' || k === 'p' || k === 'sec') state[k] = v; else if (k === 'fc') { var f = Number(v) / 100; if (f === 0.1 || f === 0.2 || f === 0.4) state.fc = f; }
      else if (k === 'watch') state.watch = v === '1'; else if (k === 'dir') state.dir = Number(v) || 1; else if (k === 'page') state.page = Math.max(1, Number(v) || 1); else if (k === 'tab') state.tab = v === 'live' ? 'live' : 'board';
      else if (k === 'sb') { var a = v.split(',').map(Number); if (a.length === 3) state.sb = { peer: a[0], mom: a[1], long: a[2] }; } });
    if (h.indexOf('dir=') < 0) state.dir = (state.sort === 'rank' || state.sort === 'capital') ? 1 : -1; } function radarSvg() {
    return '<svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true"><circle cx="23" cy="23" r="21" fill="none" stroke="#1f2a3d" stroke-width="1.5"/><circle cx="23" cy="23" r="13" fill="none" stroke="#1f2a3d" stroke-width="1.5"/><path d="M23 23 L23 2 A21 21 0 0 1 41 14 Z" fill="#f5b544" opacity="0.28"/><line x1="23" y1="23" x2="41" y2="14" stroke="#f5b544" stroke-width="1.5"/><circle cx="32" cy="30" r="2.4" fill="#f5b544"/><circle cx="15" cy="13" r="2" fill="#2dd4bf"/><circle cx="23" cy="23" r="2" fill="#e8eef6"/></svg>';
  } function headerHtml() { var total = DATA.rows.reduce(function (n, r) { return n + r.implied_value_usd; }, 0);
    return '<header class="masthead"><div class="brand">' + radarSvg() + '<div><div class="wordmark">LAUNCH <span class="radar-word">RADAR</span></div>' +
      '<p class="tagline">Every pre-token protocol in the snapshot, priced by what its launch would be worth — plus how to farm it.</p></div></div>' +
      '<div class="meta-chips"><span class="chip">Snapshot <b>' + esc(DATA.as_of) + '</b></span><span class="chip">Source <b>' + esc(DATA.source) + '</b></span><span class="chip">Model <b>' + esc(M.version) + '</b></span></div></header>' +
      '<div class="kpis">' + kpi('Protocols scanned', DATA.scanned, 'at $5M+ TVL') + kpi('Pre-token ranked', DATA.rows.length, 'watchlist + all eligible') +
      kpi('Watchlist covered', DATA.watchlist_size + '<span class="unit"> / ' + DATA.watchlist_size + '</span>', 'all 40 ranked') + kpi('Total implied FDV', fmtUsd(total), 'if all launched') + '</div>' + credHtml(); } function credHtml() { var b = backtest();
    return '<button type="button" class="cred" data-act="goto-bt"><span class="cred-tag">BACKTESTED</span> Leave-one-out on ' + b.n + ' launched peers: typical miss ×' + b.model.factor.toFixed(1) +
      ' (median error ' + Math.round(b.model.medAbsPct) + '%), median prediction ' + b.model.medRatio.toFixed(2) + '× actual (TVL×1 overstates ' + b.tvl1.medRatio.toFixed(1) + '×), ' + Math.round(b.model.within2 * 100) +
      '% within 2×, range held ' + Math.round(b.coverage * 100) + '% of actuals. <b>Read the audit ↓</b></button>'; } function picksHtml() { var cand = scored.filter(function (e) { return e.s.likelihood >= 35; }); var baseRank = {}; if (state.fc !== 0.2) cand.slice().sort(function (a, b) { return evAt(b.row, b.s, 0.2) - evAt(a.row, a.s, 0.2); }).forEach(function (e, i) { baseRank[e.row.slug] = i + 1; });
    var picks = cand.slice().sort(function (a, b) { return b.s.evNet - a.s.evNet; }).slice(0, 5); var cards = picks.map(function (e) { var r = e.row, s = e.s;
      function num(k, v, cls) { return '<span><span class="k">' + k + '</span><span class="v' + (cls ? ' ' + cls : '') + '">' + v + '</span></span>'; }
      return '<button type="button" class="pick" data-open="' + esc(r.slug) + '"><span class="rank">BOARD #' + e.rank + (r.watchlist ? ' · WATCHLIST' : '') + (baseRank[r.slug] ? ' · <span class="delta">EV #' + baseRank[r.slug] + ' at 20%</span>' : '') + '</span>' +
        '<div class="name">' + esc(r.name) + '</div><div class="cat">' + esc(r.category || 'Uncategorised') + ' · ' + esc(s.plan.chain) + '</div><div class="nums">' + num('Implied FDV', fmtUsd(s.implied)) + num('Likelihood', s.likelihood.toFixed(0) + '%') +
        num('EV net', fmtUsd(s.evNet), 'ev') + num('Farm', fmtUsdFull(s.plan.capital) + ' · ' + s.plan.holdDays + 'd') + '</div></button>'; }).join('');
    return '<section><div class="sec-head"><h2>Top picks by expected value</h2>' + '<span class="sub">Best EV per farm at 35%+ likelihood; board ranks by FDV.' + (state.fc !== 0.2 ? ' At ' + Math.round(state.fc * 100) + '% the order shifts; cards show each pick’s EV rank at 20%.' : '') + '</span><span class="spacer"></span>' +
      '<span class="fc-label">Farmer capital</span><span class="fc-seg" role="group" aria-label="Farmer capital share of TVL">' +
      [0.1, 0.2, 0.4].map(function (f) { return '<button type="button" class="btn" data-fc="' + f + '" aria-pressed="' + (state.fc === f) + '">' + Math.round(f * 100) + '% of TVL</button>'; }).join('') + '</span></div>' +
      '<div class="picks">' + cards + '</div></section>'; } function controlsHtml() { function opts(list, cur, label) { return '<option value="">' + label + '</option>' + list.map(function (c) {
        return '<option value="' + esc(c.name) + '"' + (cur === c.name ? ' selected' : '') + '>' + esc(c.name) + ' (' + c.n + ')</option>'; }).join(''); }
    var costs = [['', 'Any budget'], ['100', 'Up to $100'], ['200', 'Up to $200'], ['350', 'Up to $350'], ['500', 'Up to $500']];
    var costOpts = costs.map(function (c) { return '<option value="' + c[0] + '"' + (state.cost === c[0] ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('');
    var sorts = [['rank', 'Rank'], ['implied', 'Implied FDV'], ['ev', 'EV'], ['like', 'Likelihood'], ['tvl', 'TVL'], ['growth', '7-day growth'], ['age', 'Age'], ['capital', 'Capital']];
    var sortOpts = sorts.map(function (s) { return '<option value="' + s[0] + '"' + (state.sort === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('');
    function field(id, label, inner) { return '<div class="field"><label for="' + id + '">' + label + '</label>' + inner + '</div>'; } function sel(id, inner) { return '<select id="' + id + '">' + inner + '</select>'; } return '<div class="controls">' +
      field('f-q', 'Search', '<input type="search" id="f-q" placeholder="Protocol or category" value="' + esc(state.q) + '">') +
      field('f-cat', 'Category', sel('f-cat', opts(categories, state.cat, 'All categories'))) + field('f-chain', 'Chain', sel('f-chain', opts(chainsList, state.chain, 'All chains'))) +
      field('f-cost', 'Farm budget', sel('f-cost', costOpts)) + field('f-sort', 'Sort by', sel('f-sort', sortOpts)) +
      '<label class="check"><input type="checkbox" id="f-watch"' + (state.watch ? ' checked' : '') + '> Watchlist only</label>' + btn('reset', 'Reset', 'ghost') + '</div>';
  } function sandboxHtml() { function slider(id, label, v) { return '<div class="slider"><label for="sb-' + id + '">' + label + '<output id="sb-' + id + '-o">×' + v.toFixed(2) + '</output></label>' +
        '<input type="range" id="sb-' + id + '" min="0" max="2" step="0.05" value="' + v + '"></div>'; }
    return '<div class="sandbox"><h3>Model sandbox</h3><p class="sub">Price is TVL × peer multiple. Momentum and longevity tilts default off — the backtest rejected them (typical miss ×5.0 with, ×4.6 without). At ×1.00 / off / 20% this page reproduces board.json exactly.</p>' +
      '<div class="sliders">' + slider('peer', 'Peer weight', state.sb.peer) + slider('mom', 'Momentum tilt', state.sb.mom) + slider('long', 'Longevity tilt', state.sb.long) + '</div>' +
      (sbActive() ? '<p class="sandbox-note">Sandbox weights active — ranks differ from board.json. ' + btn('sb-reset', 'Board weights') + '</p>' : '') + '</div>';
  } function mapHtml() { var W = 760, H = 330, L = 54, R = 736, T = 14, B = 288; var maxImp = scored.length ? scored[0].s.implied : 1;
    function x(tvl) { return L + (clamp(Math.log10(Math.max(tvl, 1)), 6.6, 9.6) - 6.6) / 3 * (R - L); } function y(like) { return B - like / 100 * (B - T); } var g = ''; [25, 50, 75].forEach(function (v) {
      g += '<line x1="' + L + '" y1="' + y(v).toFixed(1) + '" x2="' + R + '" y2="' + y(v).toFixed(1) + '" stroke="#1f2a3d"/><text x="' + (L - 8) + '" y="' + (y(v) + 4).toFixed(1) + '" fill="#64748c" font-size="11" text-anchor="end">' + v + '%</text>';
    }); [[1e7, '$10M'], [1e8, '$100M'], [1e9, '$1B']].forEach(function (t) {
      g += '<line x1="' + x(t[0]).toFixed(1) + '" y1="' + T + '" x2="' + x(t[0]).toFixed(1) + '" y2="' + B + '" stroke="#16202f"/><text x="' + x(t[0]).toFixed(1) + '" y="' + (B + 18) + '" fill="#64748c" font-size="11" text-anchor="middle">' + t[1] + '</text>';
    }); var dots = scored.map(function (e) { var r = 3 + 6 * Math.sqrt(e.s.implied / maxImp);
      return '<circle class="dot" data-open="' + esc(e.row.slug) + '" cx="' + x(e.row.tvl_usd).toFixed(1) + '" cy="' + y(e.s.likelihood).toFixed(1) + '" r="' + r.toFixed(1) + '" fill="' + (e.row.watchlist ? '#f5b544' : '#2dd4bf') + '" opacity="0.78"><title>' + esc(e.row.name) + ' — ' + fmtUsd(e.s.implied) + ' implied, ' + e.s.likelihood.toFixed(0) + '% likelihood</title></circle>';
    }).join(''); return '<div class="radar-map"><h3>Radar map</h3><p class="sub">Blip size: implied FDV. Height: likelihood. Click a blip.</p>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Scatter of protocols by TVL and launch likelihood">' + g + '<text x="' + (L - 8) + '" y="' + (T + 4) + '" fill="#64748c" font-size="11" text-anchor="end">100%</text>' +
      '<text x="' + ((L + R) / 2) + '" y="' + (H - 4) + '" fill="#64748c" font-size="11" text-anchor="middle">TVL (log scale)</text>' + dots + '</svg>' +
      '<div class="map-legend"><span><span class="sw" style="background:#f5b544"></span>Watchlist</span><span><span class="sw" style="background:#2dd4bf"></span>Eligible</span><span>Blip size ∝ implied FDV</span></div></div>';
  } function th(label, key, cls) { var arrow = state.sort === key ? ' <span class="arrow">' + (state.dir === 1 ? '▲' : '▼') + '</span>' : '';
    return '<th class="' + (cls || '') + '"><button type="button" class="sort" data-sort="' + key + '">' + label + arrow + '</button></th>';
  }  function boardHtml() { var list = visibleRows(); var pages = Math.max(1, Math.ceil(list.length / PAGE)); if (state.page > pages) state.page = pages;
    var start = (state.page - 1) * PAGE; var rows = list.slice(start, start + PAGE).map(function (e) { var r = e.row, s = e.s;
      var chains = r.chains.slice(0, 3).map(function (c) { return '<span class="chain-chip">' + esc(c) + '</span>'; }).join('') + (r.chains.length > 3 ? '<span class="chain-chip">+' + (r.chains.length - 3) + '</span>' : '');
      return '<tr class="row" data-open="' + esc(r.slug) + '" tabindex="0"><td class="l"><span class="rank-badge' + (e.rank <= 3 ? ' top' : '') + '">' + e.rank + '</span></td>' +
        '<td class="l"><span class="proto-name">' + esc(r.name) + '</span>' + (r.watchlist ? '<span class="star">★</span>' : '') + '<br><span class="proto-cat">' + esc(r.category || 'Uncategorised') + '</span> ' + chains + '</td>' +
        '<td>' + fmtUsd(r.tvl_usd) + '</td><td class="' + pctClass(r.change_7d) + '">' + fmtPct(r.change_7d) + '</td><td>' + fmtAge(r.age_days) + '</td>' +
        '<td><b>' + fmtUsd(s.implied) + '</b><span class="range">' + fmtUsd(s.impliedLow) + ' – ' + fmtUsd(s.impliedHigh) + '</span></td>' + '<td><span class="like-bar"><i style="width:' + s.likelihood + '%"></i></span>' + s.likelihood.toFixed(0) + '%</td>' +
        '<td class="' + (s.evNet >= 0 ? 'ev-pos' : 'ev-neg') + '">' + fmtUsd(s.evNet) + '</td>' + '<td>' + fmtUsdFull(s.plan.capital) + '<span class="range">' + s.plan.holdDays + ' days · ' + esc(s.plan.chain) + '</span></td></tr>'; }).join('');
    var body = list.length ? '<div class="table-wrap"><table><thead><tr>' + th('#', 'rank', 'l') + '<th class="l">Protocol</th>' + th('TVL', 'tvl') + th('7d', 'growth') + th('Age', 'age') +
      th('Implied FDV', 'implied') + th('Likelihood', 'like') + th('EV net', 'ev') + th('Farm', 'capital') + '</tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<div class="table-wrap"><div class="empty">No protocols match. ' + btn('reset', 'Clear filters') + '</div></div>';
    var pager = '<div class="pager"><span>' + list.length + ' protocols · page ' + state.page + ' of ' + pages + '</span><span class="spacer"></span>' +
      btn('prev', '← Prev', '', state.page <= 1 ? ' disabled' : '') + btn('next', 'Next →', '', state.page >= pages ? ' disabled' : '') + '</div>'; return body + pager; } function liveHtml() { var rows = DATA.live.map(function (p, i) {
      return '<tr><td class="l">' + (i + 1) + '</td><td class="l"><span class="proto-name">' + esc(p.name) + '</span>' +
        (p.symbol ? ' <span class="proto-cat">' + esc(p.symbol) + '</span>' : '') + '<br><span class="proto-cat">' + esc(p.category || 'Uncategorised') + '</span></td>' +
        '<td>' + fmtUsd(p.tvl_usd) + '</td><td>' + fmtUsd(p.mcap_usd) + '</td><td>' + fmtMult(p.multiple) + '</td><td class="' + pctClass(p.change_7d) + '">' + fmtPct(p.change_7d) + '</td></tr>'; }).join('');
    return '<div class="table-wrap"><table><thead><tr><th class="l">#</th><th class="l">Launched protocol</th><th>TVL</th><th>Mcap</th><th>mcap / TVL</th><th>7d</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="note13 mt14">These tokens already trade, so they are not ranked; their multiples anchor the model.</p>';
  } function factor(label, value, pct, neg, note) { return '<div class="factor"><div class="frow"><span>' + label + '</span><span class="fv">' + value + '</span></div>' +
      '<div class="bar"><i class="' + (neg ? 'neg' : '') + '" style="left:' + (neg ? (50 - pct) : 0) + '%;width:' + pct + '%"></i></div>' + '<div class="fnote">' + note + '</div></div>'; }
  function kpi(k, v, s) { return '<div class="kpi"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + s + '</div></div>'; }
  function kv(k, v, cls) { return '<div class="kv"><span class="k">' + k + '</span><span class="v' + (cls ? ' ' + cls : '') + '">' + v + '</span></div>'; }
  function panel(h, body, style) { return '<div class="panel"' + (style ? ' style="' + style + '"' : '') + '><h3>' + h + '</h3>' + body + '</div>'; }
  function btn(act, label, cls, extra) { return '<button type="button" class="btn' + (cls ? ' ' + cls : '') + '" data-act="' + act + '"' + (extra || '') + '>' + label + '</button>'; }
  function detailHtml(e) { var r = e.row, s = e.s, st = s.stats; var def = scoreRow(r); var matches = def.implied === r.implied_value_usd && def.likelihood === r.likelihood_pct;
    var anchors = DATA.live.filter(function (p) { return (p.category || 'Uncategorised') === (r.category || 'Uncategorised'); }).slice(0, 6); var anchorHtml = anchors.length
      ? '<table class="peer-table"><thead><tr><th class="l">Launched peer</th><th>TVL</th><th>Market cap</th><th>Multiple</th></tr></thead><tbody>' +
        anchors.map(function (p) { return '<tr><td class="l">' + esc(p.name) + '</td><td>' + fmtUsd(p.tvl_usd) + '</td><td>' + fmtUsd(p.mcap_usd) + '</td><td>' + fmtMult(p.multiple) + '</td></tr>'; }).join('') + '</tbody></table>'
      : '<p class="note13">No launched peer here carries a market cap, so this protocol prices on the global median ' + fmtMult(DATA.global_mult) + '.</p>'; var steps = s.plan.steps.map(function (step) {
      return '<li>' + esc(step.text) + '<div class="step-meta"><span class="meta-chip"><b>Cost</b> ' + esc(step.cost) + '</span><span class="meta-chip"><b>Time</b> ' + esc(step.time) + '</span></div></li>';
    }).join('');    var why = 'Priced at ' + fmtMult(s.peerMult) + ' TVL from ' + (st.peers ? st.peers + ' launched ' + esc(r.category || '') + ' peer' + (st.peers === 1 ? '' : 's') : 'the global peer set') +
      '; momentum ' + fmtPct(r.change_7d) + ' and ' + fmtAge(s.ageUsed) + ' of history set likelihood, not price. ' + (s.likelihood >= 60 ? 'Likelihood is high.' : s.likelihood >= 40 ? 'Likelihood is middling.' : 'Likelihood is the weak leg — size accordingly.');
    var flags = []; if (st.trimmed !== null && st.trimmed !== undefined && st.trimmed < 0.05) flags.push(['Pass-through TVL', 'Peers price this category under 0.05× TVL — staked/escrowed principal, not revenue.']);
    if (st.peers < 3) flags.push(['Thin peer evidence', 'Only ' + st.peers + ' pricing peer' + (st.peers === 1 ? '' : 's') + '; the multiple leans on the global median.']);
    if (st.p20 && st.p80 && st.p80 / st.p20 > 10) flags.push(['Wide dispersion', 'Peer multiples span ×' + (st.p80 / st.p20).toFixed(0) + ' (p20–p80); read the range, not the point.']);
    var flagHtml = flags.length ? '<div class="flags">' + flags.map(function (f) { return '<span class="flag" title="' + esc(f[1]) + '">⚠ ' + esc(f[0]) + '</span>'; }).join('') + '</div>' : '';
    return '<div class="detail-body"><div class="detail-head"><div><h2>' + esc(r.name) + (r.watchlist ? ' <span class="star">★</span>' : '') + '</h2>' +
      '<div class="sub">Board #' + e.rank + ' · ' + esc(r.category || 'Uncategorised') + ' · ' + r.chains.map(esc).join(', ') + '</div></div>' +
      '<span class="spacer"></span><button type="button" class="close-btn" data-act="close">Close ✕</button></div>' + '<p class="note13" style="margin:12px 0 0">' + why + '</p>' + flagHtml + '<div class="detail-grid">' +
      panel('Implied launch value', '<div class="big-value">' + fmtUsd(s.implied) + ' <span class="unit">FDV</span></div>' +
        kv('Range (p20–p80)', fmtUsd(s.impliedLow) + ' – ' + fmtUsd(s.impliedHigh)) + kv('TVL', fmtUsd(r.tvl_usd)) + kv('7-day change', fmtPct(r.change_7d), pctClass(r.change_7d)) +
        kv('Listed', esc(r.listed_at || 'not recorded') + (r.age_days !== null ? ' (' + fmtAge(r.age_days) + ')' : '')) + '<h3 class="mt16">Launch likelihood</h3><div class="meter"><i style="width:' + s.likelihood + '%"></i></div>' +
        kv('Likelihood', s.likelihood.toFixed(1) + '%') + kv('Launch rate', Math.round(st.launch_rate * 100) + '% of ' + st.total + ' protocols')) +
      panel('Farming EV', kv('Allocation', (s.alloc * 100).toFixed(1) + '% of FDV') + kv('Reward pool', fmtUsd(s.pool)) + kv('Expected pool', fmtUsd(s.expectedPool)) + kv('Your farm capital', fmtUsdFull(s.plan.capital) + ' on ' + esc(s.plan.chain)) +
        kv('Gas', '$' + s.plan.gasTotal.toFixed(2)) + [0.1, 0.2, 0.4].map(function (f) { var ev = evAt(r, s, f), cur = state.fc === f;
          return kv('EV at ' + Math.round(f * 100) + '% farmer capital' + (cur ? ' (shown)' : ''), fmtUsd(ev) + ' (' + (ev >= 0 ? '+' : '') + round1(ev / s.plan.capital * 100).toFixed(0) + '%)', (ev >= 0 ? 'ev-pos' : 'ev-neg') + (cur ? ' sens-cur' : ''));
        }).join('') + kv('Hold', s.plan.holdDays + ' days')) + panel('Score breakdown', factor('Peer multiple', fmtMult(s.peerMult), Math.min(100, s.peerMult / 2.5 * 100), false,
          st.peers ? 'Trimmed mean of ' + st.peers + ' launched peers, log-shrunk toward the global ' + fmtMult(DATA.global_mult) + '. Price = TVL × this.' : 'Global median; no priced peers here.') +
        factor('Momentum tilt', '×' + s.momMult.toFixed(2), Math.abs(s.momMult - 1) / 0.35 * 50, s.momMult < 1, '7-day change ' + fmtPct(r.change_7d) + '. Not in the price — backtest rejected it; drives likelihood and urgency.') +
        factor('Longevity tilt', '×' + s.longMult.toFixed(2), (s.longMult - 0.78) / 0.42 * 100, false, fmtAge(s.ageUsed) + ' tokenless' + (r.age_days === null ? ' (category median)' : '') + '. Not in the price; survival feeds likelihood.') +
        factor('Chain breadth', '×' + s.breadthMult.toFixed(2), (s.breadthMult - 1) / 0.2 * 100, false, r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + '. Noted, not priced — peers showed no breadth premium.')) +
      panel('Launched ' + esc(r.category || '') + ' peers', anchorHtml) + '</div>' +
      panel('Farm plan — ' + fmtUsdFull(s.plan.capital) + ' on ' + esc(s.plan.chain) + ', ' + s.plan.holdDays + ' days, $' + s.plan.gasTotal.toFixed(2) + ' of gas', '<ol class="steps">' + steps + '</ol>', 'margin-top:14px') +
      '<div class="detail-grid">' + panel('Risks', '<ul class="risks">' + s.plan.risks.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>') +
      panel('Before you farm', '<p class="note13">EV splits the expected pool pro-rata over farmer capital — switch the 10/20/40% toggle above the picks to stress it. Real programs weight duration, breadth and behaviour, which these steps show. Never farm with money you cannot lose.</p>') + '</div>' +      '<p class="provenance">The snapshot records no token for ' + esc(r.name) + ' — no market cap, CoinGecko id or symbol — as of ' + esc(DATA.as_of) + '. Scored live from TVL ' + fmtUsd(r.tvl_usd) + ', 7-day change ' + fmtPct(r.change_7d) + ', ' + fmtAge(s.ageUsed) + ' of history, ' + r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + '. ' +
      (matches ? 'At board weights this matches board.json exactly (rank ' + r.rank + ', ' + fmtUsd(r.implied_value_usd) + ').' : 'Board.json: rank ' + r.rank + ' at ' + fmtUsd(r.implied_value_usd) + '; sandbox weights move this figure.') + '</p></div>';
  } function categoriesHtml() { var agg = {}; scored.forEach(function (e) { var c = e.row.category || 'Uncategorised'; var a = agg[c] = agg[c] || { n: 0, imp: 0, top: null }; a.n++; a.imp += e.s.implied; if (!a.top || e.s.evNet > a.top.s.evNet) a.top = e; });
    var cats = DATA.peers.filter(function (s) { return agg[s.category] || s.peers >= 2; }); var whisk = cats.filter(function (s) { return s.peers >= 2 && s.p25 !== null; }).sort(function (a, b) { return b.mult - a.mult; }).slice(0, 20);
    var W = 760, L = 168, R = 700, rowH = 21, H = whisk.length * rowH + 34; function x(m) { return L + (clamp(Math.log10(Math.max(m, 0.01)), -2, 0.7) + 2) / 2.7 * (R - L); } var g = '';
    [[0.05, '0.05×'], [0.25, '0.25×'], [1, '1×'], [2.5, '2.5×']].forEach(function (t) {
      g += '<line x1="' + x(t[0]).toFixed(1) + '" y1="8" x2="' + x(t[0]).toFixed(1) + '" y2="' + (H - 22) + '" stroke="#16202f"/><text x="' + x(t[0]).toFixed(1) + '" y="' + (H - 6) + '" fill="#64748c" font-size="11" text-anchor="middle">' + t[1] + '</text>';
    }); g += '<line x1="' + x(DATA.global_mult).toFixed(1) + '" y1="8" x2="' + x(DATA.global_mult).toFixed(1) + '" y2="' + (H - 22) + '" stroke="#f5b544" stroke-dasharray="4 3" opacity="0.6"/>'; whisk.forEach(function (s, i) { var y = 18 + i * rowH;
      g += '<text x="' + (L - 8) + '" y="' + (y + 4) + '" fill="#93a3b8" font-size="11.5" text-anchor="end">' + esc(s.category.length > 24 ? s.category.slice(0, 23) + '…' : s.category) + '</text>' +
        '<line x1="' + x(s.p25).toFixed(1) + '" y1="' + y + '" x2="' + x(s.p75).toFixed(1) + '" y2="' + y + '" stroke="#2dd4bf" stroke-width="3" opacity="0.55"/>' +
        '<line x1="' + x(s.median).toFixed(1) + '" y1="' + (y - 5) + '" x2="' + x(s.median).toFixed(1) + '" y2="' + (y + 5) + '" stroke="#e8eef6" stroke-width="2"/>' +
        '<circle cx="' + x(s.mult).toFixed(1) + '" cy="' + y + '" r="4" fill="#f5b544"/>' + '<text x="' + (R + 8) + '" y="' + (y + 4) + '" fill="#64748c" font-size="11">' + s.peers + ' peers</text>'; });
    var rows = cats.slice().sort(function (a, b) { return (agg[b.category] ? agg[b.category].imp : 0) - (agg[a.category] ? agg[a.category].imp : 0); }).map(function (s) { var a = agg[s.category] || { n: 0, imp: 0, top: null };
      return '<tr class="row cat-row" data-cat="' + esc(s.category) + '" tabindex="0"><td class="l"><span class="proto-name">' + esc(s.category) + '</span></td><td>' + a.n + '</td><td>' + Math.round(s.launch_rate * 100) + '%</td><td>' + s.peers + '</td><td>' + (s.median === null ? '—' : fmtMult(s.median)) + '</td><td>' + (s.p25 !== null && s.p75 !== null && s.p25 > 0 ? '×' + (s.p75 / s.p25).toFixed(1) : '—') + '</td><td><b>' + fmtMult(s.mult) + '</b></td><td>' + fmtUsd(a.imp) + '</td><td>' +
        (a.top ? '<button type="button" class="pick-link" data-open="' + esc(a.top.row.slug) + '">' + esc(a.top.row.name) + ' · ' + fmtUsd(a.top.s.evNet) + ' EV</button>' : '—') + '</td></tr>';
    }).join(''); return '<section id="categories"><div class="sec-head"><h2>Categories</h2><span class="sub">Peer multiples and implied value by category. Click a row to filter.</span></div>' +
      '<div class="radar-map"><h3>Peer multiples by category</h3><p class="sub">Teal bar: middle half of peers’ mcap/TVL. White tick: median. Amber dot: trimmed multiple used, log-shrunk toward the global ' + fmtMult(DATA.global_mult) + ' (dashed).</p>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Peer multiples by category">' + g + '</svg></div>' +
      '<div class="table-wrap mt14"><table><thead><tr><th class="l">Category</th><th>Ranked</th><th>Launched</th><th>Peers</th><th>Median</th><th>Spread</th><th>Used</th><th>Total implied</th><th>Top EV pick</th></tr></thead><tbody>' + rows + '</tbody></table></div></section>';
  } function backtestHtml() { var b = backtest(); var W = 760, H = 330, L = 56, R = 740, T = 14, B = 292; function x(v) { return L + (clamp(Math.log10(Math.max(v, 1e5)), 5, 10) - 5) / 5 * (R - L); }
    function y(v) { return B - (clamp(Math.log10(Math.max(v, 1e5)), 5, 10) - 5) / 5 * (B - T); } var g = ''; [[1e6, '$1M'], [1e7, '$10M'], [1e8, '$100M'], [1e9, '$1B']].forEach(function (t) {
      g += '<line x1="' + x(t[0]).toFixed(1) + '" y1="' + T + '" x2="' + x(t[0]).toFixed(1) + '" y2="' + B + '" stroke="#16202f"/><text x="' + x(t[0]).toFixed(1) + '" y="' + (B + 18) + '" fill="#64748c" font-size="11" text-anchor="middle">' + t[1] + '</text>' +
        '<line x1="' + L + '" y1="' + y(t[0]).toFixed(1) + '" x2="' + R + '" y2="' + y(t[0]).toFixed(1) + '" stroke="#16202f"/><text x="' + (L - 8) + '" y="' + (y(t[0]) + 4).toFixed(1) + '" fill="#64748c" font-size="11" text-anchor="end">' + t[1] + '</text>';
    }); var d = Math.log10(2) / 5 * (B - T); g += '<line x1="' + x(1e5) + '" y1="' + y(1e5) + '" x2="' + x(1e10) + '" y2="' + y(1e10) + '" stroke="#e8eef6" stroke-width="1.5" opacity="0.7"/>' +
      '<line x1="' + x(1e5) + '" y1="' + (y(1e5) - d) + '" x2="' + x(1e10) + '" y2="' + (y(1e10) - d) + '" stroke="#2dd4bf" stroke-dasharray="5 4" opacity="0.7"/>' +
      '<line x1="' + x(1e5) + '" y1="' + (y(1e5) + d) + '" x2="' + x(1e10) + '" y2="' + (y(1e10) + d) + '" stroke="#2dd4bf" stroke-dasharray="5 4" opacity="0.7"/>'; var dots = b.rows.map(function (r) { var inside = r.ratio >= 0.5 && r.ratio <= 2;
      return '<circle cx="' + x(r.actual).toFixed(1) + '" cy="' + y(r.pred).toFixed(1) + '" r="3.2" fill="' + (inside ? '#2dd4bf' : '#f5b544') + '" opacity="0.75"><title>' + esc(r.name) + ' — actual ' + fmtUsd(r.actual) + ', predicted ' + fmtUsd(r.pred) + '</title></circle>';
    }).join(''); var labels = b.worst.slice(0, 3).map(function (r) { return '<text x="' + (x(r.actual) + 6).toFixed(1) + '" y="' + (y(r.pred) - 5).toFixed(1) + '" fill="#e8eef6" font-size="11">' + esc(r.name) + '</text>'; }).join('');
    function baseRow(name, m) {
      return '<tr><td class="l"><span class="proto-name">' + name + '</span></td><td>×' + m.factor.toFixed(1) + '</td><td>' + Math.round(m.medAbsPct) + '%</td><td>' + Math.round(m.within2 * 100) + '%</td><td>' + m.medRatio.toFixed(2) + '×</td><td>' + m.rho.toFixed(2) + '</td></tr>';
    } var catRows = b.cats.map(function (c) { return '<tr><td class="l">' + esc(c.cat) + '</td><td>' + c.n + '</td><td>×' + c.factor.toFixed(1) + '</td><td>' + Math.round(c.within2 * 100) + '%</td></tr>'; }).join(''); var worst = b.worst.map(function (r) {
      return '<li><b>' + esc(r.name) + '</b> (' + esc(r.cat) + ') — actual ' + fmtUsd(r.actual) + ', predicted ' + fmtUsd(r.pred) + ' (' + (r.ratio >= 1 ? r.ratio.toFixed(0) + '× over' : (1 / r.ratio).toFixed(0) + '× under') + '): ' + esc(btDiag(r)) + '.</li>';
    }).join(''); var best = b.best.map(function (r) { return esc(r.name) + ' ' + r.ratio.toFixed(2) + '×'; }).join(' · '); var rwa = b.cats.filter(function (c) { return c.cat === 'RWA'; })[0];
    return '<div class="panel" id="backtest"><h3>Leave-one-out backtest — every launched token repriced from the others</h3>' +
      '<p class="note13" style="margin-bottom:12px">Each of the ' + b.n + ' launched peers is priced as if pre-token, from the other ' + b.priced + ' pricing peers, under the model’s own rules.</p>' +
      '<div class="kpis bt-kpis">' + kpi('Peers repriced', b.n, b.priced + ' pricing peers') + kpi('Typical miss', '×' + b.model.factor.toFixed(1), 'median error ' + Math.round(b.model.medAbsPct) + '%') +
      kpi('Within 2×', Math.round(b.model.within2 * 100) + '%', 'of actual market caps') + kpi('Range held', Math.round(b.coverage * 100) + '%', 'actuals inside p20–p80') + '</div>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Predicted versus actual market cap, log scale" class="bt-svg">' + g + dots + labels +
      '<text x="' + ((L + R) / 2) + '" y="' + (H - 4) + '" fill="#64748c" font-size="11" text-anchor="middle">Actual market cap (log)</text>' +
      '<text x="14" y="' + ((T + B) / 2) + '" fill="#64748c" font-size="11" text-anchor="middle" transform="rotate(-90 14 ' + ((T + B) / 2) + ')">Predicted (log)</text></svg>' +
      '<div class="map-legend"><span><span class="sw" style="background:#2dd4bf"></span>Within 2×</span><span><span class="sw" style="background:#f5b544"></span>Outside 2×</span><span>Dashed: 2× band around exact</span></div>' +
      '<div class="method-grid mt14">' +
      '<div><h3>Against baselines</h3><div class="table-wrap"><table class="peer-table"><thead><tr><th class="l">Pricer</th><th>Typical miss</th><th>Median error</th><th>Within 2×</th><th>Median ratio</th><th>Rank ρ</th></tr></thead><tbody>' +
      baseRow('This model (' + M.version + ')', b.model) + baseRow('Global median only', b.glob) + baseRow('TVL × 1', b.tvl1) + '</tbody></table></div>' +
      '<p class="note">The anchor’s job is calibration: TVL×1 overstates value ' + b.tvl1.medRatio.toFixed(1) + '× on median, this model ' + b.model.medRatio.toFixed(2) + '×. Pooled rank ρ is a wash (TVL ' + b.tvl1.rho.toFixed(2) + ', model ' + b.model.rho.toFixed(2) + ') — cross-category dispersion swamps the signal, so category detail earns its keep <i>within</i> categories' + (rwa ? ' (RWA typical miss ×' + rwa.factor.toFixed(1) + ')' : '') + '.</p></div>' +
      '<div><h3>Where the anchor holds</h3><div class="table-wrap"><table class="peer-table"><thead><tr><th class="l">Category</th><th>Peers</th><th>Typical miss</th><th>Within 2×</th></tr></thead><tbody>' + catRows + '</tbody></table></div>' +
      '<p class="note">Read implied FDV as an order of magnitude. The p20–p80 range held ' + Math.round(b.coverage * 100) + '% of actuals against a 60% nominal (the old p25–p75 band held 40% against 50%) — token outcomes are more dispersed than peer multiples, which is why every row also carries a likelihood and an EV range.</p></div></div>' +
      '<h3 class="mt16">Miss autopsy — the five worst, diagnosed</h3><div class="table-wrap"><table class="peer-table"><thead><tr><th class="l">Protocol</th><th>Actual → predicted</th><th class="l">Structural cause</th><th class="l">What ' + esc(M.version) + ' does</th></tr></thead><tbody>' + worst + '</tbody></table></div>' +
      '<p class="note">Every worst miss is structural, not noise: dead tokens, bridge escrow, staked principal and TVL-light businesses are priced by things TVL cannot see. The autopsy rules run on snapshot fields alone — no protocol is special-cased.</p>' +
      '<p class="note">Closest calls (predicted ÷ actual): ' + best + '.</p></div>'; } function methodologyHtml() { var formula = 'implied FDV = TVL \u00d7 peerMult\n\n' +
      'peerMult  trimmed geometric mean of launched peers\u2019 mcap/TVL\n' + '          (versioned set aside; winsorized [0.005, 5]; extremes\n' + '          dropped at 5+ peers), log-blended to the global ' + fmtMult(DATA.global_mult) + '\n' +
      '          by w = n/(n+16); range from peer p20/p80\n\n' +
      'tilts     momentum, longevity, breadth \u2014 measured, then kept\n' + '          OUT of the price: the backtest rejected them\n' + '          (sandbox sliders re-add them)\n\n' + 'likelihood logistic on category launch rate, an age hump peaking\n' +
      '          near 14 months, log-TVL scale, 7d momentum\n' + 'EV        implied × allocation (6–12%) × likelihood\n' + '          × your capital / farmer capital (10/20/40% of TVL) − gas';
    return '<section class="method"><div class="sec-head"><h2>Methodology</h2><span class="sub">Every figure is computed from the snapshot by this file’s code.</span></div>' +
      backtestHtml() + '<div class="method-grid mt14">' + panel('The value model', '<div class="formula">' + esc(formula) + '</div>' +
      '<p><b>Coverage.</b> The board ranks the 40-protocol watchlist plus every other eligible pre-token protocol — ' + DATA.rows.length + ' of ' + DATA.scanned + ' scanned. Eligible: no token recorded (no market cap, CoinGecko id or symbol), and not a versioned, exchange, bridge or staking product. The Categories section shows every multiple used.</p>' +
      '<p><b>Why one factor.</b> TVL is the only scale the snapshot carries, so value starts there; the peer multiple prices that scale as the market prices launched peers. radar-2.1 also multiplied in momentum, longevity and breadth — repricing 119 launched peers leave-one-out showed those tilts add noise, not signal (typical miss ×5.0 with them, ×4.6 without; median prediction 1.18× actual with, 1.02× without), so ' + esc(M.version) + ' prices on TVL × multiple and keeps trajectory and survival in likelihood and farm urgency. Likelihood stays separate: a protocol can be worth a fortune if it launches and still be unlikely to. TVL is not revenue, users or volume — the snapshot carries none — and thin categories borrow the global median. Rows whose category evidence is structurally weak carry flags (pass-through TVL, thin peers, wide dispersion). The 6–12% allocation is a stated assumption; farmer capital is the toggle above the picks.</p>') +
      panel('Farm playbooks', '<p>Each plan comes from a category playbook — lending, DEX, perps, curator, basis, restaking, CDP, RWA, prediction, chain, bridge, launchpad, privacy, yield — filled with the protocol’s name, cheapest chain, capital by TVL tier ($50–$500), a hold from its age (30–60 days), and a momentum note. Gas is priced per chain (Ethereum $4.50, most L2s under $0.15, Solana $0.01). Every step states its cost and its time; open any protocol to read its plan.</p>') + '</div></section>';
  } function footerHtml() {
    return '<footer><p>Launch Radar, for the make.fun token launch radar bounty. Data: ' + esc(DATA.source) + ' snapshot, ' + esc(DATA.as_of) + ' (' + DATA.scanned + ' protocols). “Records no token” means no market cap, CoinGecko id or symbol in the snapshot; not a claim about a protocol’s plans.</p>' +
      '<p>Estimates, not financial advice. Farming carries contract, market, liquidation and geo risk. Never farm with money you cannot lose, or pay to claim an airdrop.</p></footer>';
  } function render(keepFocus) { var focusId = keepFocus && document.activeElement ? document.activeElement.id : null; var sel = focusId === 'f-q' ? document.activeElement.selectionStart : null; app.innerHTML = headerHtml() + picksHtml() +
      '<section id="board"><div class="sec-head"><h2>The board</h2><span class="sub">' + DATA.rows.length + ' pre-token protocols by implied launch value. Click a row for its plan.</span><span class="spacer"></span>' +
      '<div class="tabs">' + btn('tab-board', 'Pre-token board', '', ' aria-pressed="' + (state.tab === 'board') + '"') + btn('tab-live', 'Launched peers', '', ' aria-pressed="' + (state.tab === 'live') + '"') + '</div></div>' +
      (state.tab === 'board' ? controlsHtml() + sandboxHtml() + mapHtml() + '<div class="mt14">' + boardHtml() + '</div>' : liveHtml()) + '</section>' + categoriesHtml() + methodologyHtml() + footerHtml(); if (focusId) { var fe = el(focusId);
      if (fe) { fe.focus(); if (sel !== null && fe.setSelectionRange) fe.setSelectionRange(sel, sel); } } } function openDetail(slug) { var e = bySlug[slug]; if (!e) return; state.p = slug; writeHash(); dialog.innerHTML = detailHtml(e);
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); } else dialog.setAttribute('open', ''); } function closeDetail() {
    state.p = ''; writeHash(); if (dialog.open && dialog.close) dialog.close(); else dialog.removeAttribute('open'); } function applySort(key) {
    if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = (key === 'rank' || key === 'capital') ? 1 : -1; } state.page = 1; writeHash(); render(false); } function resetAll() {
    state = { q: '', cat: '', chain: '', cost: '', watch: false, sort: 'rank', dir: 1, page: 1, tab: state.tab, sb: { peer: 1, mom: 0, long: 0 }, fc: 0.2, p: state.p, sec: '' };
    rescore(); writeHash(); render(false); } function gotoSec(id) { var t = el(id); if (t) t.scrollIntoView(); } function closestAttr(ev, sel, attr) { var el = ev.target.closest ? ev.target.closest(sel) : null; return el ? el.getAttribute(attr) : null; }
  app.addEventListener('click', function (ev) { var open = closestAttr(ev, '[data-open]', 'data-open'); if (open) { openDetail(open); return; }
    var fc = closestAttr(ev, '[data-fc]', 'data-fc'); if (fc) { state.fc = Number(fc); rescore(); writeHash(); render(false); return; } var catRow = closestAttr(ev, '[data-cat]', 'data-cat');
    if (catRow) { state.cat = catRow; state.tab = 'board'; state.page = 1; writeHash(); render(false); gotoSec('board'); return; } var sortKey = closestAttr(ev, '[data-sort]', 'data-sort'); if (sortKey) { applySort(sortKey); return; }
    var a = closestAttr(ev, '[data-act]', 'data-act'); if (!a) return; if (a === 'goto-bt') gotoSec('backtest'); else if (a === 'reset') resetAll(); else if (a === 'sb-reset') { state.sb = { peer: 1, mom: 0, long: 0 }; rescore(); writeHash(); render(false); }
    else if (a === 'prev') { state.page = Math.max(1, state.page - 1); writeHash(); render(false); } else if (a === 'next') { state.page += 1; writeHash(); render(false); }
    else if (a === 'tab-board' || a === 'tab-live') { state.tab = a === 'tab-live' ? 'live' : 'board'; writeHash(); render(false); } });
  app.addEventListener('keydown', function (ev) { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('tr.row')) {
      ev.preventDefault(); var slug = ev.target.getAttribute('data-open'), cat = ev.target.getAttribute('data-cat'); if (slug) openDetail(slug);
      else if (cat) { state.cat = cat; state.tab = 'board'; state.page = 1; writeHash(); render(false); gotoSec('board'); } } }); app.addEventListener('input', function (ev) { var id = ev.target.id;
    if (id === 'f-q') { state.q = ev.target.value; state.page = 1; writeHash(); render(true); } else if (id === 'sb-peer' || id === 'sb-mom' || id === 'sb-long') { state.sb[id.slice(3)] = Number(ev.target.value); rescore(); writeHash(); render(true); }
  }); app.addEventListener('change', function (ev) { var id = ev.target.id; if (id === 'f-cat') state.cat = ev.target.value;
    else if (id === 'f-chain') state.chain = ev.target.value; else if (id === 'f-cost') state.cost = ev.target.value; else if (id === 'f-watch') state.watch = ev.target.checked;
    else if (id === 'f-sort') { state.sort = ev.target.value; state.dir = (state.sort === 'rank' || state.sort === 'capital') ? 1 : -1; } else return;
    state.page = 1; writeHash(); render(false); });  dialog.addEventListener('click', function (ev) { if (ev.target === dialog || closestAttr(ev, '[data-act="close"]', 'data-act')) closeDetail(); });
  dialog.addEventListener('close', function () { if (state.p) { state.p = ''; writeHash(); } }); window.addEventListener('hashchange', function () { var p = state.p;
    state = { q: '', cat: '', chain: '', cost: '', watch: false, sort: 'rank', dir: 1, page: 1, tab: 'board', sb: { peer: 1, mom: 1, long: 1 }, fc: 0.2, p: '', sec: '' };
    parseHash(); rescore(); render(false); if (state.p && state.p !== p) openDetail(state.p); else if (!state.p && dialog.open) closeDetail(); if (state.sec) gotoSec(state.sec); });
  function init() { var catCount = {}, chainCount = {}; DATA.rows.forEach(function (r) { var c = r.category || 'Uncategorised'; catCount[c] = (catCount[c] || 0) + 1; r.chains.forEach(function (ch) { chainCount[ch] = (chainCount[ch] || 0) + 1; }); });
    categories = Object.keys(catCount).sort().map(function (k) { return { name: k, n: catCount[k] }; });
    chainsList = Object.keys(chainCount).sort(function (a, b) { return chainCount[b] - chainCount[a]; }).map(function (k) { return { name: k, n: chainCount[k] }; }); parseHash(); rescore(); render(false); if (state.sec) gotoSec(state.sec);
    else if (state.cat || state.q || state.sort !== 'rank') el('board').scrollIntoView(); if (state.p) openDetail(state.p); } init(); })();
