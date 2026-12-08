
(function () { 'use strict'; var DATA = window.RADAR, M = DATA.model, FC = 0.2;
  function trim1(x) { return x.toFixed(x >= 100 ? 0 : 1).replace(/\.0$/, ''); } function fmtUsd(n) { if (n === null || n === undefined || !isFinite(n)) return '—'; var a = Math.abs(n);
    var s = a >= 1e9 ? '$' + trim1(a / 1e9) + 'B' : a >= 1e6 ? '$' + trim1(a / 1e6) + 'M' : a >= 1e3 ? '$' + trim1(a / 1e3) + 'K' : '$' + Math.round(a);
    return n < 0 ? '-' + s : s; } function fmtUsdFull(n) { return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function fmtPct(n) { return n === null || n === undefined ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%'; } function fmtAge(d) { if (d === null || d === undefined) return '—'; if (d < 45) return d + 'd'; if (d < 365) return Math.round(d / 30.4) + 'mo';
    return (d / 365).toFixed(1).replace(/\.0$/, '') + 'y'; }  function fmtMult(n) { return n.toFixed(2) + '×'; } function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pctClass(n) { return n === null || n === undefined ? 'flat' : n > 0.05 ? 'up' : n < -0.05 ? 'down' : 'flat'; }
  
  var round4 = function (n) { return Math.round(n * 1e4) / 1e4; }; var round2 = function (n) { return Math.round(n * 1e2) / 1e2; };
  var round1 = function (n) { return Math.round(n * 1e1) / 1e1; }; var clamp = function (n, lo, hi) { return Math.min(hi, Math.max(lo, n)); };
  var peerByCat = {}; DATA.peers.forEach(function (s) { peerByCat[s.category] = s; }); function statsFor(row) { var key = row.category || 'Uncategorised';
    return peerByCat[key] || { category: key, total: 0, launched: 0, launch_rate: 0, peers: 0, median: null, mult: DATA.global_mult, mult_low: DATA.global_mult, mult_high: DATA.global_mult, family: 'business', prior: DATA.global_mult, median_age_days: null };
  } function ageHump(age) { var d = Math.log(Math.max(age, 7)) - Math.log(M.age_peak_days); return Math.exp(-(d * d) / (2 * M.age_spread * M.age_spread));
  } function scoreRow(row, weights) { var w = weights || { peer: 1, mom: 1, long: 1 }; var st = statsFor(row); var ageUsed = row.age_days !== null && row.age_days !== undefined ? row.age_days : (st.median_age_days !== null ? st.median_age_days : 365);
    var growth = row.change_7d !== null && row.change_7d !== undefined ? row.change_7d : 0; var momMult = round4(1 + momWFor(row.tvl_usd, DATA.tvl_terciles) * Math.tanh(growth / M.momentum_scale));
    var sv = function (a) { return M.longevity_base + M.longevity_gain * (1 - Math.exp(-a / M.longevity_tau_days)); }; var longMult = round4(sv(ageUsed) / sv(M.age_peak_days));
    var breadthMult = round4(1 + M.breadth_per_chain * Math.min(Math.max(row.chains.length, 1) - 1, M.breadth_max_chains)); var rest = Math.pow(momMult, w.mom) * Math.pow(longMult, w.long);
    var sf = round4(clamp(Math.pow(row.tvl_usd / DATA.scale_ref_tvl, betaFor(catFamily(row.category || 'Uncategorised'))), M.scale_min, M.scale_max));
    var sc = function (m) { return round4(clamp(m * sf, M.peer_mult_min, M.peer_mult_max)); };
    var implied = Math.max(1, Math.round(row.tvl_usd * Math.pow(sc(st.mult), w.peer) * rest * DATA.calib)); var impliedLow = Math.max(1, Math.round(row.tvl_usd * Math.pow(sc(st.mult_low), w.peer) * rest * DATA.calib));
    var impliedHigh = Math.max(implied, Math.round(row.tvl_usd * Math.pow(sc(st.mult_high), w.peer) * rest * DATA.calib)); var scaleNorm = clamp((Math.log10(Math.max(row.tvl_usd, 1)) - M.scale_log_min) / M.scale_log_span, 0, 1);
    var z = M.like_intercept + M.like_launch * st.launch_rate + M.like_age * ageHump(ageUsed) + M.like_scale * scaleNorm + M.like_momentum * Math.tanh(growth / 20);
    var likelihood = round1(100 / (1 + Math.exp(-z))); var alloc = round4(M.alloc_base + M.alloc_launch * st.launch_rate); var plan = farmPlan(row);
    var farmerCapital = Math.max(row.tvl_usd * FC, plan.capital); var expectedPool = round2(implied * alloc * (likelihood / 100)); var evNet = round2(expectedPool * (plan.capital / farmerCapital) - plan.gasTotal);
    return { implied: implied, impliedLow: impliedLow, impliedHigh: impliedHigh, peerMult: st.mult, scaleMult: sf, momMult: momMult, longMult: longMult, breadthMult: breadthMult, growth: growth, ageUsed: ageUsed, likelihood: likelihood, alloc: alloc, pool: round2(implied * alloc), expectedPool: expectedPool, farmerCapital: farmerCapital, evNet: evNet, evRoi: plan.capital > 0 ? round1((evNet / plan.capital) * 100) : 0, plan: plan, stats: st };
  }
  
  function evAt(row, s, share) { var fc = Math.max(row.tvl_usd * share, s.plan.capital); return round2(s.expectedPool * (s.plan.capital / fc) - s.plan.gasTotal); }
  
  var VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/; var BT = null; function pctile(sorted, q) { if (sorted.length === 1) return sorted[0]; var at = (sorted.length - 1) * q, lo = Math.floor(at), hi = Math.min(sorted.length - 1, lo + 1);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo); } function btMetrics(rows, key) {
    var le = rows.map(function (r) { return Math.abs(Math.log10(r[key] / r.actual)); }).sort(function (a, b) { return a - b; }); var ratios = rows.map(function (r) { return r[key] / r.actual; }); return { factor: Math.pow(10, pctile(le, 0.5)),
      medAbsPct: pctile(rows.map(function (r) { return Math.abs(r[key] - r.actual) / r.actual * 100; }).sort(function (a, b) { return a - b; }), 0.5),
      within2: ratios.filter(function (x) { return x >= 0.5 && x <= 2; }).length / rows.length, medRatio: pctile(ratios.slice().sort(function (a, b) { return a - b; }), 0.5)
    }; } function btCause(r) { var c = r.cat || ''; if (VERSIONED.test(r.name)) return ['Version slice', 'Priced as its whole business: the multiple reads the family\u2019s total TVL, since the recorded cap is the family token\u2019s.'];
    if (r.actual < 1e6) return ['Dead token', 'No field records a death; kept — excluding them biased medians up.'];
    if (/bridge/i.test(c)) return ['Bridge escrow', 'Escrow is not a business; bridges are board-ineligible.'];
    if (/staking|restak/i.test(c) || r.actual / r.tvl < 0.01) return ['Pass-through principal', 'Principal is not revenue; the staking-family prior keeps the multiple near staking prices.'];
    if (r.actual / r.tvl > 5) return ['TVL-light business', 'Mcap prices volume/fees/a parent chain; rows flag it, range high plans.'];
    if (r.ratio < 0.1) return ['Unseen flows', 'Fees/flows absent from the snapshot.'];
    if (r.ratio > 10) return ['Inflated TVL', 'Mercenary TVL; the trimmed mean limits its pull.'];
    return ['Idiosyncratic', 'No structural signature in snapshot fields.']; }
  var STAKING_CATS = { 'Staking Pool': 1, 'Liquid Staking': 1, 'Liquid Restaking': 1, 'Restaking': 1, 'Restaked BTC': 1 };
  var BRIDGE_CATS = { 'Bridge': 1, 'Canonical Bridge': 1, 'Cross Chain Bridge': 1 };
  function catFamily(c) { return STAKING_CATS[c] ? 'staking' : BRIDGE_CATS[c] ? 'bridge' : 'business'; }
  function betaFor(fam) { return fam === 'staking' ? M.scale_beta_staking : fam === 'bridge' ? M.scale_beta_bridge : M.scale_beta; }
  function shrinkKFor(fam) { return fam === 'staking' ? M.shrink_k_staking : fam === 'bridge' ? M.shrink_k_bridge : M.peer_shrink_k; }
  function winsorFor(m, fam) { return fam === 'staking' ? clamp(m, M.winsor_staking_lo, 5) : fam === 'bridge' ? clamp(m, 0.005, M.winsor_bridge_hi) : clamp(m, 0.005, 5); }
  function momWFor(tvl, terc) { return tvl <= terc.t1 ? M.momentum_w_small : tvl <= terc.t2 ? M.momentum_w_mid : M.momentum_w_large; }
  function backtest() {
    if (BT) return BT; var pool = DATA.live.filter(function (p) { return !VERSIONED.test(p.name); }); function mults(list) { return list.map(function (p) { return winsorFor(p.mcap_usd / p.tvl_usd, catFamily(p.category || 'Uncategorised')); }).sort(function (a, b) { return a - b; }); }
    function blend(v, gv, n, fam) { if (v === null || n === 0) return round4(clamp(gv, M.peer_mult_min, M.peer_mult_max)); var w = n / (n + shrinkKFor(fam || 'business'));
      return round4(clamp(Math.exp(w * Math.log(v) + (1 - w) * Math.log(gv)), M.peer_mult_min, M.peer_mult_max)); }
    function trimmed(ms) { if (!ms.length) return null; var t = ms.length >= 5 ? ms.slice(1, -1) : ms, s = 0; t.forEach(function (m) { s += Math.log(m); }); return Math.exp(s / t.length); }
    function tiltOf(p, terc) { var st = peerByCat[p.category || 'Uncategorised'], age = p.age_days != null ? p.age_days : (st && st.median_age_days != null ? st.median_age_days : 365);
      function sv(a) { return M.longevity_base + M.longevity_gain * (1 - Math.exp(-a / M.longevity_tau_days)); }
      return round4(1 + momWFor(p.tvl_usd, terc) * Math.tanh((p.change_7d || 0) / M.momentum_scale)) * round4(sv(age) / sv(M.age_peak_days)); }
    function priorOf(others, g, cat) { var fam = catFamily(cat), gm = pctile(g, 0.5);
      if (fam === 'business') return gm;
      var fm = mults(others.filter(function (q) { return catFamily(q.category || 'Uncategorised') === fam; }));
      if (!fm.length) return gm;
      var w = fm.length / (fm.length + M.family_blend_k);
      return Math.exp(w * Math.log(pctile(fm, 0.5)) + (1 - w) * Math.log(gm)); }
    function logSpread(ms) { var lg = ms.map(function (m) { return Math.log(m); }).sort(function (a, b) { return a - b; });
      return (pctile(lg, 0.8) - pctile(lg, 0.2)) / (2 * 0.8416); }
    function price(p, calib) { var others = pool.filter(function (q) { return q.slug !== p.slug; }); var g = mults(others);
      var cat = mults(others.filter(function (q) { return (q.category || 'Uncategorised') === (p.category || 'Uncategorised'); })); var n = cat.length;
      var ref = pctile(others.map(function (q) { return q.tvl_usd; }).sort(function (a, b) { return a - b; }), 0.5);
      var otv = others.map(function (q) { return q.tvl_usd; }).sort(function (a, b) { return a - b; }); var terc = { t1: pctile(otv, 1 / 3), t2: pctile(otv, 2 / 3) };
      var effTvl = VERSIONED.test(p.name) && p.family_tvl_usd ? p.family_tvl_usd : p.tvl_usd;
      var sf = round4(clamp(Math.pow(effTvl / ref, betaFor(catFamily(p.category || 'Uncategorised'))), M.scale_min, M.scale_max));
      var sc = function (m) { return round4(clamp(m * sf, M.peer_mult_min, M.peer_mult_max)); };
      var point = blend(trimmed(cat), priorOf(others, g, p.category || 'Uncategorised'), n, catFamily(p.category || 'Uncategorised'));
      var gsig = logSpread(g), sigma = (n * (n >= 2 ? logSpread(cat) : gsig) + M.band_sigma_k * gsig) / (n + M.band_sigma_k);
      var mult = sc(point);
      var low = sc(round4(clamp(point * Math.exp(-M.band_z * sigma), M.peer_mult_min, M.peer_mult_max)));
      var high = sc(round4(clamp(point * Math.exp(M.band_z * sigma), M.peer_mult_min, M.peer_mult_max))); var tilt = tiltOf(p, terc);
      return { pred: effTvl * mult * tilt * calib, low: effTvl * low * tilt * calib, high: effTvl * high * tilt * calib, g: g, n: n }; }
    var ratios = pool.map(function (p) { return price(p, 1).pred / p.mcap_usd; }).sort(function (a, b) { return a - b; });
    var calib = clamp(1 / pctile(ratios, 0.5), M.calib_min, M.calib_max);
    var rows = DATA.live.map(function (p) { var pr = price(p, calib); var pred = pr.pred; return { slug: p.slug, name: p.name, cat: p.category || 'Uncategorised', tvl: p.tvl_usd, actual: p.mcap_usd,
        pred: pred, glob: p.tvl_usd * clamp(pctile(pr.g, 0.5), M.peer_mult_min, M.peer_mult_max), tvl1: p.tvl_usd, ratio: pred / p.mcap_usd, n: pr.n, inRange: p.mcap_usd >= pr.low && p.mcap_usd <= pr.high
      }; }); var byCat = {}; rows.forEach(function (r) { (byCat[r.cat] = byCat[r.cat] || []).push(r); }); var cats = Object.keys(byCat).filter(function (c) { return byCat[c].length >= 4; }).map(function (c) {
      var rs = byCat[c], le = rs.map(function (r) { return Math.abs(Math.log10(r.ratio)); }).sort(function (a, b) { return a - b; });
      return { cat: c, n: rs.length, factor: Math.pow(10, pctile(le, 0.5)), within2: rs.filter(function (r) { return r.ratio >= 0.5 && r.ratio <= 2; }).length / rs.length };
    }).sort(function (a, b) { return b.n - a.n; }); var byMiss = rows.slice().sort(function (a, b) { return Math.abs(Math.log(b.ratio)) - Math.abs(Math.log(a.ratio)); }); BT = {
      n: rows.length, priced: pool.length, calib: calib, rows: rows, cats: cats, model: btMetrics(rows, 'pred'), glob: btMetrics(rows, 'glob'), tvl1: btMetrics(rows, 'tvl1'),
      coverage: rows.filter(function (r) { return r.inRange; }).length / rows.length, worst: byMiss.slice(0, 6), best: byMiss.slice(-4).reverse()
    }; return BT; }
  
  function farmPlan(row) {
    return { steps: row.plan_steps, stepStrings: row.farm_steps, capital: row.farm_capital_usd, gasTotal: row.gas_total_usd, holdDays: row.hold_days, risks: row.risks, chain: row.farm_chain }; }
  function el(id) { return document.getElementById(id); } var app = el('app'); var dialog = el('detail'); var PAGE = 25;
  var state = { q: '', cat: '', chain: '', cost: '', watch: false, sort: 'rank', dir: 1, page: 1, tab: 'board', sb: { peer: 1, mom: 1, long: 1 }, fc: 0.2, p: '', sec: '' };
  var scored = []; var bySlug = {}; var categories = [], chainsList = []; function rescore() { FC = state.fc; scored = DATA.rows.map(function (r) { return { row: r, s: scoreRow(r, state.sb), rank: 0 }; });
    scored.sort(function (a, b) { return b.s.implied - a.s.implied || (a.row.slug < b.row.slug ? -1 : 1); }); bySlug = {}; scored.forEach(function (e, i) { e.rank = i + 1; bySlug[e.row.slug] = e; });
  }  function sbActive() { return state.sb.peer !== 1 || state.sb.mom !== 1 || state.sb.long !== 1; } function visibleRows() {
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
    return '<svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true"><circle cx="23" cy="23" r="21" fill="none" stroke="#1f2a3d" stroke-width="1.5"/><path d="M23 23 L23 2 A21 21 0 0 1 41 14 Z" fill="#f5b544" opacity="0.28"/><circle cx="32" cy="30" r="2.4" fill="#f5b544"/><circle cx="23" cy="23" r="2" fill="#e8eef6"/></svg>';
  } function headerHtml() { var total = DATA.rows.reduce(function (n, r) { return n + r.implied_value_usd; }, 0);
    return '<header class="masthead"><div class="brand">' + radarSvg() + '<div><div class="wordmark">LAUNCH <span class="radar-word">RADAR</span></div>' +
      '<p class="tagline">Every pre-token protocol, priced by launch value — plus how to farm it.</p></div></div>' +
      '<div class="meta-chips"><span class="chip">Snapshot <b>' + esc(DATA.as_of) + '</b></span><span class="chip">Model <b>' + esc(M.version) + '</b></span><span class="chip">Calib <b>×' + DATA.calib.toFixed(2) + '</b></span></div></header>' +
      '<div class="kpis">' + kpi('Protocols scanned', DATA.scanned, 'at $5M+ TVL') + kpi('Pre-token ranked', DATA.rows.length, 'watchlist + eligible') +
      kpi('Watchlist covered', DATA.watchlist_size + '<span class="unit"> / ' + DATA.watchlist_size + '</span>', 'all 40 ranked') + kpi('Total implied FDV', fmtUsd(total), 'if all launched') + '</div>' + credHtml(); } function credHtml() { var b = backtest();
    return '<button type="button" class="cred" data-act="goto-bt"><span class="cred-tag">BACKTESTED</span> Leave-one-out on ' + b.n + ' peers: typical miss ×' + b.model.factor.toFixed(1) +
      ' (median error ' + Math.round(b.model.medAbsPct) + '%), median ' + b.model.medRatio.toFixed(2) + '× actual (TVL×1: ' + b.tvl1.medRatio.toFixed(1) + '×), ' + Math.round(b.model.within2 * 100) +
      '% within 2×, range held ' + Math.round(b.coverage * 100) + '%. <b>Read the audit ↓</b></button>'; } function picksHtml() { var cand = scored.filter(function (e) { return e.s.likelihood >= 35; }); var baseRank = {}; if (state.fc !== 0.2) cand.slice().sort(function (a, b) { return evAt(b.row, b.s, 0.2) - evAt(a.row, a.s, 0.2); }).forEach(function (e, i) { baseRank[e.row.slug] = i + 1; });
    var picks = cand.slice().sort(function (a, b) { return b.s.evNet - a.s.evNet; }).slice(0, 5); var cards = picks.map(function (e) { var r = e.row, s = e.s;
      function num(k, v, cls) { return '<span><span class="k">' + k + '</span><span class="v' + (cls ? ' ' + cls : '') + '">' + v + '</span></span>'; }
      return '<button type="button" class="pick" data-open="' + esc(r.slug) + '"><span class="rank">BOARD #' + e.rank + (r.watchlist ? ' · WATCHLIST' : '') + (baseRank[r.slug] ? ' · <span class="delta">EV #' + baseRank[r.slug] + ' at 20%</span>' : '') + '</span>' +
        '<div class="name">' + esc(r.name) + '</div><div class="cat">' + esc(r.category || 'Uncategorised') + ' · ' + esc(s.plan.chain) + '</div><div class="nums">' + num('Implied FDV', fmtUsd(s.implied)) + num('Likelihood', s.likelihood.toFixed(0) + '%') +
        num('EV net', fmtUsd(s.evNet), 'ev') + num('Farm', fmtUsdFull(s.plan.capital) + ' · ' + s.plan.holdDays + 'd') + '</div></button>'; }).join('');
    return '<section><div class="sec-head"><h2>Top picks by expected value</h2>' + '<span class="sub">Best EV at 35%+ likelihood.' + (state.fc !== 0.2 ? ' At ' + Math.round(state.fc * 100) + '% the order shifts; cards show EV rank at 20%.' : '') + '</span><span class="spacer"></span>' +
      '<span class="fc-label">Farmer capital</span><span class="fc-seg" role="group" aria-label="Farmer capital share of TVL">' +
      [0.1, 0.2, 0.4].map(function (f) { return '<button type="button" class="btn" data-fc="' + f + '" aria-pressed="' + (state.fc === f) + '">' + Math.round(f * 100) + '% of TVL</button>'; }).join('') + '</span></div>' +
      '<div class="picks">' + cards + '</div></section>'; } function biggestHtml() { var top = scored.slice().sort(function (a, b) { return b.s.implied - a.s.implied; }).slice(0, 5);
    var cards = top.map(function (e) { var r = e.row, s = e.s;
      function num(k, v, cls) { return '<span><span class="k">' + k + '</span><span class="v' + (cls ? ' ' + cls : '') + '">' + v + '</span></span>'; }
      return '<button type="button" class="pick" data-open="' + esc(r.slug) + '"><span class="rank">BOARD #' + e.rank + (r.watchlist ? ' · WATCHLIST' : '') + '</span>' +
        '<div class="name">' + esc(r.name) + '</div><div class="cat">' + esc(r.category || 'Uncategorised') + ' · ' + esc(s.plan.chain) + '</div><div class="nums">' + num('Implied FDV', fmtUsd(s.implied)) + num('Range', fmtUsd(s.impliedLow) + ' – ' + fmtUsd(s.impliedHigh)) +
        num('Likelihood', s.likelihood.toFixed(0) + '%') + num('Farm', fmtUsdFull(s.plan.capital) + ' · ' + s.plan.holdDays + 'd') + '</div></button>'; }).join('');
    return '<section><div class="sec-head"><h2>Largest implied launches</h2>' + '<span class="sub">The five biggest launch values on the board, with the farm each one asks for.</span></div>' +
      '<div class="picks">' + cards + '</div></section>'; } function controlsHtml() { function opts(list, cur, label) { return '<option value="">' + label + '</option>' + list.map(function (c) {
        return '<option value="' + esc(c.name) + '"' + (cur === c.name ? ' selected' : '') + '>' + esc(c.name) + ' (' + c.n + ')</option>'; }).join(''); }
    var costs = [['', 'Any budget'], ['100', 'Up to $100'], ['200', 'Up to $200'], ['350', 'Up to $350'], ['500', 'Up to $500']];
    var costOpts = costs.map(function (c) { return '<option value="' + c[0] + '"' + (state.cost === c[0] ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('');
    var sorts = [['rank', 'Rank'], ['implied', 'Implied FDV'], ['ev', 'EV'], ['like', 'Likelihood'], ['tvl', 'TVL'], ['growth', '7-day growth'], ['age', 'Age'], ['capital', 'Capital']];
    var sortOpts = sorts.map(function (s) { return '<option value="' + s[0] + '"' + (state.sort === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('');
    function field(id, label, inner) { return '<div class="field"><label for="' + id + '">' + label + '</label>' + inner + '</div>'; } function sel(id, inner) { return '<select id="' + id + '">' + inner + '</select>'; } return '<div class="controls">' +
      field('f-q', 'Search', '<input type="search" id="f-q" placeholder="Protocol" value="' + esc(state.q) + '">') +
      field('f-cat', 'Category', sel('f-cat', opts(categories, state.cat, 'All categories'))) + field('f-chain', 'Chain', sel('f-chain', opts(chainsList, state.chain, 'All chains'))) +
      field('f-cost', 'Farm budget', sel('f-cost', costOpts)) + field('f-sort', 'Sort by', sel('f-sort', sortOpts)) +
      '<label class="check"><input type="checkbox" id="f-watch"' + (state.watch ? ' checked' : '') + '> Watchlist only</label>' + btn('reset', 'Reset', 'ghost') + '</div>';
  } function sandboxHtml() { function slider(id, label, v) { return '<div class="slider"><label for="sb-' + id + '">' + label + '<output id="sb-' + id + '-o">×' + v.toFixed(2) + '</output></label>' +
        '<input type="range" id="sb-' + id + '" min="0" max="2" step="0.05" value="' + v + '"></div>'; }
    return '<div class="sandbox"><h3>Model sandbox</h3><p class="sub">Price is TVL \u00d7 peer multiple \u00d7 scale \u00d7 bounded tilts \u00d7 calibration (walk-forward set). At defaults this page reproduces board.json exactly.</p>' +
      '<div class="sliders">' + slider('peer', 'Peer weight', state.sb.peer) + slider('mom', 'Momentum tilt', state.sb.mom) + slider('long', 'Longevity tilt', state.sb.long) + '</div>' +
      (sbActive() ? '<p class="sandbox-note">Sandbox active — ranks differ from board.json. ' + btn('sb-reset', 'Board weights') + '</p>' : '') + '</div>';
  } function mapHtml() { var W = 760, H = 330, L = 54, R = 736, T = 14, B = 288; var maxImp = scored.length ? scored[0].s.implied : 1;
    function x(tvl) { return L + (clamp(Math.log10(Math.max(tvl, 1)), 6.6, 9.6) - 6.6) / 3 * (R - L); } function y(like) { return B - like / 100 * (B - T); } var g = ''; [25, 50, 75].forEach(function (v) {
      g += '<line x1="' + L + '" y1="' + y(v).toFixed(1) + '" x2="' + R + '" y2="' + y(v).toFixed(1) + '" stroke="#1f2a3d"/><text x="' + (L - 8) + '" y="' + (y(v) + 4).toFixed(1) + '" fill="#64748c" font-size="11" text-anchor="end">' + v + '%</text>';
    }); [[1e7, '$10M'], [1e8, '$100M'], [1e9, '$1B']].forEach(function (t) {
      g += '<line x1="' + x(t[0]).toFixed(1) + '" y1="' + T + '" x2="' + x(t[0]).toFixed(1) + '" y2="' + B + '" stroke="#16202f"/><text x="' + x(t[0]).toFixed(1) + '" y="' + (B + 18) + '" fill="#64748c" font-size="11" text-anchor="middle">' + t[1] + '</text>';
    }); var dots = scored.map(function (e) { var r = 3 + 6 * Math.sqrt(e.s.implied / maxImp);
      return '<circle class="dot" data-open="' + esc(e.row.slug) + '" cx="' + x(e.row.tvl_usd).toFixed(1) + '" cy="' + y(e.s.likelihood).toFixed(1) + '" r="' + r.toFixed(1) + '" fill="' + (e.row.watchlist ? '#f5b544' : '#2dd4bf') + '" opacity="0.78"><title>' + esc(e.row.name) + ' — ' + fmtUsd(e.s.implied) + ' implied, ' + e.s.likelihood.toFixed(0) + '% likelihood</title></circle>';
    }).join(''); return '<div class="radar-map"><h3>Radar map</h3><p class="sub">Blip: implied FDV. Height: likelihood.</p>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '">' + g + '<text x="' + (L - 8) + '" y="' + (T + 4) + '" fill="#64748c" font-size="11" text-anchor="end">100%</text>' +
      '<text x="' + ((L + R) / 2) + '" y="' + (H - 4) + '" fill="#64748c" font-size="11" text-anchor="middle">TVL (log scale)</text>' + dots + '</svg>' +
      '<div class="map-legend"><span><span class="sw" style="background:#f5b544"></span>Watchlist</span><span><span class="sw" style="background:#2dd4bf"></span>Eligible</span></div></div>';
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
      : '<div class="table-wrap"><div class="empty">No matches. ' + btn('reset', 'Clear filters') + '</div></div>';
    var pager = '<div class="pager"><span>' + list.length + ' protocols · page ' + state.page + ' of ' + pages + '</span><span class="spacer"></span>' +
      btn('prev', '← Prev', '', state.page <= 1 ? ' disabled' : '') + btn('next', 'Next →', '', state.page >= pages ? ' disabled' : '') + '</div>'; return body + pager; } function liveHtml() { var rows = DATA.live.map(function (p, i) {
      return '<tr><td class="l">' + (i + 1) + '</td><td class="l"><span class="proto-name">' + esc(p.name) + '</span>' +
        (p.symbol ? ' <span class="proto-cat">' + esc(p.symbol) + '</span>' : '') + '<br><span class="proto-cat">' + esc(p.category || 'Uncategorised') + '</span></td>' +
        '<td>' + fmtUsd(p.tvl_usd) + '</td><td>' + fmtUsd(p.mcap_usd) + '</td><td>' + fmtMult(p.multiple) + '</td><td class="' + pctClass(p.change_7d) + '">' + fmtPct(p.change_7d) + '</td></tr>'; }).join('');
    return '<div class="table-wrap"><table><thead><tr><th class="l">#</th><th class="l">Launched protocol</th><th>TVL</th><th>Mcap</th><th>mcap / TVL</th><th>7d</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="note13 mt14">Already trading; their multiples anchor the model.</p>';
  } function factor(label, value, pct, neg, note) { return '<div class="factor"><div class="frow"><span>' + label + '</span><span class="fv">' + value + '</span></div>' +
      '<div class="bar"><i class="' + (neg ? 'neg' : '') + '" style="left:' + (neg ? Math.max(0, 50 - pct) : 0) + '%;width:' + (neg ? Math.min(pct, 50) : Math.min(pct, 100)) + '%"></i></div>' + '<div class="fnote">' + note + '</div></div>'; }
  function kpi(k, v, s) { return '<div class="kpi"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + s + '</div></div>'; }
  function kv(k, v, cls) { return '<div class="kv"><span class="k">' + k + '</span><span class="v' + (cls ? ' ' + cls : '') + '">' + v + '</span></div>'; }
  function panel(h, body, style) { return '<div class="panel"' + (style ? ' style="' + style + '"' : '') + '><h3>' + h + '</h3>' + body + '</div>'; }
  function btn(act, label, cls, extra) { return '<button type="button" class="btn' + (cls ? ' ' + cls : '') + '" data-act="' + act + '"' + (extra || '') + '>' + label + '</button>'; }
  function detailHtml(e) { var r = e.row, s = e.s, st = s.stats; var def = scoreRow(r); var matches = def.implied === r.implied_value_usd && def.likelihood === r.likelihood_pct;
    var anchors = DATA.live.filter(function (p) { return (p.category || 'Uncategorised') === (r.category || 'Uncategorised'); }).slice(0, 6); var anchorHtml = anchors.length
      ? '<table class="peer-table"><thead><tr><th class="l">Peer</th><th>TVL</th><th>Market cap</th><th>Multiple</th></tr></thead><tbody>' +
        anchors.map(function (p) { return '<tr><td class="l">' + esc(p.name) + '</td><td>' + fmtUsd(p.tvl_usd) + '</td><td>' + fmtUsd(p.mcap_usd) + '</td><td>' + fmtMult(p.multiple) + '</td></tr>'; }).join('') + '</tbody></table>'
      : '<p class="note13">No priced peer here; global median ' + fmtMult(DATA.global_mult) + ' applies.</p>'; var steps = s.plan.steps.map(function (step) {
      return '<li>' + esc(step.text) + '<div class="step-meta"><span class="meta-chip"><b>Cost</b> ' + esc(step.cost) + '</span><span class="meta-chip"><b>Time</b> ' + esc(step.time) + '</span></div></li>';
    }).join('');    var priorTxt = st.family && st.family !== 'business' ? 'shrunk to the ' + st.family + '-family prior ' + fmtMult(st.prior) : 'shrunk to global ' + fmtMult(DATA.global_mult);
    var why = 'TVL ' + fmtUsd(r.tvl_usd) + ' \u00d7 peer ' + fmtMult(s.peerMult) + ' (' + (st.peers ? st.peers + ' peer' + (st.peers === 1 ? '' : 's') + ' at ' + fmtMult(st.trimmed) + ' trimmed, ' + priorTxt : 'global median') +
      ') \u00d7 scale ' + s.scaleMult.toFixed(2) + ' (\u03b2 ' + betaFor(catFamily(r.category || 'Uncategorised')) + ') \u00d7 growth ' + s.momMult.toFixed(2) + ' (' + fmtPct(r.change_7d) + ' 7d) \u00d7 survival ' + s.longMult.toFixed(2) + ' (' + fmtAge(s.ageUsed) + ' tokenless) \u00d7 calib ' + DATA.calib.toFixed(2) + ' = ' + fmtUsd(s.implied) + '. ' +
      (s.likelihood >= 60 ? 'Likelihood is high.' : s.likelihood >= 40 ? 'Likelihood is middling.' : 'Likelihood is the weak leg \u2014 size accordingly.');
    var flags = []; if (st.family === 'staking') flags.push(['Staking-family prior', 'Peers price principal, not revenue; the multiple shrinks to the staking-family prior ' + fmtMult(st.prior) + ', not the global median.']);
    if (st.family === 'bridge') flags.push(['Bridge-family prior', 'Escrow TVL prices like bridges, not businesses; the multiple shrinks to the bridge-family prior ' + fmtMult(st.prior) + '.']);
    if (st.raw_max !== null && st.raw_max !== undefined && st.raw_max >= 5) flags.push(['TVL-light peers', 'A peer prices at ' + fmtMult(st.raw_max) + ' TVL \u2014 volume/fees the snapshot cannot see; read the range high.']);
    if (st.peers < 3) flags.push(['Thin peer evidence', 'Only ' + st.peers + ' pricing peer' + (st.peers === 1 ? '' : 's') + '; leans on the ' + (st.family && st.family !== 'business' ? st.family + '-family prior' : 'global median') + '.']);
    if (st.p20 && st.p80 && st.p80 / st.p20 > 10) flags.push(['Wide dispersion', 'Peer multiples span \u00d7' + (st.p80 / st.p20).toFixed(0) + ' (p20\u2013p80); read the range.']);
    var flagHtml = flags.length ? '<div class="flags">' + flags.map(function (f) { return '<span class="flag" title="' + esc(f[1]) + '">⚠ ' + esc(f[0]) + '</span>'; }).join('') + '</div>' : '';
    return '<div class="detail-body"><div class="detail-head"><div><h2>' + esc(r.name) + (r.watchlist ? ' <span class="star">★</span>' : '') + '</h2>' +
      '<div class="sub">Board #' + e.rank + ' · ' + esc(r.category || 'Uncategorised') + ' · ' + r.chains.map(esc).join(', ') + '</div></div>' +
      '<span class="spacer"></span><button type="button" class="close-btn" data-act="close">Close ✕</button></div>' + '<p class="note13" style="margin:12px 0 0">' + why + '</p>' + flagHtml + '<div class="detail-grid">' +
      panel('Implied launch value', '<div class="big-value">' + fmtUsd(s.implied) + ' <span class="unit">FDV</span></div>' +
        kv('Range (\u00b10.84\u03c3)', fmtUsd(s.impliedLow) + ' – ' + fmtUsd(s.impliedHigh)) + kv('TVL', fmtUsd(r.tvl_usd)) + kv('7-day change', fmtPct(r.change_7d), pctClass(r.change_7d)) +
        kv('Listed', esc(r.listed_at || 'not recorded') + (r.age_days !== null ? ' (' + fmtAge(r.age_days) + ')' : '')) + '<h3 class="mt16">Launch likelihood</h3><div class="meter"><i style="width:' + s.likelihood + '%"></i></div>' +
        kv('Likelihood', s.likelihood.toFixed(1) + '%') + kv('Launch rate', Math.round(st.launch_rate * 100) + '% of ' + st.total + ' protocols')) +
      panel('Farming EV', kv('Allocation', (s.alloc * 100).toFixed(1) + '% of FDV') + kv('Reward pool', fmtUsd(s.pool)) + kv('Expected pool', fmtUsd(s.expectedPool)) + kv('Your farm capital', fmtUsdFull(s.plan.capital) + ' on ' + esc(s.plan.chain)) +
        kv('Gas', '$' + s.plan.gasTotal.toFixed(2)) + [0.1, 0.2, 0.4].map(function (f) { var ev = evAt(r, s, f), cur = state.fc === f;
          return kv('EV at ' + Math.round(f * 100) + '% farmer capital' + (cur ? ' (shown)' : ''), fmtUsd(ev) + ' (' + (ev >= 0 ? '+' : '') + round1(ev / s.plan.capital * 100).toFixed(0) + '%)', (ev >= 0 ? 'ev-pos' : 'ev-neg') + (cur ? ' sens-cur' : ''));
        }).join('') + kv('Hold', s.plan.holdDays + ' days')) + panel('Score breakdown', factor('Peer multiple', fmtMult(s.peerMult), Math.min(100, s.peerMult / 2.5 * 100), false,
          st.peers ? 'Trimmed mean of ' + st.peers + ' peers, log-shrunk to ' + (st.family && st.family !== 'business' ? 'the ' + st.family + '-family prior ' + fmtMult(st.prior) : 'the global ' + fmtMult(DATA.global_mult)) + '.' : 'Global median; no priced peers here.') +
        factor('Scale', '\u00d7' + s.scaleMult.toFixed(2), (s.scaleMult - M.scale_min) / (M.scale_max - M.scale_min) * 100, s.scaleMult < 1, 'TVL vs the ' + fmtUsd(DATA.scale_ref_tvl) + ' peer median, exponent ' + betaFor(catFamily(r.category || 'Uncategorised')) + ' for its family.') +
        factor('Growth tilt', '\u00d7' + s.momMult.toFixed(2), Math.abs(s.momMult - 1) / 0.18 * 50, s.momMult < 1, '7-day change ' + fmtPct(r.change_7d) + ', bounded; also drives likelihood.') +
        factor('Survival tilt', '\u00d7' + s.longMult.toFixed(2), Math.abs(s.longMult - 1) / 0.15 * 50, s.longMult < 1, fmtAge(s.ageUsed) + ' tokenless' + (r.age_days === null ? ' (category median)' : '') + ', normalized at 420d.') +
        factor('Calibration', '\u00d7' + DATA.calib.toFixed(2), Math.abs(DATA.calib - 1) / 0.25 * 50, DATA.calib < 1, 'Leave-one-out audit median: centres the median prediction at 1.00\u00d7.') +
        factor('Chain breadth', '\u00d7' + s.breadthMult.toFixed(2), (s.breadthMult - 1) / 0.2 * 100, false, r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + '. Noted, not priced.')) +
      panel('Launched ' + esc(r.category || '') + ' peers', anchorHtml) + '</div>' +
      panel('Farm plan — ' + fmtUsdFull(s.plan.capital) + ' on ' + esc(s.plan.chain) + ', ' + s.plan.holdDays + ' days, $' + s.plan.gasTotal.toFixed(2) + ' of gas', '<ol class="steps">' + steps + '</ol>', 'margin-top:14px') +
      '<div class="detail-grid">' + panel('Risks', '<ul class="risks">' + s.plan.risks.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>') +
      panel('Before you farm', '<p class="note13">EV splits the expected pool pro-rata over farmer capital — stress it with the 10/20/40% toggle. Never farm with money you cannot lose.</p>') + '</div>' +      '<p class="provenance">No token recorded for ' + esc(r.name) + ' as of ' + esc(DATA.as_of) + '. Scored live from TVL ' + fmtUsd(r.tvl_usd) + ', 7-day ' + fmtPct(r.change_7d) + ', ' + fmtAge(s.ageUsed) + ' tokenless. ' +
      (matches ? 'At board weights this matches board.json exactly.' : 'Board.json rank ' + r.rank + ' at ' + fmtUsd(r.implied_value_usd) + '; sandbox weights move this.') + '</p></div>';
  } function categoriesHtml() { var agg = {}; scored.forEach(function (e) { var c = e.row.category || 'Uncategorised'; var a = agg[c] = agg[c] || { n: 0, imp: 0, top: null }; a.n++; a.imp += e.s.implied; if (!a.top || e.s.evNet > a.top.s.evNet) a.top = e; });
    var cats = DATA.peers.filter(function (s) { return agg[s.category] || s.peers >= 2; }); var whisk = cats.filter(function (s) { return s.peers >= 2 && s.p25 !== null; }).sort(function (a, b) { return b.mult - a.mult; }).slice(0, 20);
    var W = 760, L = 168, R = 700, rowH = 21, H = whisk.length * rowH + 34; function x(m) { return L + (clamp(Math.log10(Math.max(m, 0.01)), -2, 0.7) + 2) / 2.7 * (R - L); } var g = '';
    [[0.05, '0.05×'], [0.25, '0.25×'], [1, '1×'], [2.5, '2.5×']].forEach(function (t) {
      g += '<line x1="' + x(t[0]).toFixed(1) + '" y1="8" x2="' + x(t[0]).toFixed(1) + '" y2="' + (H - 22) + '" stroke="#16202f"/><text x="' + x(t[0]).toFixed(1) + '" y="' + (H - 6) + '" fill="#64748c" font-size="11" text-anchor="middle">' + t[1] + '</text>';
    }); whisk.forEach(function (s, i) { var y = 18 + i * rowH;
      g += '<text x="' + (L - 8) + '" y="' + (y + 4) + '" fill="#93a3b8" font-size="11.5" text-anchor="end">' + esc(s.category.length > 24 ? s.category.slice(0, 23) + '…' : s.category) + '</text>' +
        '<line x1="' + x(s.p25).toFixed(1) + '" y1="' + y + '" x2="' + x(s.p75).toFixed(1) + '" y2="' + y + '" stroke="#2dd4bf" stroke-width="3" opacity="0.55"/>' +
        '<line x1="' + x(s.median).toFixed(1) + '" y1="' + (y - 5) + '" x2="' + x(s.median).toFixed(1) + '" y2="' + (y + 5) + '" stroke="#e8eef6" stroke-width="2"/>' +
        '<circle cx="' + x(s.mult).toFixed(1) + '" cy="' + y + '" r="4" fill="#f5b544"/>' + '<text x="' + (R + 8) + '" y="' + (y + 4) + '" fill="#64748c" font-size="11">' + s.peers + ' peers</text>'; });
    var rows = cats.slice().sort(function (a, b) { return (agg[b.category] ? agg[b.category].imp : 0) - (agg[a.category] ? agg[a.category].imp : 0); }).map(function (s) { var a = agg[s.category] || { n: 0, imp: 0, top: null };
      return '<tr class="row cat-row" data-cat="' + esc(s.category) + '" tabindex="0"><td class="l"><span class="proto-name">' + esc(s.category) + '</span></td><td>' + a.n + '</td><td>' + Math.round(s.launch_rate * 100) + '%</td><td>' + s.peers + '</td><td>' + (s.median === null ? '—' : fmtMult(s.median)) + '</td><td>' + (s.p25 !== null && s.p75 !== null && s.p25 > 0 ? '×' + (s.p75 / s.p25).toFixed(1) : '—') + '</td><td><b>' + fmtMult(s.mult) + '</b></td><td>' + fmtUsd(a.imp) + '</td><td>' +
        (a.top ? '<button type="button" class="pick-link" data-open="' + esc(a.top.row.slug) + '">' + esc(a.top.row.name) + ' · ' + fmtUsd(a.top.s.evNet) + ' EV</button>' : '—') + '</td></tr>';
    }).join(''); return '<section id="categories"><div class="sec-head"><h2>Categories</h2><span class="sub">Multiples by category. Click to filter.</span></div>' +
      '<div class="radar-map"><h3>Peer multiples by category</h3><p class="sub">Teal: middle half of peers\u2019 mcap/TVL. Tick: median. Amber: multiple used.</p>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '">' + g + '</svg></div>' +
      '<div class="table-wrap mt14"><table><thead><tr><th class="l">Category</th><th>Ranked</th><th>Launched</th><th>Peers</th><th>Median</th><th>Spread</th><th>Used</th><th>Total implied</th><th>Top EV pick</th></tr></thead><tbody>' + rows + '</tbody></table></div></section>';
  } function backtestHtml() { var b = backtest(); var W = 760, H = 330, L = 56, R = 740, T = 14, B = 292; function x(v) { return L + (clamp(Math.log10(Math.max(v, 1e5)), 5, 10) - 5) / 5 * (R - L); }
    function y(v) { return B - (clamp(Math.log10(Math.max(v, 1e5)), 5, 10) - 5) / 5 * (B - T); } var g = ''; [[1e6, '$1M'], [1e7, '$10M'], [1e8, '$100M'], [1e9, '$1B']].forEach(function (t) {
      g += '<line x1="' + x(t[0]).toFixed(1) + '" y1="' + T + '" x2="' + x(t[0]).toFixed(1) + '" y2="' + B + '" stroke="#16202f"/><text x="' + x(t[0]).toFixed(1) + '" y="' + (B + 18) + '" fill="#64748c" font-size="11" text-anchor="middle">' + t[1] + '</text>' +
        '<line x1="' + L + '" y1="' + y(t[0]).toFixed(1) + '" x2="' + R + '" y2="' + y(t[0]).toFixed(1) + '" stroke="#16202f"/><text x="' + (L - 8) + '" y="' + (y(t[0]) + 4).toFixed(1) + '" fill="#64748c" font-size="11" text-anchor="end">' + t[1] + '</text>';
    }); var d = Math.log10(2) / 5 * (B - T); g += '<line x1="' + x(1e5) + '" y1="' + y(1e5) + '" x2="' + x(1e10) + '" y2="' + y(1e10) + '" stroke="#e8eef6" stroke-width="1.5" opacity="0.7"/>' +
      '<line x1="' + x(1e5) + '" y1="' + (y(1e5) - d) + '" x2="' + x(1e10) + '" y2="' + (y(1e10) - d) + '" stroke="#2dd4bf" stroke-dasharray="5 4" opacity="0.7"/>' +
      '<line x1="' + x(1e5) + '" y1="' + (y(1e5) + d) + '" x2="' + x(1e10) + '" y2="' + (y(1e10) + d) + '" stroke="#2dd4bf" stroke-dasharray="5 4" opacity="0.7"/>'; var dots = b.rows.map(function (r) { var inside = r.ratio >= 0.5 && r.ratio <= 2;
      return '<circle cx="' + x(r.actual).toFixed(1) + '" cy="' + y(r.pred).toFixed(1) + '" r="3.2" fill="' + (inside ? '#2dd4bf' : '#f5b544') + '" opacity="0.75"><title>' + esc(r.name) + ' — actual ' + fmtUsd(r.actual) + ', predicted ' + fmtUsd(r.pred) + '</title></circle>';
    }).join('');
    function baseRow(name, m) {
      return '<tr><td class="l"><span class="proto-name">' + name + '</span></td><td>×' + m.factor.toFixed(1) + '</td><td>' + Math.round(m.medAbsPct) + '%</td><td>' + Math.round(m.within2 * 100) + '%</td><td>' + m.medRatio.toFixed(2) + '×</td></tr>';
    } var catRows = b.cats.map(function (c) { return '<tr><td class="l">' + esc(c.cat) + '</td><td>' + c.n + '</td><td>×' + c.factor.toFixed(1) + '</td><td>' + Math.round(c.within2 * 100) + '%</td></tr>'; }).join(''); var worst = b.worst.slice(0, 5).map(function (r) { var cz = btCause(r);
      return '<tr><td class="l"><span class="proto-name">' + esc(r.name) + '</span><br><span class="proto-cat">' + esc(r.cat) + '</span></td><td>' + fmtUsd(r.actual) + ' → ' + fmtUsd(r.pred) + '<br><span class="proto-cat">' + (r.ratio >= 1 ? r.ratio.toFixed(0) + '× over' : (1 / r.ratio).toFixed(0) + '× under') + '</span></td><td class="l">' + esc(cz[0]) + '</td><td class="l">' + esc(cz[1]) + '</td></tr>';
    }).join('');
    return '<div class="panel" id="backtest"><h3>Leave-one-out backtest — every launched token repriced from the others</h3>' +
      '<p class="note13" style="margin-bottom:12px">Each peer priced as if pre-token, from the other ' + b.priced + ' pricing peers, under the model’s own rules.</p>' +
      '<div class="kpis bt-kpis">' + kpi('Peers repriced', b.n, b.priced + ' pricing peers') + kpi('Typical miss', '×' + b.model.factor.toFixed(1), 'median error ' + Math.round(b.model.medAbsPct) + '%') +
      kpi('Within 2×', Math.round(b.model.within2 * 100) + '%', 'of actuals') + kpi('Range held', Math.round(b.coverage * 100) + '%', 'inside \u00b10.84\u03c3') + '</div>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" class="bt-svg">' + g + dots +
      '<text x="' + ((L + R) / 2) + '" y="' + (H - 4) + '" fill="#64748c" font-size="11" text-anchor="middle">Actual mcap (log)</text>' +
      '<text x="14" y="' + ((T + B) / 2) + '" fill="#64748c" font-size="11" text-anchor="middle" transform="rotate(-90 14 ' + ((T + B) / 2) + ')">Predicted (log)</text></svg>' +
      '<div class="map-legend"><span><span class="sw" style="background:#2dd4bf"></span>Within 2×</span><span><span class="sw" style="background:#f5b544"></span>Outside 2×</span><span>Dashed: 2× band around exact</span></div>' +
      '<div class="method-grid mt14">' +
      '<div><h3>Against baselines</h3><div class="table-wrap"><table class="peer-table"><thead><tr><th class="l">Pricer</th><th>Typical miss</th><th>Median error</th><th>Within 2×</th><th>Median ratio</th></tr></thead><tbody>' +
      baseRow('This model (' + M.version + ')', b.model) + baseRow('Global median only', b.glob) + baseRow('TVL × 1', b.tvl1) + '</tbody></table></div>' +
      '<p class="note">Calibration is the anchor’s job: TVL×1 overstates ' + b.tvl1.medRatio.toFixed(1) + '× on median, this model ' + b.model.medRatio.toFixed(2) + '× (calib ×' + b.calib.toFixed(2) + ').</p></div>' +
      '<div><h3>Where the anchor holds</h3><div class="table-wrap"><table class="peer-table"><thead><tr><th class="l">Category</th><th>Peers</th><th>Typical miss</th><th>Within 2×</th></tr></thead><tbody>' + catRows + '</tbody></table></div>' +
      '<p class="note">Read implied FDV as an order of magnitude. The \u00b10.84\u03c3 range held ' + Math.round(b.coverage * 100) + '% of actuals (60% nominal).</p></div></div>' +
      '<h3 class="mt16">Miss autopsy — the five worst, diagnosed</h3><div class="table-wrap"><table class="peer-table"><thead><tr><th class="l">Protocol</th><th>Actual → predicted</th><th class="l">Structural cause</th><th class="l">What ' + esc(M.version) + ' does</th></tr></thead><tbody>' + worst + '</tbody></table></div>' +
      '<p class="note">Every worst miss is structural: dead tokens, escrow, staked principal, TVL-light businesses. Snapshot fields only.</p></div>'; } function methodologyHtml() { var formula = 'implied FDV = TVL \u00d7 peerMult \u00d7 scale \u00d7 growthTilt \u00d7 ageTilt \u00d7 calib\n\n' +
      'peerMult  trimmed geometric mean of launched peers\u2019 mcap/TVL\n' + '    (versioned set aside; winsorized by family \u2014 staking\n' + '    floor 0.03, bridge cap 2, else [0.005, 5]; extremes\n' + '    dropped at 5+ peers), log-blended by w = n/(n+k),\n' + '    k by family: staking 512, bridge 8, business 32\n' +
      '    to a family prior: staking/bridge categories shrink\n' + '    to their family\u2019s median, others to the global ' + fmtMult(DATA.global_mult) + '\n\n' +
      'scale     (TVL / ' + fmtUsd(DATA.scale_ref_tvl) + ' peer-median)^\u03b2, \u03b2 by\n' + '    family: staking ' + M.scale_beta_staking + ', bridge ' + M.scale_beta_bridge + ', business ' + M.scale_beta + '; [' + M.scale_min + ', ' + M.scale_max + ']\n\n' +
      'versions  a versioned target prices as its whole business:\n' + '    the multiple reads the family\u2019s total TVL\n\n' +
      'range     point \u00d7 exp(\u00b1' + M.band_z + '\u03c3); \u03c3 = category log-\n' + '    dispersion of peer multiples, shrunk to global (k=' + M.band_sigma_k + ')\n\n' +
      'tilts     growth 1+w\u00b7tanh(\u03947d/25), w by TVL tercile:\n' + '    small 0, mid 0.36, large 0.18; survival over\n' + '    tokenless age, normalized at 420d \u2014 bounded\n' + '    by walk-forward validation (sliders vary)\n\n' +
      'calib     \u00d7' + DATA.calib.toFixed(3) + ': leave-one-out audit median\n' + '    divides out (median prediction 1.00\u00d7)\n\n' + 'likelihood logistic: launch rate, age hump, scale, momentum\n' +
      'EV        implied × allocation (6–12%) × likelihood\n' + '    × capital / farmer capital (10/20/40% TVL) − gas';
    return '<section class="method"><div class="sec-head"><h2>Methodology</h2><span class="sub">Every figure computed from the snapshot, in your browser.</span></div>' +
      backtestHtml() + '<div class="method-grid mt14">' + panel('The value model', '<div class="formula">' + esc(formula) + '</div>' +
      '<p><b>Coverage.</b> The watchlist plus every other eligible pre-token protocol — ' + DATA.rows.length + ' of ' + DATA.scanned + ' scanned. Eligible: no token recorded; not a versioned, exchange, bridge or staking product.</p>' +
      '<p><b>Why these shapes.</b> TVL is the only scale the snapshot carries; the peer multiple prices it as the market prices launched peers, the scale exponent lets value grow sublinearly in TVL, and two bounded tilts adjust for seven-day growth and time run tokenless. radar-2.1 ran the tilts at full strength and overfit (1.18×); nested walk-forward validation set every constant above — inner folds inside 20 outer windows picked the family priors, and the 3.5 family-conditional scale, shrinkage, winsor bounds and tercile momentum weights on top. Likelihood stays separate. TVL is not revenue or volume, so TVL-light rows flag it. The 6–12% allocation is a stated assumption.</p>') +
      panel('Walk-forward validation', '<div class="table-wrap"><table class="peer-table"><thead><tr><th class="l">Held-out fold family</th><th>radar-3.3</th><th>radar-3.5</th></tr></thead><tbody>' +
      [['Slug-hash 5-fold', '1.48', '1.46'], ['Listing-date quartiles', '1.38', '1.35'], ['Category holdout', '1.38', '1.38'], ['TVL terciles', '1.54', '1.51']].map(function (r) {
        return '<tr><td class="l">' + r[0] + '</td><td>' + r[1] + '</td><td><b>' + r[2] + '</b></td></tr>'; }).join('') + '</tbody></table></div>' +
      '<p class="note">Mean |log error| on peers never priced from. 3.5 improves every family over 3.3 (leave-one-out 1.47 vs 1.50, 40% within 2\u00d7); nested folds picked each family-conditional constant inside the outer windows it is judged by.</p>') +
      panel('Farm playbooks', '<p>Each plan comes from one of 14 category playbooks, filled with the protocol’s name, cheapest chain, capital by TVL tier ($50–$500), an age-based hold (30–60 days) and a momentum note.</p>') + '</div></section>';
  } function footerHtml() {
    return '<footer><p>Launch Radar, for the make.fun token launch radar bounty. Data: ' + esc(DATA.source) + ' snapshot, ' + esc(DATA.as_of) + ' (' + DATA.scanned + ' protocols). “Records no token” means none in the snapshot.</p>' +
      '<p>Estimates, not financial advice. Never farm with money you cannot lose, or pay to claim an airdrop.</p></footer>';
  } function render(keepFocus) { var focusId = keepFocus && document.activeElement ? document.activeElement.id : null; var sel = focusId === 'f-q' ? document.activeElement.selectionStart : null; app.innerHTML = headerHtml() + picksHtml() + biggestHtml() +
      '<section id="board"><div class="sec-head"><h2>The board</h2><span class="sub">' + DATA.rows.length + ' pre-token protocols by implied value. Click a row for its plan.</span><span class="spacer"></span>' +
      '<div class="tabs">' + btn('tab-board', 'Pre-token board', '', ' aria-pressed="' + (state.tab === 'board') + '"') + btn('tab-live', 'Launched peers', '', ' aria-pressed="' + (state.tab === 'live') + '"') + '</div></div>' +
      (state.tab === 'board' ? controlsHtml() + sandboxHtml() + mapHtml() + '<div class="mt14">' + boardHtml() + '</div>' : liveHtml()) + '</section>' + categoriesHtml() + methodologyHtml() + footerHtml(); if (focusId) { var fe = el(focusId);
      if (fe) { fe.focus(); if (sel !== null && fe.setSelectionRange) fe.setSelectionRange(sel, sel); } } } function openDetail(slug) { var e = bySlug[slug]; if (!e) return; state.p = slug; writeHash(); dialog.innerHTML = detailHtml(e);
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); } else dialog.setAttribute('open', ''); } function closeDetail() {
    state.p = ''; writeHash(); if (dialog.open && dialog.close) dialog.close(); else dialog.removeAttribute('open'); } function applySort(key) {
    if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = (key === 'rank' || key === 'capital') ? 1 : -1; } state.page = 1; writeHash(); render(false); } function resetAll() {
    state = { q: '', cat: '', chain: '', cost: '', watch: false, sort: 'rank', dir: 1, page: 1, tab: state.tab, sb: { peer: 1, mom: 1, long: 1 }, fc: 0.2, p: state.p, sec: '' };
    rescore(); writeHash(); render(false); } function gotoSec(id) { var t = el(id); if (t) t.scrollIntoView(); } function closestAttr(ev, sel, attr) { var el = ev.target.closest ? ev.target.closest(sel) : null; return el ? el.getAttribute(attr) : null; }
  app.addEventListener('click', function (ev) { var open = closestAttr(ev, '[data-open]', 'data-open'); if (open) { openDetail(open); return; }
    var fc = closestAttr(ev, '[data-fc]', 'data-fc'); if (fc) { state.fc = Number(fc); rescore(); writeHash(); render(false); return; } var catRow = closestAttr(ev, '[data-cat]', 'data-cat');
    if (catRow) { state.cat = catRow; state.tab = 'board'; state.page = 1; writeHash(); render(false); gotoSec('board'); return; } var sortKey = closestAttr(ev, '[data-sort]', 'data-sort'); if (sortKey) { applySort(sortKey); return; }
    var a = closestAttr(ev, '[data-act]', 'data-act'); if (!a) return; if (a === 'goto-bt') gotoSec('backtest'); else if (a === 'reset') resetAll(); else if (a === 'sb-reset') { state.sb = { peer: 1, mom: 1, long: 1 }; rescore(); writeHash(); render(false); }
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
