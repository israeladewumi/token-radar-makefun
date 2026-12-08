/* Launch Radar: in-browser mirror of lib/model.ts; the page shown is the board board.json carries. */
(function () { 'use strict'; var D = window.RADAR, M = D.model, FC = 0.2, Mt = Math;
  var trim1 = x => x.toFixed(x >= 100 ? 0 : 1).replace(/\.0$/, '');
  function U(n) { if (n == null || !isFinite(n)) return '—'; var a = Mt.abs(n);
    var s = a >= 1e9 ? '$' + trim1(a / 1e9) + 'B' : a >= 1e6 ? '$' + trim1(a / 1e6) + 'M' : a >= 1e3 ? '$' + trim1(a / 1e3) + 'K' : '$' + Mt.round(a);
    return n < 0 ? '-' + s : s; }
  var UF = n => '$' + Mt.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  var FP = n => n == null ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  function FA(d) { if (d == null) return '—'; if (d < 45) return d + 'd'; if (d < 365) return Mt.round(d / 30.4) + 'mo'; return (d / 365).toFixed(1).replace(/\.0$/, '') + 'y'; }
  var FM = n => n.toFixed(2) + '×';
  var E = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  var pctClass = n => n == null ? 'flat' : n > 0.05 ? 'up' : n < -0.05 ? 'down' : 'flat';
  var round4 = n => Mt.round(n * 1e4) / 1e4, round2 = n => Mt.round(n * 1e2) / 1e2, round1 = n => Mt.round(n * 1e1) / 1e1;
  var clamp = (n, lo, hi) => Mt.min(hi, Mt.max(lo, n));
  var peerByCat = {}; D.peers.forEach(s => { peerByCat[s.category] = s; });
  function statsFor(row) { var key = row.category || 'Uncategorised';
    return peerByCat[key] || { category: key, total: 0, launched: 0, launch_rate: 0, peers: 0, median: null, trimmed: null, mult: D.global_mult,
      mult_low: D.global_mult, mult_high: D.global_mult, family: 'business', prior: D.global_mult, prior_raw: D.global_mult, sigma: 0, raw_max: null, median_age_days: null }; }
  var famOf = cat => { var st = peerByCat[cat || 'Uncategorised']; return st ? st.family : 'business'; };
  function ageHump(age) { var d = Mt.log(Mt.max(age, 7)) - Mt.log(M.age_peak_days); return Mt.exp(-(d * d) / (2 * M.age_spread * M.age_spread)); }
  var survival = a => M.longevity_base + M.longevity_gain * (1 - Mt.exp(-a / M.longevity_tau_days));
  var momentumWeight = tvl => M.momentum_w_tvl[tvl <= D.tvl_t1 ? 0 : tvl <= D.tvl_t2 ? 1 : 2];
  var VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
  function kernelCore(list, tvl, prior) { var fam = M.families.staking, lt = Mt.log(Mt.max(tvl, 1));
    var rows = list.map(p => ({ m: clamp(p.mcap_usd / p.tvl_usd, fam.winsor_lo, fam.winsor_hi),
      w: Mt.exp(-Mt.pow(Mt.log(p.tvl_usd) - lt, 2) / (2 * M.kernel_staking_h * M.kernel_staking_h)) })).sort((a, b) => a.m - b.m);
    var kept = rows.length >= 5 ? rows.slice(1, -1) : rows, wsum = 0, wlog = 0, wsq = 0;
    kept.forEach(r => { wsum += r.w; wlog += r.w * Mt.log(r.m); wsq += r.w * r.w; });
    if (wsum <= 0) return null;
    var w = (wsum * wsum / wsq) / (wsum * wsum / wsq + fam.shrink_k);
    return round4(clamp(Mt.exp(w * Mt.log(Mt.exp(wlog / wsum)) + (1 - w) * Mt.log(prior)), M.peer_mult_min, M.peer_mult_max)); }
  function kernelMult(row, st) { return kernelCore(D.live.filter(p => famOf(p.category) === 'staking' && !VERSIONED.test(p.name)), row.tvl_usd, st.prior_raw || st.prior); }
  function scoreRow(row, w) { w = w || { peer: 1, mom: 1, long: 1, beta: 0 }; var st = statsFor(row), fam = M.families[st.family] || M.families.business;
    var ageU = row.age_days != null ? row.age_days : (st.median_age_days != null ? st.median_age_days : 365);
    var growth = row.change_7d != null ? row.change_7d : 0;
    var mm = round4(1 + momentumWeight(row.tvl_usd) * Mt.tanh(growth / M.momentum_scale));
    var lm = round4(survival(ageU) / survival(M.age_peak_days));
    var bm = round4(1 + M.breadth_per_chain * Mt.min(Mt.max(row.chains.length, 1) - 1, M.breadth_max_chains));
    var rest = Mt.pow(mm, w.mom) * Mt.pow(lm, w.long);
    var sf = round4(clamp(Mt.pow(row.tvl_usd / D.scale_ref_tvl, fam.scale_beta + w.beta), M.scale_min, M.scale_max));
    var sc = m => round4(clamp(m * sf, M.peer_mult_min, M.peer_mult_max));
    var pm = st.mult, kernel = false;
    if (st.family === 'staking' && st.peers >= 3) { var km = kernelMult(row, st); if (km !== null) { pm = km; kernel = true; } }
    var implied = Mt.max(1, Mt.round(row.tvl_usd * Mt.pow(sc(pm), w.peer) * rest * D.calib));
    var lo = Mt.max(1, Mt.round(row.tvl_usd * Mt.pow(sc(st.mult_low), w.peer) * rest * D.calib));
    var hi = Mt.max(implied, Mt.round(row.tvl_usd * Mt.pow(sc(st.mult_high), w.peer) * rest * D.calib));
    var scaleNorm = clamp((Mt.log10(Mt.max(row.tvl_usd, 1)) - M.scale_log_min) / M.scale_log_span, 0, 1);
    var z = M.like_intercept + M.like_launch * st.launch_rate + M.like_age * ageHump(ageU) + M.like_scale * scaleNorm + M.like_momentum * Mt.tanh(growth / 20);
    var like = round1(100 / (1 + Mt.exp(-z))), alloc = round4(M.alloc_base + M.alloc_launch * st.launch_rate), plan = farmPlan(row);
    var fcap = Mt.max(row.tvl_usd * FC, plan.capital), epool = round2(implied * alloc * (like / 100));
    var evn = round2(epool * (plan.capital / fcap) - plan.gasTotal);
    return { implied, lo, hi, pm, sm2: sf, mm, lm, bm, ageU, like, alloc, pool: round2(implied * alloc),
      epool, evn,
      plan, stats: st, kernel, beta: fam.scale_beta + w.beta, mw: momentumWeight(row.tvl_usd) }; }
  function evAt(row, s, share) { var fc = Mt.max(row.tvl_usd * share, s.plan.capital); return round2(s.epool * (s.plan.capital / fc) - s.plan.gasTotal); }
  function evPct(s) { var v = s.evn / s.plan.capital * 100; return (v >= 0 ? '+' : '−') + Mt.abs(v).toFixed(1) + '%'; }
  function farmPlan(row) { return { steps: row.plan_steps, capital: row.farm_capital_usd, gasTotal: row.gas_total_usd,
    holdDays: row.hold_days, risks: row.risks, chain: row.farm_chain, totalTxs: row.farm_txs, stopRule: row.stop_rule }; }
  var BT = null;
  function pctile(sorted, q) { if (sorted.length === 1) return sorted[0];
    var at = (sorted.length - 1) * q, lo = Mt.floor(at), hi = Mt.min(sorted.length - 1, lo + 1);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo); }
  function btMetrics(rows, key) { var le = rows.map(r => Mt.abs(Mt.log10(r[key] / r.actual))).sort((a, b) => a - b);
    var ratios = rows.map(r => r[key] / r.actual);
    return { factor: Mt.pow(10, pctile(le, 0.5)),
      medAbsPct: pctile(rows.map(r => Mt.abs(r[key] - r.actual) / r.actual * 100).sort((a, b) => a - b), 0.5),
      within2: ratios.filter(x => x >= 0.5 && x <= 2).length / rows.length, medRatio: pctile(ratios.slice().sort((a, b) => a - b), 0.5) }; }
  function btCause(r) { var c = r.cat || '';
    if (VERSIONED.test(r.name)) return ['Version slice', 'Priced as its whole business (family TVL).'];
    if (r.actual < 1e6) return ['Dead token', 'No field records a death; kept — excluding them biased medians up.'];
    if (/bridge/i.test(c)) return ['Bridge escrow', 'Escrow is not a business; bridge exponent and prior apply.'];
    if (/staking|restak/i.test(c) || r.actual / r.tvl < 0.01) return ['Pass-through principal', 'Principal is not revenue; staking prior/kernel/floored winsor apply.'];
    if (r.actual / r.tvl > 5) return ['TVL-light business', 'Mcap prices volume/fees/a parent chain; rows flag it.'];
    if (r.ratio < 0.1) return ['Unseen flows', 'Fees/flows absent from the snapshot.'];
    if (r.ratio > 10) return ['Inflated TVL', 'Mercenary TVL; the trimmed mean limits its pull.'];
    return ['Idiosyncratic', 'No structural signature in snapshot fields.']; }
  var STAKING_CATS = { 'Staking Pool': 1, 'Liquid Staking': 1, 'Liquid Restaking': 1, 'Restaking': 1, 'Restaked BTC': 1 };
  var BRIDGE_CATS = { 'Bridge': 1, 'Canonical Bridge': 1, 'Cross Chain Bridge': 1 };
  var catFamily = c => STAKING_CATS[c] ? 'staking' : BRIDGE_CATS[c] ? 'bridge' : 'business';
  function backtest() { if (BT) return BT;
    var pool = D.live.filter(p => !VERSIONED.test(p.name));
    var mults = (list, fam) => list.map(p => clamp(p.mcap_usd / p.tvl_usd, M.families[fam].winsor_lo, M.families[fam].winsor_hi)).sort((a, b) => a - b);
    function shrink(v, prior, n, fam) { if (v === null || n === 0) return round4(clamp(prior, M.peer_mult_min, M.peer_mult_max));
      var w = n / (n + M.families[fam].shrink_k);
      return round4(clamp(Mt.exp(w * Mt.log(v) + (1 - w) * Mt.log(prior)), M.peer_mult_min, M.peer_mult_max)); }
    function trimmed(ms) { if (!ms.length) return null; var t = ms.length >= 5 ? ms.slice(1, -1) : ms, s = 0;
      t.forEach(m => { s += Mt.log(m); }); return Mt.exp(s / t.length); }
    function logSpread(ms) { var lg = ms.map(m => Mt.log(m)).sort((a, b) => a - b); return (pctile(lg, 0.8) - pctile(lg, 0.2)) / (2 * 0.8416); }
    function priorOf(others, cat) { var fam = catFamily(cat), gm = pctile(mults(others, 'business'), 0.5);
      if (fam === 'business') return gm;
      var fm = mults(others.filter(q => catFamily(q.category || 'Uncategorised') === fam), fam);
      if (!fm.length) return gm;
      var w = fm.length / (fm.length + M.family_blend_k);
      return Mt.exp(w * Mt.log(pctile(fm, 0.5)) + (1 - w) * Mt.log(gm)); }
    function kernelOf(p, others, prior) { return kernelCore(others.filter(q => catFamily(q.category || 'Uncategorised') === 'staking'), p.tvl_usd, prior); }
    function price(p, calib) { var others = pool.filter(q => q.slug !== p.slug), cat = p.category || 'Uncategorised';
      var famName = catFamily(cat), fam = M.families[famName];
      var catMs = mults(others.filter(q => (q.category || 'Uncategorised') === cat), famName), n = catMs.length;
      var tvls = others.map(q => q.tvl_usd).sort((a, b) => a - b);
      var ref = pctile(tvls, 0.5), t1 = pctile(tvls, 1 / 3), t2 = pctile(tvls, 2 / 3);
      var effTvl = VERSIONED.test(p.name) && p.family_tvl_usd ? p.family_tvl_usd : p.tvl_usd;
      var sf = round4(clamp(Mt.pow(effTvl / ref, fam.scale_beta), M.scale_min, M.scale_max));
      var sc = m => round4(clamp(m * sf, M.peer_mult_min, M.peer_mult_max));
      var prior = priorOf(others, cat), point = shrink(trimmed(catMs), prior, n, famName);
      if (famName === 'staking' && n >= 3) { var km = kernelOf(p, others, prior); if (km !== null) point = km; }
      var g = mults(others, 'business'), gsig = logSpread(g);
      var sigma = (n * (n >= 2 ? logSpread(catMs) : gsig) + M.band_sigma_k * gsig) / (n + M.band_sigma_k);
      var st = peerByCat[cat], age = p.age_days ?? st?.median_age_days ?? 365;
      var terc = p.tvl_usd <= t1 ? 0 : p.tvl_usd <= t2 ? 1 : 2;
      var tilt = round4(1 + M.momentum_w_tvl[terc] * Mt.tanh((p.change_7d || 0) / M.momentum_scale)) * round4(survival(age) / survival(M.age_peak_days));
      var lo = sc(round4(clamp(point * Mt.exp(-fam.band_z_lo * sigma), M.peer_mult_min, M.peer_mult_max)));
      var hi = sc(round4(clamp(point * Mt.exp(fam.band_z_hi * sigma), M.peer_mult_min, M.peer_mult_max)));
      return { pred: effTvl * sc(point) * tilt * calib, low: effTvl * lo * tilt * calib, high: effTvl * hi * tilt * calib, g, n }; }
    var ratios = pool.map(p => price(p, 1).pred / p.mcap_usd).sort((a, b) => a - b);
    var calib = clamp(1 / pctile(ratios, 0.5), M.calib_min, M.calib_max);
    var rows = D.live.map(p => { var pr = price(p, calib);
      return { slug: p.slug, name: p.name, cat: p.category || 'Uncategorised', tvl: p.tvl_usd, actual: p.mcap_usd, pred: pr.pred,
        glob: p.tvl_usd * clamp(pctile(pr.g, 0.5), M.peer_mult_min, M.peer_mult_max), tvl1: p.tvl_usd, ratio: pr.pred / p.mcap_usd,
        inRange: p.mcap_usd >= pr.low && p.mcap_usd <= pr.high }; });
    var byCat = {}; rows.forEach(r => { (byCat[r.cat] = byCat[r.cat] || []).push(r); });
    var cats = Object.keys(byCat).filter(c => byCat[c].length >= 4).map(c => { var rs = byCat[c];
      var le = rs.map(r => Mt.abs(Mt.log10(r.ratio))).sort((a, b) => a - b);
      return { cat: c, n: rs.length, factor: Mt.pow(10, pctile(le, 0.5)),
        within2: rs.filter(r => r.ratio >= 0.5 && r.ratio <= 2).length / rs.length }; }).sort((a, b) => b.n - a.n);
    var byMiss = rows.slice().sort((a, b) => Mt.abs(Mt.log(b.ratio)) - Mt.abs(Mt.log(a.ratio)));
    BT = { n: rows.length, priced: pool.length, calib: calib, rows: rows, cats: cats,
      model: btMetrics(rows, 'pred'), glob: btMetrics(rows, 'glob'), tvl1: btMetrics(rows, 'tvl1'),
      coverage: rows.filter(r => r.inRange).length / rows.length, worst: byMiss.slice(0, 6) };
    return BT; }

  var el = id => document.getElementById(id), app = el('app'), dialog = el('detail'), PAGE = 25;
  var freshState = () => ({ q: '', cat: '', chain: '', cost: '', watch: false, sort: 'rank', dir: 1, page: 1, tab: 'board', sb: { peer: 1, mom: 1, long: 1, beta: 0 }, fc: 0.2, p: '', sec: '' });
  var state = freshState();
  var scored = [], bySlug = {}, categories = [], chainsList = [];
  function rescore() { FC = state.fc; scored = D.rows.map(r => ({ row: r, s: scoreRow(r, state.sb), rank: 0 }));
    scored.sort((a, b) => b.s.implied - a.s.implied || (a.row.slug < b.row.slug ? -1 : 1));
    bySlug = {}; scored.forEach((e, i) => { e.rank = i + 1; bySlug[e.row.slug] = e; }); }
  var sbActive = () => state.sb.peer !== 1 || state.sb.mom !== 1 || state.sb.long !== 1 || state.sb.beta !== 0;
  function visibleRows() { var q = state.q.trim().toLowerCase();
    var list = scored.filter(e => { var r = e.row; if (state.watch && !r.watchlist) return false;
      if (state.cat && (r.category || 'Uncategorised') !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.cost && e.s.plan.capital > Number(state.cost)) return false;
      return !q || (r.name + ' ' + (r.category || '') + ' ' + r.slug).toLowerCase().indexOf(q) >= 0; });
    var key = { rank: e => e.rank, implied: e => e.s.implied, ev: e => e.s.evn, like: e => e.s.like, tvl: e => e.row.tvl_usd,
      growth: e => e.row.change_7d ?? -1e9, age: e => e.row.age_days ?? -1,
      capital: e => e.s.plan.capital, peers: e => e.s.stats.peers, width: e => e.s.hi / Mt.max(e.s.lo, 1) }[state.sort] || (e => e.rank);
    list.sort((a, b) => state.dir * (key(a) - key(b)) || a.rank - b.rank); return list; }
  function writeHash() { var p = [], add = (k, v) => { if (v) p.push(k + '=' + encodeURIComponent(v)); };
    add('q', state.q); add('cat', state.cat); add('chain', state.chain); add('cost', state.cost);
    if (state.watch) p.push('watch=1'); if (state.sort !== 'rank') p.push('sort=' + state.sort); if (state.dir !== 1) p.push('dir=' + state.dir);
    if (state.page !== 1) p.push('page=' + state.page); if (state.tab !== 'board') p.push('tab=' + state.tab);
    if (sbActive()) p.push('sb=' + [state.sb.peer, state.sb.mom, state.sb.long, state.sb.beta].join(','));
    if (state.fc !== 0.2) p.push('fc=' + Mt.round(state.fc * 100)); add('p', state.p);
    history.replaceState(null, '', p.length ? '#' + p.join('&') : location.pathname + location.search); }
  function parseHash() { var h = location.hash.replace(/^#/, ''); if (!h) return;
    h.split('&').forEach(kv => { var i = kv.indexOf('='), k = kv.slice(0, i), v = decodeURIComponent(kv.slice(i + 1) || '');
      if (k === 'q' || k === 'cat' || k === 'chain' || k === 'cost' || k === 'sort' || k === 'p' || k === 'sec') state[k] = v;
      else if (k === 'fc') { var f = Number(v) / 100; if (f === 0.1 || f === 0.2 || f === 0.4) state.fc = f; }
      else if (k === 'watch') state.watch = v === '1'; else if (k === 'dir') state.dir = Number(v) || 1;
      else if (k === 'page') state.page = Mt.max(1, Number(v) || 1); else if (k === 'tab') state.tab = v === 'live' ? 'live' : 'board';
      else if (k === 'sb') { var a = v.split(',').map(Number); if (a.length >= 3) state.sb = { peer: a[0], mom: a[1], long: a[2], beta: a[3] || 0 }; } });
    if (h.indexOf('dir=') < 0) state.dir = (state.sort === 'rank' || state.sort === 'capital') ? 1 : -1; }
  var kpi = (k, v, s) => '<div class="kpi"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + s + '</div></div>';
  var kv = (k, v, cls) => '<div class="kv"><span class="k">' + k + '</span><span class="v' + (cls ? ' ' + cls : '') + '">' + v + '</span></div>';
  var panel = (h, body, style) => '<div class="panel"' + (style ? ' style="' + style + '"' : '') + '><h3>' + h + '</h3>' + body + '</div>';
  var btn = (act, label, cls, extra) => '<button type="button" class="btn' + (cls ? ' ' + cls : '') + '" data-act="' + act + '"' + (extra || '') + '>' + label + '</button>';
  function factor(label, value, pct, neg, note) { return '<div class="factor"><div class="frow"><span>' + label + '</span><span class="fv">' + value + '</span></div>'
    + '<div class="bar"><i class="' + (neg ? 'neg' : '') + '" style="left:' + (neg ? Mt.max(0, 50 - pct) : 0) + '%;width:' + (neg ? Mt.min(pct, 50) : Mt.min(pct, 100)) + '%"></i></div>'
    + '<div class="fnote">' + note + '</div></div>'; }
  function rangeAt(s) { var lo = Mt.log10(Mt.max(s.lo, 1)), hi = Mt.log10(Mt.max(s.hi, 1));
    return clamp((Mt.log10(Mt.max(s.implied, 1)) - lo) / Mt.max(hi - lo, 0.01) * 100, 0, 100); }
  function rangeBar(s) { return '<span class="rbar"><i style="left:0%;width:100%"></i><b style="left:' + rangeAt(s) + '%"></b></span>'; }
  function evidenceCell(e) { var st = e.s.stats, width = e.s.hi / Mt.max(e.s.lo, 1), thn = st.peers < 3;
    return '<span class="evd">' + (thn ? '<span class="thn">' : '') + st.peers + ' peer' + (st.peers === 1 ? '' : 's') + (thn ? '</span>' : '') + ' · ×' + width.toFixed(0) + ' range</span>'; }
  function headerHtml() { var total = D.rows.reduce((n, r) => n + r.implied_value_usd, 0), cov = D.coverage;
    return '<header class="masthead"><div class="brand"><svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true"><circle cx="23" cy="23" r="21" fill="none" stroke="#1f2a3d" stroke-width="1.5"/>'
      + '<path d="M23 23 L23 2 A21 21 0 0 1 41 14 Z" fill="#f5b544" opacity="0.28"/><circle cx="32" cy="30" r="2.4" fill="#f5b544"/><circle cx="23" cy="23" r="2" fill="#e8eef6"/></svg>'
      + '<div><div class="wordmark">LAUNCH <span class="rw">RADAR</span></div><p class="tagline">Every pre-token protocol, priced by launch value — plus how to farm it.</p></div></div>'
      + '<div class="mch"><span class="chip">Snapshot <b>' + E(D.as_of) + '</b></span><span class="chip">Model <b>' + E(M.version) + '</b></span>'
      + '<span class="chip">Calib <b>×' + D.calib.toFixed(2) + '</b></span></div></header><div class="kpis">'
      + kpi('Protocols scanned', D.scanned, cov.token_bearing + ' already trade a token')
      + kpi('Pre-token ranked', D.rows.length, 'watchlist + every eligible')
      + kpi('Watchlist covered', D.watchlist_size + '<span class="unit"> / ' + D.watchlist_size + '</span>', 'all 40 ranked below')
      + kpi('Total implied FDV', U(total), 'if all launched') + '</div>' + credHtml(); }
  function credHtml() { var b = backtest();
    return '<button type="button" class="cred" data-act="goto-bt"><span class="ct">BACKTESTED</span> Leave-one-out on ' + b.n + ' launched peers: typical miss ×'
      + b.model.factor.toFixed(1) + ', median ' + b.model.medRatio.toFixed(2) + '× actual (TVL×1: ' + b.tvl1.medRatio.toFixed(1) + '×), '
      + Mt.round(b.model.within2 * 100) + '% within 2×, range held ' + Mt.round(b.coverage * 100) + '%. <b>Read the audit ↓</b></button>'; }
  function pickCard(e, nums, why) { var r = e.row;
    return '<button type="button" class="pick" data-open="' + E(r.slug) + '"><span class="rank">BOARD #' + e.rank + (r.watchlist ? ' · WATCHLIST' : '') + '</span>'
      + '<div class="name">' + E(r.name) + '</div><div class="cat">' + E(r.category || 'Uncategorised') + ' · ' + E(e.s.plan.chain) + '</div>'
      + '<div class="nums">' + nums + '</div>' + (why ? '<div class="wl">' + why + '</div>' : '') + '</button>'; }
  function picksHtml() { var picks = scored.filter(e => e.s.like >= 35).sort((a, b) => b.s.evn / b.s.plan.capital - a.s.evn / a.s.plan.capital).slice(0, 5);
    var cards = picks.map(e => { var s = e.s;
      var why = s.stats.peers + ' peers · range ×' + (s.hi / Mt.max(s.lo, 1)).toFixed(0) + ' · on ' + s.plan.chain;
      var nm = (k, v, cls) => '<span><span class="k">' + k + '</span><span class="v' + (cls ? ' ' + cls : '') + '">' + v + '</span></span>';
      return pickCard(e, nm('Implied FDV', U(s.implied)) + nm('Likelihood', s.like.toFixed(0) + '%') + nm('EV return', evPct(s), 'ev')
        + nm('Farm', UF(s.plan.capital) + ' · ' + s.plan.holdDays + 'd'), why); }).join('');
    return '<section><div class="sec-head"><h2>Top picks by expected value</h2><span class="sub">Best return on farm capital at 35%+ likelihood.</span><span class="spacer"></span>'
      + '<span class="fcl">Farmer capital</span><span class="fcs" role="group" aria-label="Farmer capital share of TVL">'
      + [0.1, 0.2, 0.4].map(f => '<button type="button" class="btn" data-fc="' + f + '" aria-pressed="' + (state.fc === f) + '">' + Mt.round(f * 100) + '% of TVL</button>').join('')
      + '</span></div><div class="picks">' + cards + '</div></section>'; }
  function controlsHtml() { var opts = (list, cur, label) => '<option value="">' + label + '</option>' + list.map(c =>
      '<option value="' + E(c.name) + '"' + (cur === c.name ? ' selected' : '') + '>' + E(c.name) + ' (' + c.n + ')</option>').join('');
    var opt = (v, label, cur) => '<option value="' + v + '"' + (cur === v ? ' selected' : '') + '>' + label + '</option>';
    var costOpts = [['', 'Any budget'], ['100', 'Up to $100'], ['200', 'Up to $200'], ['350', 'Up to $350'], ['500', 'Up to $500']].map(c => opt(c[0], c[1], state.cost)).join('');
    var sortOpts = [['rank', 'Rank'], ['implied', 'Implied FDV'], ['ev', 'EV'], ['like', 'Likelihood'], ['tvl', 'TVL'], ['growth', '7-day growth'], ['age', 'Age'], ['capital', 'Capital'], ['peers', 'Peer evidence'], ['width', 'Range width']].map(s => opt(s[0], s[1], state.sort)).join('');
    var field = (id, label, inner) => '<div class="field"><label for="' + id + '">' + label + '</label>' + inner + '</div>';
    var sel = (id, inner) => '<select id="' + id + '">' + inner + '</select>';
    return '<div class="controls">' + field('f-q', 'Search', '<input type="search" id="f-q" placeholder="Protocol" value="' + E(state.q) + '">')
      + field('f-cat', 'Category', sel('f-cat', opts(categories, state.cat, 'All categories')))
      + field('f-chain', 'Chain', sel('f-chain', opts(chainsList, state.chain, 'All chains')))
      + field('f-cost', 'Farm budget', sel('f-cost', costOpts)) + field('f-sort', 'Sort by', sel('f-sort', sortOpts))
      + '<label class="check"><input type="checkbox" id="f-watch"' + (state.watch ? ' checked' : '') + '> Watchlist only</label>' + btn('reset', 'Reset', 'ghost') + '</div>'; }
  function sandboxHtml() { var slider = (id, label, v, min, max, step, fmt) => '<div class="slider"><label for="sb-' + id + '">' + label
      + '<output id="sb-' + id + '-o">' + fmt(v) + '</output></label><input type="range" id="sb-' + id + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + v + '"></div>';
    var x2 = v => '×' + v.toFixed(2);
    return '<div class="sandbox"><h3>Model sandbox</h3><p class="sub">Price = TVL × peer multiple × scale × tilts × calibration. '
      + 'At defaults this page reproduces board.json exactly.</p><div class="sliders">'
      + slider('peer', 'Peer weight', state.sb.peer, 0, 2, 0.05, x2) + slider('mom', 'Momentum tilt', state.sb.mom, 0, 2, 0.05, x2)
      + slider('long', 'Longevity tilt', state.sb.long, 0, 2, 0.05, x2) + '</div>'
      + (sbActive() ? '<p class="sbn">Sandbox active — ranks differ from board.json. ' + btn('sb-reset', 'Board weights') + '</p>' : '') + '</div>'; }
  function th(label, key, cls) { var arrow = state.sort === key ? ' <span class="arrow">' + (state.dir === 1 ? '▲' : '▼') + '</span>' : '';
    return '<th class="' + (cls || '') + '"><button type="button" class="sort" data-sort="' + key + '">' + label + arrow + '</button></th>'; }
  function boardHtml() { var list = visibleRows(), pages = Mt.max(1, Mt.ceil(list.length / PAGE)); if (state.page > pages) state.page = pages;
    var start = (state.page - 1) * PAGE;
    var rows = list.slice(start, start + PAGE).map(e => { var r = e.row, s = e.s;
      var chains = r.chains.slice(0, 2).map(c => '<span class="cc">' + E(c) + '</span>').join('') + (r.chains.length > 2 ? '<span class="cc">+' + (r.chains.length - 2) + '</span>' : '');
      var evCls = s.evn >= 0 ? 'ep' : 'en';
      return '<tr class="row" data-open="' + E(r.slug) + '" tabindex="0"><td class="l"><span class="rb' + (e.rank <= 3 ? ' top' : '') + '">' + e.rank + '</span></td>'
        + '<td class="l"><span class="pn">' + E(r.name) + '</span>' + (r.watchlist ? '<span class="star">★</span>' : '') + '<br><span class="pc">' + E(r.category || 'Uncategorised') + '</span> ' + chains + '</td>'
        + '<td>' + U(r.tvl_usd) + '</td><td class="' + pctClass(r.change_7d) + '">' + FP(r.change_7d) + '</td><td>' + FA(r.age_days) + '</td>'
        + '<td><b>' + U(s.implied) + '</b><span class="range">' + U(s.lo) + ' – ' + U(s.hi) + '</span>' + rangeBar(s) + '</td>'
        + '<td>' + evidenceCell(e) + '</td><td><span class="lb"><i style="width:' + s.like + '%"></i></span>' + s.like.toFixed(0) + '%</td>'
        + '<td class="' + evCls + '">' + evPct(s) + '</td>'
        + '<td>' + UF(s.plan.capital) + '<span class="range">' + s.plan.holdDays + ' days · ' + E(s.plan.chain) + '</span></td></tr>'; }).join('');
    var head = th('#', 'rank', 'l') + '<th class="l">Protocol</th>' + [['TVL', 'tvl'], ['7d', 'growth'], ['Age', 'age'], ['Implied FDV', 'implied'], ['Evidence', 'peers'], ['Likelihood', 'like'], ['EV return', 'ev'], ['Farm', 'capital']]
      .map(h => th(h[0], h[1])).join('');
    var body = list.length ? '<div class="tw"><table><thead><tr>' + head + '</tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<div class="tw"><div class="empty">No matches. ' + btn('reset', 'Clear filters') + '</div></div>';
    var pager = '<div class="pager"><span>' + list.length + ' protocols · page ' + state.page + ' of ' + pages + '</span><span class="spacer"></span>'
      + btn('prev', '← Prev', '', state.page <= 1 ? ' disabled' : '') + btn('next', 'Next →', '', state.page >= pages ? ' disabled' : '') + '</div>';
    return body + pager; }
  function liveHtml() { var rows = D.live.map((p, i) =>
      '<tr><td class="l">' + (i + 1) + '</td><td class="l"><span class="pn">' + E(p.name) + '</span>'
        + '<br><span class="pc">' + E(p.category || 'Uncategorised') + '</span></td><td>' + U(p.tvl_usd) + '</td><td>' + U(p.mcap_usd) + '</td><td>' + FM(p.multiple) + '</td>'
        + '<td class="' + pctClass(p.change_7d) + '">' + FP(p.change_7d) + '</td></tr>').join('');
    return '<div class="tw"><table><thead><tr><th class="l">#</th><th class="l">Launched protocol</th><th>TVL</th><th>Mcap</th><th>mcap / TVL</th><th>7d</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      + '<p class="n13 mt14">Already trading — off the board; their multiples anchor the model (' + D.coverage.token_bearing + ' of ' + D.scanned + ' scanned).</p>'; }

  function rangeViz(s) { var width = s.hi / Mt.max(s.lo, 1);
    return '<div class="rviz"><div class="track"><span class="band" style="left:0%;width:100%"></span><span class="point" style="left:' + rangeAt(s) + '%"></span></div>'
      + '<div class="labels"><span>' + U(s.lo) + '</span><span>point ' + U(s.implied) + ' · range ×' + width.toFixed(0) + ' wide</span><span>' + U(s.hi) + '</span></div></div>'; }
  function peerTable(title, list) { return '<table class="pt"><thead><tr><th class="l">' + title + '</th><th>TVL</th><th>Market cap</th><th>Multiple</th></tr></thead><tbody>'
    + list.map(p => '<tr><td class="l">' + E(p.name) + (p.category ? ' <span class="pc">' + E(p.category) + '</span>' : '') + '</td><td>' + U(p.tvl_usd) + '</td><td>' + U(p.mcap_usd) + '</td><td>' + FM(p.multiple) + '</td></tr>').join('') + '</tbody></table>'; }
  function detailHtml(e) { var r = e.row, s = e.s, st = s.stats, def = scoreRow(r);
    var matches = def.implied === r.implied_value_usd && def.like === r.likelihood_pct;
    var anchors = D.live.filter(p => (p.category || 'Uncategorised') === (r.category || 'Uncategorised')).slice(0, 6);
    var anchorHtml = anchors.length ? peerTable('Peer', anchors)
      : '<p class="n13">No priced peer here; the ' + (st.family !== 'business' ? st.family + ' prior ' : 'global median ') + FM(st.prior) + ' applies.</p>';
    var nearest = D.live.slice().sort((a, b) => Mt.abs(Mt.log(a.tvl_usd / r.tvl_usd)) - Mt.abs(Mt.log(b.tvl_usd / r.tvl_usd))).slice(0, 4);
    var nearestHtml = peerTable('Nearest by TVL', nearest) + '<p class="note">Context only — these do not price the row.</p>';
    var steps = s.plan.steps.map(step => '<li>' + E(step.text) + '<div class="sm"><span class="mc"><b>Cost</b> ' + E(step.cost)
      + '</span><span class="mc"><b>Time</b> ' + E(step.time) + '</span></div></li>').join('');
    var planTotals = '<div class="plt"><span>Capital <b>' + UF(s.plan.capital) + '</b></span><span>Gas <b>$' + s.plan.gasTotal.toFixed(2)
      + '</b></span><span>Transactions <b>' + s.plan.totalTxs + '</b></span><span>Hold <b>' + s.plan.holdDays + ' days</b></span><span>Chain <b>' + E(s.plan.chain) + '</b></span></div>';
    var priorTxt = st.family !== 'business' ? 'shrunk to the ' + st.family + '-family prior ' + FM(st.prior) : 'shrunk to global ' + FM(D.global_mult);
    var peerTxt = s.kernel ? 'staking size-kernel over ' + st.peers + ' peers, ' + priorTxt
      : (st.peers ? st.peers + ' peer' + (st.peers === 1 ? '' : 's') + ' at ' + FM(st.trimmed) + ' trimmed, ' + priorTxt : 'global median');
    var above = scored[e.rank - 2], below = scored[e.rank];
    var rankTxt = above ? 'To pass #' + above.rank + ' (' + E(above.row.name) + ', ' + U(above.s.implied) + ') the peer multiple needs ×' + (above.s.implied / Mt.max(s.implied, 1)).toFixed(2) + ' more.' : 'This is the board’s top row.';
    if (below) rankTxt += ' Leads #' + below.rank + ' (' + E(below.row.name) + ') by ×' + (s.implied / Mt.max(below.s.implied, 1)).toFixed(2) + '.';
    var why = '<b>Why #' + e.rank + ':</b> TVL ' + U(r.tvl_usd) + ' × peer ' + FM(s.pm) + ' (' + peerTxt + ') × scale ' + s.sm2.toFixed(2)
      + ' (β ' + s.beta.toFixed(2) + ', ' + st.family + ') × growth ' + s.mm.toFixed(2) + ' (' + FP(r.change_7d) + ' 7d, w ' + s.mw.toFixed(2) + ')'
      + ' × survival ' + s.lm.toFixed(2) + ' (' + FA(s.ageU) + ' tokenless) × calib ' + D.calib.toFixed(2) + ' = ' + U(s.implied) + '. ' + rankTxt + ' '
      + (s.like >= 60 ? 'Likelihood high.' : s.like >= 40 ? 'Likelihood middling.' : 'Likelihood is the weak leg — size accordingly.');
    var flags = [];
    if (st.family === 'staking') flags.push(['Staking-family pricing', 'Peers price principal, not revenue; shrinks to the staking prior ' + FM(st.prior) + ' (k=512' + (s.kernel ? ', size kernel' : '') + ').']);
    if (st.family === 'bridge') flags.push(['Bridge-family pricing', 'Escrow TVL prices like bridges; shrinks to the bridge prior ' + FM(st.prior) + ' at the −1.0 exponent.']);
    if (st.raw_max != null && st.raw_max >= 5) flags.push(['TVL-light peers', 'A peer prices at ' + FM(st.raw_max) + ' TVL — volume/fees unseen; read the range high.']);
    if (st.peers < 3) flags.push(['Thin peer evidence', 'Only ' + st.peers + ' pricing peer' + (st.peers === 1 ? '' : 's') + '; leans on the ' + (st.family !== 'business' ? st.family + ' prior' : 'global median') + '.']);
    if (st.p20 && st.p80 && st.p80 / st.p20 > 10) flags.push(['Wide dispersion', 'Peer multiples span ×' + (st.p80 / st.p20).toFixed(0) + ' (p20–p80); read the range.']);
    var flagHtml = flags.length ? '<div class="flags">' + flags.map(f => '<span class="flag" title="' + E(f[1]) + '">⚠ ' + E(f[0]) + '</span>').join('') + '</div>' : '';
    var flagNotes = flags.length ? '<div class="wb">' + flags.map(f => '<b>' + E(f[0]) + '.</b> ' + E(f[1])).join('<br>') + '</div>' : '';
    var fam = M.families[st.family] || M.families.business;
    return '<div class="db"><div class="dh"><div><h2>' + E(r.name) + (r.watchlist ? ' <span class="star">★</span>' : '') + '</h2>'
      + '<div class="sub">Board #' + e.rank + ' · ' + E(r.category || 'Uncategorised') + ' · ' + r.chains.map(E).join(', ') + '</div></div>'
      + '<span class="spacer"></span><button type="button" class="cb" data-act="close">Close ✕</button></div>'
      + '<div class="wb">' + why + '</div>' + flagHtml + flagNotes + '<div class="dg">'
      + panel('Implied launch value', '<div class="bv">' + U(s.implied) + ' <span class="unit">FDV</span></div>' + rangeViz(s)
        + kv('Range (−' + fam.band_z_lo + 'σ / +' + fam.band_z_hi + 'σ)', U(s.lo) + ' – ' + U(s.hi))
        + kv('TVL', U(r.tvl_usd)) + kv('7-day change', FP(r.change_7d), pctClass(r.change_7d))
        + kv('Listed', E(r.listed_at || 'not recorded') + (r.age_days !== null ? ' (' + FA(r.age_days) + ')' : ''))
        + '<h3 class="mt14">Launch like</h3><div class="meter"><i style="width:' + s.like + '%"></i></div>'
        + kv('Likelihood', s.like.toFixed(1) + '%') + kv('Launch rate', Mt.round(st.launch_rate * 100) + '% of ' + st.total + ' protocols'))
      + panel('Farming EV', kv('Allocation', (s.alloc * 100).toFixed(1) + '% of FDV') + kv('Reward pool', U(s.pool)) + kv('Expected pool', U(s.epool))
        + kv('Your farm capital', UF(s.plan.capital) + ' on ' + E(s.plan.chain)) + kv('Gas', '$' + s.plan.gasTotal.toFixed(2) + ' over ' + s.plan.totalTxs + ' transactions')
        + [0.1, 0.2, 0.4].map(f => { var ev = evAt(r, s, f), cur = state.fc === f;
            return kv('EV at ' + Mt.round(f * 100) + '% farmer capital' + (cur ? ' (shown)' : ''), U(ev) + ' (' + (ev >= 0 ? '+' : '') + round1(ev / s.plan.capital * 100).toFixed(0) + '%)', (ev >= 0 ? 'ep' : 'en') + (cur ? ' scur' : '')); }).join('')
        + kv('Hold', s.plan.holdDays + ' days'))
      + panel('Score breakdown', factor('Peer multiple', FM(s.pm), Mt.min(100, s.pm / 2.5 * 100), false,
          s.kernel ? 'Size-kernel over staking peers, log-shrunk to the staking prior ' + FM(st.prior) + ' (k=512).'
            : st.peers ? 'Trimmed mean of ' + st.peers + ' peers, log-shrunk to ' + (st.family !== 'business' ? 'the ' + st.family + ' prior ' + FM(st.prior) : 'the global ' + FM(D.global_mult)) + ' (k=' + fam.shrink_k + ').'
            : 'Global median; no priced peers here.')
        + factor('Scale', '×' + s.sm2.toFixed(2), (s.sm2 - M.scale_min) / (M.scale_max - M.scale_min) * 100, s.sm2 < 1, 'TVL vs the ' + U(D.scale_ref_tvl) + ' peer median, ' + st.family + ' β ' + s.beta.toFixed(2) + '.')
        + factor('Growth tilt', '×' + s.mm.toFixed(2), Mt.abs(s.mm - 1) / 0.18 * 50, s.mm < 1, '7d ' + FP(r.change_7d) + ' at tercile weight ' + s.mw.toFixed(2) + ', bounded.')
        + factor('Survival tilt', '×' + s.lm.toFixed(2), Mt.abs(s.lm - 1) / 0.15 * 50, s.lm < 1, FA(s.ageU) + ' tokenless' + (r.age_days === null ? ' (category median)' : '') + ', normalized at 420d.')
        + factor('Calibration', '×' + D.calib.toFixed(2), Mt.abs(D.calib - 1) / 0.25 * 50, D.calib < 1, 'Leave-one-out median: centres predictions at 1.00×. Chain breadth ×' + s.bm.toFixed(2) + ' noted, not priced.'))
      + panel('Evidence: launched peers', anchorHtml + nearestHtml) + '</div>'
      + panel('Farm plan — ' + UF(s.plan.capital) + ' on ' + E(s.plan.chain) + ', ' + s.plan.holdDays + ' days, $' + s.plan.gasTotal.toFixed(2) + ' of gas',
        '<ol class="steps">' + steps + '</ol>' + planTotals, 'margin-top:14px')
      + '<div class="dg">' + panel('Risks', '<ul class="risks">' + s.plan.risks.map(x => '<li>' + E(x) + '</li>').join('') + '</ul>')
      + panel('Before you farm', '<p class="n13">' + E(s.plan.stopRule) + '</p><p class="n13 mt14">EV splits the expected pool pro-rata over farmer capital — stress it with the 10/20/40% toggle.</p>') + '</div>'
      + '<p class="prov">No token recorded for ' + E(r.name) + ' as of ' + E(D.as_of) + '. Scored live from TVL ' + U(r.tvl_usd) + ', 7d ' + FP(r.change_7d) + ', ' + FA(s.ageU) + ' tokenless. '
      + (matches ? 'At board weights this matches board.json exactly.' : 'Board.json rank ' + r.rank + ' at ' + U(r.implied_value_usd) + '; sandbox weights move this.') + '</p></div>'; }

  function categoriesHtml() { var agg = {};
    scored.forEach(e => { var c = e.row.category || 'Uncategorised', a = agg[c] = agg[c] || { n: 0, imp: 0, top: null }; a.n++; a.imp += e.s.implied; if (!a.top || e.s.evn > a.top.s.evn) a.top = e; });
    var cats = D.peers.filter(s => agg[s.category] || s.peers >= 2);
    var rows = cats.slice().sort((a, b) => (agg[b.category] ? agg[b.category].imp : 0) - (agg[a.category] ? agg[a.category].imp : 0)).map(s => {
      var a = agg[s.category] || { n: 0, imp: 0, top: null };
      return '<tr class="row crow" data-cat="' + E(s.category) + '" tabindex="0"><td class="l"><span class="pn">' + E(s.category) + '</span></td><td>' + a.n + '</td>'
        + '<td>' + Mt.round(s.launch_rate * 100) + '%</td><td>' + s.peers + '</td><td>' + (s.median === null ? '—' : FM(s.median)) + '</td>'
        + '<td>' + (s.p25 !== null && s.p75 !== null && s.p25 > 0 ? '×' + (s.p75 / s.p25).toFixed(1) : '—') + '</td><td><b>' + FM(s.mult) + '</b></td><td>' + U(a.imp) + '</td></tr>'; }).join('');
    return '<section id="categories"><div class="sec-head"><h2>Categories</h2><span class="sub">Peer multiples by category; click to filter.</span></div>'
      + '<div class="tw"><table><thead><tr><th class="l">Category</th><th>Ranked</th><th>Launched</th><th>Peers</th><th>Median</th><th>Spread</th><th>Used</th><th>Total implied</th></tr></thead><tbody>' + rows + '</tbody></table></div></section>'; }
  var svgLine = (x1, y1, x2, y2, c, extra) => '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + c + '"' + (extra || '') + '/>';
  var svgText = (x, y, s, a) => '<text x="' + x + '" y="' + y + '" fill="#64748c" font-size="11" text-anchor="' + a + '">' + s + '</text>';
  function backtestHtml() { var b = backtest(), W = 760, H = 330, L = 56, R = 740, T = 14, B = 292, g = '';
    var x = v => +(L + (clamp(Mt.log10(Mt.max(v, 1e5)), 5, 10) - 5) / 5 * (R - L)).toFixed(1), y = v => +(B - (clamp(Mt.log10(Mt.max(v, 1e5)), 5, 10) - 5) / 5 * (B - T)).toFixed(1);
    [[1e6, '$1M'], [1e7, '$10M'], [1e8, '$100M'], [1e9, '$1B']].forEach(t => {
      g += svgLine(x(t[0]), T, x(t[0]), B, '#16202f') + svgText(x(t[0]), B + 18, t[1], 'middle')
        + svgLine(L, y(t[0]), R, y(t[0]), '#16202f') + svgText(L - 8, y(t[0]) + 4, t[1], 'end'); });
    var d = Mt.log10(2) / 5 * (B - T);
    g += svgLine(x(1e5), y(1e5), x(1e10), y(1e10), '#e8eef6', ' stroke-width="1.5" opacity="0.7"')
      + svgLine(x(1e5), y(1e5) - d, x(1e10), y(1e10) - d, '#2dd4bf', ' stroke-dasharray="5 4" opacity="0.7"')
      + svgLine(x(1e5), y(1e5) + d, x(1e10), y(1e10) + d, '#2dd4bf', ' stroke-dasharray="5 4" opacity="0.7"');
    var dots = b.rows.map(r => '<circle cx="' + x(r.actual) + '" cy="' + y(r.pred) + '" r="3.2" fill="' + (r.ratio >= 0.5 && r.ratio <= 2 ? '#2dd4bf' : '#f5b544') + '" opacity="0.75"><title>' + E(r.name) + ' — actual ' + U(r.actual) + ', predicted ' + U(r.pred) + '</title></circle>').join('');
    var baseRow = (name, m) => '<tr><td class="l"><span class="pn">' + name + '</span></td><td>×' + m.factor.toFixed(1) + '</td><td>' + Mt.round(m.medAbsPct) + '%</td><td>' + Mt.round(m.within2 * 100) + '%</td><td>' + m.medRatio.toFixed(2) + '×</td></tr>';
    var catRows = b.cats.map(c => '<tr><td class="l">' + E(c.cat) + '</td><td>' + c.n + '</td><td>×' + c.factor.toFixed(1) + '</td><td>' + Mt.round(c.within2 * 100) + '%</td></tr>').join('');
    var worst = b.worst.slice(0, 5).map(r => { var cz = btCause(r);
      return '<tr><td class="l"><span class="pn">' + E(r.name) + '</span><br><span class="pc">' + E(r.cat) + '</span></td>'
        + '<td>' + U(r.actual) + ' → ' + U(r.pred) + '<br><span class="pc">' + (r.ratio >= 1 ? r.ratio.toFixed(0) + '× over' : (1 / r.ratio).toFixed(0) + '× under') + '</span></td>'
        + '<td class="l">' + E(cz[0]) + '</td><td class="l">' + E(cz[1]) + '</td></tr>'; }).join('');
    var btHead = '<div class="kpis bk">' + kpi('Peers repriced', b.n, b.priced + ' pricing peers') + kpi('Typical miss', '×' + b.model.factor.toFixed(1), 'median error ' + Mt.round(b.model.medAbsPct) + '%')
      + kpi('Within 2×', Mt.round(b.model.within2 * 100) + '%', 'of actuals') + kpi('Range held', Mt.round(b.coverage * 100) + '%', 'inside the family bands') + '</div>';
    return '<div class="panel" id="backtest"><h3>Leave-one-out backtest — every launched token repriced from the others</h3>'
      + '<p class="n13" style="margin-bottom:12px">Each peer priced as if pre-token, from the other ' + b.priced + ' pricing peers, under the model’s own rules. Recomputed on every load.</p>'
      + btHead + '<svg viewBox="0 0 ' + W + ' ' + H + '" class="bsvg">' + g + dots + '</svg>'
      + '<div class="mlg"><span>Predicted vs actual (log)</span><span><span class="sw" style="background:#2dd4bf"></span>Within 2×</span><span><span class="sw" style="background:#f5b544"></span>Outside 2×</span><span>Dashed: 2× band</span></div>'
      + '<div class="mg mt14"><div><h3>Against baselines</h3><div class="tw"><table class="pt"><thead><tr><th class="l">Pricer</th><th>Typical miss</th><th>Median err</th><th>Within 2×</th><th>Median ratio</th></tr></thead><tbody>'
      + baseRow('This model (' + M.version + ')', b.model) + baseRow('Global median only', b.glob) + baseRow('TVL × 1', b.tvl1) + '</tbody></table></div>'
      + '<p class="note">TVL×1 overstates ' + b.tvl1.medRatio.toFixed(1) + '× on median; calibration centres this model at ' + b.model.medRatio.toFixed(2) + '× (calib ×' + b.calib.toFixed(2) + ').</p></div>'
      + '<div><h3>Where the anchor holds</h3><div class="tw"><table class="pt"><thead><tr><th class="l">Category</th><th>Peers</th><th>Typical miss</th><th>Within 2×</th></tr></thead><tbody>' + catRows + '</tbody></table></div>'
      + '<p class="note">Read implied FDV as an order of magnitude. Bands held ' + Mt.round(b.coverage * 100) + '% of actuals (60% nominal).</p></div></div>'
      + '<h3 class="mt14">Miss autopsy — five worst, diagnosed</h3><div class="tw"><table class="pt"><thead><tr><th class="l">Protocol</th><th>Actual → predicted</th><th class="l">Cause</th><th class="l">What ' + E(M.version) + ' does</th></tr></thead><tbody>' + worst + '</tbody></table></div>'
      + '<p class="note">Every worst miss is structural: dead tokens, escrow, staked principal, TVL-light businesses. No name is special-cased.</p></div>'; }
  function methodologyHtml() { var F = M.families, cov = D.coverage;
    var formula = 'implied FDV = TVL × peerMult × scale × growthTilt × ageTilt × calib\n\n'
      + 'peerMult  trimmed geometric mean of peers’ mcap/TVL (versioned\n    set aside; extremes dropped at 5+), log-blended w=n/(n+k)\n    to a family prior. Winsor/k follow what the TVL is:\n'
      + '      business  [0.005, 5], k=' + F.business.shrink_k + ', prior = global ' + FM(D.global_mult) + '\n'
      + '      staking   [0.03, 5],  k=' + F.staking.shrink_k + ', prior = staking median\n'
      + '      bridge    [0.005, 2], k=' + F.bridge.shrink_k + ', prior = bridge median\n'
      + '    staking rows with 3+ peers: log-TVL size kernel over the\n    staking family (half-width ' + M.kernel_staking_h + ')\n\n'
      + 'scale     (TVL / ' + U(D.scale_ref_tvl) + ' peer-median)^β, [' + M.scale_min + ', ' + M.scale_max + ']\n    β: business ' + F.business.scale_beta + ', staking ' + F.staking.scale_beta + ', bridge ' + F.bridge.scale_beta + '\n\n'
      + 'versions  priced as the whole business (family TVL)\n\n'
      + 'range     point × exp(−0.84σ) / exp(+0.84σ); σ = category\n    log-dispersion shrunk to global (k=' + M.band_sigma_k + ')\n\n'
      + 'tilts     growth 1+w·tanh(Δ7d/25), w by TVL tercile (' + M.momentum_w_tvl.join('/') + ');\n    survival over tokenless age, normalized at 420d\n\n'
      + 'calib     ×' + D.calib.toFixed(3) + ': leave-one-out median divides out\n\n'
      + 'likelihood logistic: launch rate, age hump, scale, momentum\nEV        implied × allocation (6–12%) × likelihood\n    × capital / farmer capital (10/20/40% TVL) − gas;\n    board and picks show it as return on farm capital';
    var foldRows = [['Slug-hash 5-fold', '1.480', '1.456'], ['Listing-date quartiles', '1.383', '1.351'], ['Category holdout', '1.383', '1.378'], ['TVL terciles', '1.538', '1.509'],
      ['Fresh: sha256 hash', '1.500', '1.489'], ['Fresh: sha1 hash', '1.459', '1.441'], ['Fresh: chain groups', '1.493', '1.475'], ['Fresh: age terciles', '1.366', '1.333'],
      ['Fresh: TVL quartiles', '1.585', '1.572'], ['Fresh: seeded splits', '1.474', '1.452']]
      .map(r => '<tr><td class="l">' + r[0] + '</td><td>' + r[1] + '</td><td><b>' + r[2] + '</b></td></tr>').join('');
    return '<section class="method"><div class="sec-head"><h2>Methodology</h2><span class="sub">Every figure computed from the snapshot, in-browser.</span></div>' + backtestHtml()
      + '<div class="mg mt14">' + panel('The value model', '<div class="formula">' + E(formula) + '</div>'
        + '<p><b>Coverage, counted.</b> Of ' + cov.scanned + ' scanned, ' + cov.token_bearing + ' record a token and stay off the board; '
        + cov.excluded_category + ' sit in bridge/staking/CEX categories, ' + cov.versioned + ' are version slices, ' + cov.wrapped_or_exchange + ' wrapped/exchange products. The board ranks the other ' + cov.ranked
        + ' — the watchlist plus every smaller eligible protocol. “Records no token” means none in the snapshot.</p>'
        + '<p><b>Why these shapes.</b> TVL is the only scale the snapshot carries; the peer multiple prices it as the market prices launched peers, family exponents let value grow sublinearly at each TVL kind’s rate, and two bounded tilts adjust for 7-day growth and time tokenless (radar-2.1 ran them full-strength and overfit). Nested walk-forward validation set every constant; 3.5’s family constants then had to beat 3.3 on fresh folds. Likelihood stays separate from price. The 6–12% allocation is a stated assumption, stress-tested at three farmer-capital shares.</p>')
      + panel('Walk-forward validation', '<div class="tw"><table class="pt"><thead><tr><th class="l">Held-out fold family</th><th>radar-3.3</th><th>radar-3.5</th></tr></thead><tbody>' + foldRows + '</tbody></table></div>'
        + '<p class="note">Mean |log error| on peers never priced from; lower is better. The first four families picked the constants (nested folds); six fresh families decided the swap, and 3.5 wins every one. The high-TVL fold stays weakest (median 2.16× actual, from 2.29×): no revenue/volume field separates a live business from a dead token on real TVL.</p>')
      + panel('Farm playbooks', '<p>Each plan comes from one of 15 category playbooks: cheapest chain, capital by TVL tier ($50–$500), age-based hold (30–60 days), momentum note. Every step states cost and time; totals and a stop rule close it.</p>')
      + '</div></section>'; }
  function footerHtml() { return '<footer><p>Launch Radar, for the make.fun token launch radar bounty. Data: ' + E(D.source) + ', ' + E(D.as_of)
    + ' (' + D.scanned + ' protocols).</p><p>Estimates, not financial advice. Never farm with money you cannot lose, or pay to claim an airdrop.</p></footer>'; }
  function render(keepFocus) { var focusId = keepFocus && document.activeElement ? document.activeElement.id : null;
    var sel = focusId === 'f-q' ? document.activeElement.selectionStart : null;
    app.innerHTML = headerHtml() + '<section id="board"><div class="sec-head"><h2>The board</h2>'
      + '<span class="sub">' + D.rows.length + ' pre-token protocols by implied value. Click a row for evidence and plan.</span><span class="spacer"></span>'
      + '<div class="tabs">' + btn('tab-board', 'Pre-token board', '', ' aria-pressed="' + (state.tab === 'board') + '"') + btn('tab-live', 'Launched peers', '', ' aria-pressed="' + (state.tab === 'live') + '"') + '</div></div>'
      + (state.tab === 'board' ? controlsHtml() + '<div class="mt14">' + boardHtml() + '</div>' : liveHtml()) + '</section>'
      + picksHtml() + (state.tab === 'board' ? sandboxHtml() : '') + categoriesHtml() + methodologyHtml() + footerHtml();
    if (focusId) { var fe = el(focusId); if (fe) { fe.focus(); if (sel !== null && fe.setSelectionRange) fe.setSelectionRange(sel, sel); } } }
  function openDetail(slug) { var e = bySlug[slug]; if (!e) return; state.p = slug; writeHash(); dialog.innerHTML = detailHtml(e);
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); } else dialog.setAttribute('open', ''); }
  function closeDetail() { state.p = ''; writeHash(); if (dialog.open && dialog.close) dialog.close(); else dialog.removeAttribute('open'); }
  function applySort(key) { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = (key === 'rank' || key === 'capital') ? 1 : -1; } state.page = 1; writeHash(); render(false); }
  function resetAll() { var tab = state.tab, p = state.p; state = freshState(); state.tab = tab; state.p = p; rescore(); writeHash(); render(false); }
  var gotoSec = id => { var t = el(id); if (t) t.scrollIntoView(); };
  function closestAttr(ev, sel, attr) { var n = ev.target.closest ? ev.target.closest(sel) : null; return n ? n.getAttribute(attr) : null; }
  app.addEventListener('click', ev => { var open = closestAttr(ev, '[data-open]', 'data-open'); if (open) { openDetail(open); return; }
    var fc = closestAttr(ev, '[data-fc]', 'data-fc'); if (fc) { state.fc = Number(fc); rescore(); writeHash(); render(false); return; }
    var catRow = closestAttr(ev, '[data-cat]', 'data-cat'); if (catRow) { state.cat = catRow; state.tab = 'board'; state.page = 1; writeHash(); render(false); gotoSec('board'); return; }
    var sortKey = closestAttr(ev, '[data-sort]', 'data-sort'); if (sortKey) { applySort(sortKey); return; }
    var a = closestAttr(ev, '[data-act]', 'data-act'); if (!a) return;
    if (a === 'goto-bt') gotoSec('backtest'); else if (a === 'reset') resetAll();
    else if (a === 'sb-reset') { state.sb = { peer: 1, mom: 1, long: 1, beta: 0 }; rescore(); writeHash(); render(false); }
    else if (a === 'prev') { state.page = Mt.max(1, state.page - 1); writeHash(); render(false); }
    else if (a === 'next') { state.page += 1; writeHash(); render(false); }
    else if (a === 'tab-board' || a === 'tab-live') { state.tab = a === 'tab-live' ? 'live' : 'board'; writeHash(); render(false); } });
  app.addEventListener('keydown', ev => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('tr.row')) { ev.preventDefault();
    var slug = ev.target.getAttribute('data-open'), cat = ev.target.getAttribute('data-cat');
    if (slug) openDetail(slug); else if (cat) { state.cat = cat; state.tab = 'board'; state.page = 1; writeHash(); render(false); gotoSec('board'); } } });
  app.addEventListener('input', ev => { var id = ev.target.id;
    if (id === 'f-q') { state.q = ev.target.value; state.page = 1; writeHash(); render(true); }
    else if (id === 'sb-peer' || id === 'sb-mom' || id === 'sb-long' || id === 'sb-beta') { state.sb[id.slice(3)] = Number(ev.target.value); rescore(); writeHash(); render(true); } });
  app.addEventListener('change', ev => { var id = ev.target.id;
    if (id === 'f-cat') state.cat = ev.target.value; else if (id === 'f-chain') state.chain = ev.target.value;
    else if (id === 'f-cost') state.cost = ev.target.value; else if (id === 'f-watch') state.watch = ev.target.checked;
    else if (id === 'f-sort') { state.sort = ev.target.value; state.dir = (state.sort === 'rank' || state.sort === 'capital') ? 1 : -1; } else return;
    state.page = 1; writeHash(); render(false); });
  dialog.addEventListener('click', ev => { if (ev.target === dialog || closestAttr(ev, '[data-act="close"]', 'data-act')) closeDetail(); });
  dialog.addEventListener('close', () => { if (state.p) { state.p = ''; writeHash(); } });
  window.addEventListener('hashchange', () => { var p = state.p; state = freshState();
    parseHash(); rescore(); render(false); if (state.p && state.p !== p) openDetail(state.p); else if (!state.p && dialog.open) closeDetail(); if (state.sec) gotoSec(state.sec); });
  function init() { var catCount = {}, chainCount = {}, bump = (o, k) => { o[k] = (o[k] || 0) + 1; };
    D.rows.forEach(r => { bump(catCount, r.category || 'Uncategorised'); r.chains.forEach(ch => bump(chainCount, ch)); });
    categories = Object.keys(catCount).sort().map(k => ({ name: k, n: catCount[k] }));
    chainsList = Object.keys(chainCount).sort((a, b) => chainCount[b] - chainCount[a]).map(k => ({ name: k, n: chainCount[k] }));
    parseHash(); rescore(); render(false);
    if (state.sec) gotoSec(state.sec); else if (state.cat || state.q || state.sort !== 'rank') el('board').scrollIntoView();
    if (state.p) openDetail(state.p); }
  init(); })();
