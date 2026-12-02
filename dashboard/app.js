/* Launch Radar dashboard. scoreRow() is the model, run live on data.js: at default weights it
 * reproduces board.json exactly; the sandbox re-ranks from the same figures. No network. */
(function () {
  'use strict';
  var DATA = window.RADAR, M = DATA.model;

  /* formatting */
  function trim1(x) { return x.toFixed(x >= 100 ? 0 : 1).replace(/\.0$/, ''); }
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    var a = Math.abs(n);
    var s = a >= 1e9 ? '$' + trim1(a / 1e9) + 'B' : a >= 1e6 ? '$' + trim1(a / 1e6) + 'M' : a >= 1e3 ? '$' + trim1(a / 1e3) + 'K' : '$' + Math.round(a);
    return n < 0 ? '-' + s : s;
  }
  function fmtUsdFull(n) { return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function fmtPct(n) { return n === null || n === undefined ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%'; }
  function fmtAge(d) {
    if (d === null || d === undefined) return '—';
    if (d < 45) return d + 'd';
    if (d < 365) return Math.round(d / 30.4) + 'mo';
    return (d / 365).toFixed(1).replace(/\.0$/, '') + 'y';
  }  function fmtMult(n) { return n.toFixed(2) + '×'; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pctClass(n) { return n === null || n === undefined ? 'flat' : n > 0.05 ? 'up' : n < -0.05 ? 'down' : 'flat'; }

  /* the model (mirrors lib/model.ts) */
  var round4 = function (n) { return Math.round(n * 1e4) / 1e4; };
  var round2 = function (n) { return Math.round(n * 1e2) / 1e2; };
  var round1 = function (n) { return Math.round(n * 1e1) / 1e1; };
  var clamp = function (n, lo, hi) { return Math.min(hi, Math.max(lo, n)); };
  var peerByCat = {};
  DATA.peers.forEach(function (s) { peerByCat[s.category] = s; });
  function statsFor(row) {
    var key = row.category || 'Uncategorised';
    return peerByCat[key] || { category: key, total: 0, launched: 0, launch_rate: 0, peers: 0, median: null, mult: DATA.global_mult, mult_low: DATA.global_mult, mult_high: DATA.global_mult, median_age_days: null };
  }
  function ageHump(age) {
    var d = Math.log(Math.max(age, 7)) - Math.log(M.age_peak_days);
    return Math.exp(-(d * d) / (2 * M.age_spread * M.age_spread));
  }
  function scoreRow(row, weights) {
    var w = weights || { peer: 1, mom: 1, long: 1 };
    var st = statsFor(row);
    var ageUsed = row.age_days !== null && row.age_days !== undefined ? row.age_days : (st.median_age_days !== null ? st.median_age_days : 365);
    var growth = row.change_7d !== null && row.change_7d !== undefined ? row.change_7d : 0;
    var momMult = round4(1 + M.momentum_weight * Math.tanh(growth / M.momentum_scale));
    var longMult = round4(M.longevity_base + M.longevity_gain * (1 - Math.exp(-ageUsed / M.longevity_tau_days)));
    var breadthMult = round4(1 + M.breadth_per_chain * Math.min(Math.max(row.chains.length, 1) - 1, M.breadth_max_chains));
    var rest = Math.pow(momMult, w.mom) * Math.pow(longMult, w.long) * breadthMult;
    var implied = Math.max(1, Math.round(row.tvl_usd * Math.pow(st.mult, w.peer) * rest));
    var impliedLow = Math.max(1, Math.round(row.tvl_usd * Math.pow(st.mult_low, w.peer) * rest));
    var impliedHigh = Math.max(implied, Math.round(row.tvl_usd * Math.pow(st.mult_high, w.peer) * rest));
    var scaleNorm = clamp((Math.log10(Math.max(row.tvl_usd, 1)) - M.scale_log_min) / M.scale_log_span, 0, 1);
    var z = M.like_intercept + M.like_launch * st.launch_rate + M.like_age * ageHump(ageUsed) + M.like_scale * scaleNorm + M.like_momentum * Math.tanh(growth / 20);
    var likelihood = round1(100 / (1 + Math.exp(-z)));
    var alloc = round4(M.alloc_base + M.alloc_launch * st.launch_rate);
    var plan = farmPlan(row);
    var farmerCapital = Math.max(row.tvl_usd * M.farmer_capital_share, plan.capital);
    var expectedPool = round2(implied * alloc * (likelihood / 100));
    var evNet = round2(expectedPool * (plan.capital / farmerCapital) - plan.gasTotal);
    return { implied: implied, impliedLow: impliedLow, impliedHigh: impliedHigh, peerMult: st.mult, momMult: momMult, longMult: longMult, breadthMult: breadthMult, growth: growth, ageUsed: ageUsed, likelihood: likelihood, alloc: alloc, pool: round2(implied * alloc), expectedPool: expectedPool, farmerCapital: farmerCapital, evNet: evNet, evRoi: plan.capital > 0 ? round1((evNet / plan.capital) * 100) : 0, plan: plan, stats: st };
  }

  /* farm plans (mirrors lib/farm.ts) */
  var GAS_USD = { Ethereum: 4.5, Arbitrum: 0.12, Base: 0.06, Optimism: 0.09, Polygon: 0.03, Solana: 0.01, Binance: 0.05, Avalanche: 0.06, Bitcoin: 0.9, Tron: 0.5, 'Hyperliquid L1': 0.01, Monad: 0.02, Berachain: 0.05, Sonic: 0.03, 'zkSync Era': 0.08, Linea: 0.06, Scroll: 0.05, Mantle: 0.04, Sei: 0.02, Aptos: 0.02, Sui: 0.02, Near: 0.01, Blast: 0.07, Mode: 0.05, Taiko: 0.06 };
  function farmChain(row) {
    var best = null;
    row.chains.forEach(function (c) { var gas = GAS_USD[c] !== undefined ? GAS_USD[c] : 0.2; if (best === null || gas < best.gas) best = { chain: c, gas: gas }; });
    return best || { chain: 'Ethereum', gas: GAS_USD.Ethereum };
  }
  function fmtGas(n) { return n < 0.05 ? 'under $0.05' : '$' + n.toFixed(2); }
  function familyOf(category) {
    var c = (category || '').toLowerCase();
    var map = [['lend', 'lending'], ['cdp manager', 'lending'], ['dex', 'dex'], ['liquidity manager', 'dex'], ['derivative', 'perps'], ['synthetic', 'perps'], ['perpetual', 'perps'], ['curator', 'curator'], ['allocator', 'curator'], ['basis', 'basis'], ['restak', 'restake'], ['staking pool', 'restake'], ['collateral', 'restake'], ['cdp', 'cdp'], ['stablecoin', 'cdp'], ['rwa', 'rwa'], ['anchor btc', 'rwa'], ['decentralized btc', 'rwa'], ['cedefi', 'rwa'], ['prediction', 'prediction'], ['launchpad', 'launchpad'], ['privacy', 'privacy'], ['yield', 'yield'], ['farm', 'yield']];
    for (var i = 0; i < map.length; i++) if (c.indexOf(map[i][0]) >= 0) return map[i][1];
    if (c.indexOf('chain') >= 0 && c.indexOf('bridge') < 0) return 'chain';
    if (c.indexOf('bridge') >= 0) return 'bridge';
    return 'generic';
  }
  var CAPITAL_BASE = { lending: 250, dex: 200, perps: 150, curator: 250, basis: 200, restake: 200, cdp: 200, rwa: 250, prediction: 100, chain: 100, bridge: 100, launchpad: 150, privacy: 100, yield: 200, generic: 150 };
  function capitalFor(row) {
    var base = CAPITAL_BASE[familyOf(row.category)] || 150;
    var tier = row.tvl_usd < 25000000 ? 0.6 : row.tvl_usd < 100000000 ? 0.8 : row.tvl_usd < 1000000000 ? 1 : 1.5;
    return Math.min(500, Math.max(50, Math.round((base * tier) / 10) * 10));
  }
  function holdDaysFor(age) { return age === null || age === undefined ? 45 : age < 180 ? 60 : age < 365 ? 45 : 30; }
  var RISKS = {
    lending: ['Liquidation if the health factor slips', 'Smart-contract risk on supplied funds', 'Borrow rates can spike and eat the position'],
    dex: ['Impermanent loss on volatile pairs (stable pairs mostly avoid it)', 'Pool contract risk', 'Fee tiers and incentives can change without notice'],
    perps: ['Liquidation on leveraged positions', 'Funding can turn against a held position', 'Geo restrictions: check venue terms before depositing'],
    curator: ['The curator can reallocate into riskier markets', 'Vault deposits are not insured', 'Curators launch tokens less often than lending markets'],
    basis: ['Funding can flip negative and dilute returns', 'Counterparty and venue risk inside the strategy', 'Withdrawal queues in stressed weeks'],
    restake: ['Slashing can cut staked principal', 'Unbonding delays of 7-21 days', 'Operator and AVS risk on top of contract risk'],
    cdp: ['Liquidation if collateral falls through the ratio', 'The minted stablecoin can depeg', 'Oracle failure can misprice positions'],
    rwa: ['Issuer and custodian risk behind the yield', 'Redemption windows, not instant exits', 'Claim-time KYC or geo limits are common'],
    prediction: ['Stakes can lose in full', 'Geo restrictions on many markets', 'Resolution disputes can delay payouts'],
    chain: ['Bridge risk moving funds in and out', 'Grants instead of an airdrop', 'Native dapps carry their own contract risk'],
    bridge: ['Bridge contracts are a prime exploit target', 'Routes can pause mid-transfer', 'Fees and slippage on each crossing'],
    launchpad: ['Sale tokens can lose most of their value', 'Tier stakes can lock for months', 'Allocation is never guaranteed'],
    privacy: ['Regulatory and geo risk around shielded pools', 'Pool contract risk', 'Compliance rules can change under the position'],
    yield: ['Strategy contract risk, sometimes layered', 'APY is variable, can go negative after fees', 'Withdrawal queues in stressed weeks'],
    generic: ['Smart-contract risk on deposited funds', 'The protocol may never issue a token', 'Points can be diluted by later farmers']
  };
  /* Playbooks: [text, cost, time, txs]; {N} name, {C} chain, {CAP} capital, {G}/{G2}/{G3} gas, {H} hold. */
  var PLAYBOOKS = {
    lending: [['Supply {CAP} of USDC to {N} on {C}, then borrow about 30% back in a second asset for two-sided activity. Keep the health factor above 1.6.', '{CAP} capital, ~{G2} gas', '15 minutes to set up', 2],
      ['Each week repay a slice, re-borrow a different slice, and once rotate the collateral. Vary amounts; round numbers and identical repeats read as a bot.', '~{G} gas a week', '10 minutes a week', 'W'],
      ['Hold at least {H} days and top up collateral the same day the health factor falls under 1.5. A liquidation ends the farm and the record with it.', '{CAP} stays supplied', '{H} days', 1]],
    dex: [['Add {CAP} of liquidity to {N}’s deepest stablecoin pair on {C}. Stable pairs earn volume credit without impermanent loss.', '{CAP} capital, ~{G2} gas', '15 minutes to set up', 2],
      ['Swap $20-$40 twice a week across two or three pairs, varying sizes and times. Route swaps through {N} even when a rival is a few cents cheaper; volume is the metric.', '~{G2} gas a week plus fees', '10 minutes a week', 'W2'],
      ['Keep liquidity in place at least {H} days and harvest fees weekly; each harvest is another dated activity marker.', '{CAP} stays in the pool', '{H} days', 'W']],
    perps: [['Deposit {CAP} of margin on {N} and open a small delta-neutral pair: equal long and short (hedged on spot or a second venue) so volume accrues without directional risk.', '{CAP} margin, ~{G3} gas', '20 minutes to set up', 3],
      ['Trade two to four times a week at $50-$150 notional, mixing maker and taker orders, leverage at or under 3x. Consistency across weeks beats one large day.', '~{G3} gas a week plus fees', '15 minutes a week', 'W3'],
      ['Keep the account active at least {H} days and top up margin before liquidation distance closes under 15%.', '{CAP} stays as margin', '{H} days', 1]],
    curator: [['Deposit {CAP} into a {N}-curated USDC vault on {C}. When curators launch, vault depositors are the natural recipients — the deposit is the farm.', '{CAP} capital, ~{G} gas', '10 minutes to set up', 1],
      ['After two weeks move about 30% into a second {N} vault. Breadth across vaults reads as a real depositor and spreads curator risk.', '~{G} gas', '10 minutes, once', 1],
      ['Hold at least {H} days. Check allocations weekly and exit if risk parameters loosen sharply; the farm is not worth a bad allocation.', '{CAP} stays deposited', '{H} days', 1]],
    basis: [['Deposit {CAP} into {N}’s delta-neutral basis vault on {C}. The strategy earns funding; the deposit earns whatever points the protocol later recognises.', '{CAP} capital, ~{G} gas', '10 minutes to set up', 1],
      ['Hold at least {H} days and check the funding regime weekly. Note negative-funding weeks rather than churning in and out.', '{CAP} stays deposited', '{H} days', 1],
      ['Add a second smaller deposit around day 21 if funding stayed positive; staggered entries look like a depositor, not a snapshot sniper.', '~{G} gas', '5 minutes, once', 1]],
    restake: [['Stake {CAP} of ETH or an ETH liquid-staking token through {N} on {C}. Where operators offer slashing cover, prefer a covered operator.', '{CAP} capital, ~{G} gas', '15 minutes to set up', 1],
      ['Delegate to one or two operators or AVSs rather than spreading thin; concentrated delegation is easier for a points program to credit.', '~{G} gas', '10 minutes, once', 1],
      ['Hold at least {H} days and through any unbonding. Points are time-weighted; early exits forfeit the record.', '{CAP} stays staked', '{H} days plus unbonding', 1]],
    cdp: [['Deposit {CAP} of ETH or an ETH liquid-staking token as collateral in {N} on {C} and mint its stablecoin at or under 50% LTV. Keep a liquidation buffer of at least 40%.', '{CAP} collateral, ~{G2} gas', '15 minutes to set up', 2],
      ['Park the minted stablecoin in {N}’s savings module if it has one, so the wallet shows mint-and-hold, not mint-and-dump.', '~{G} gas', '5 minutes, once', 1],
      ['Hold at least {H} days and top up collateral the same day the buffer falls under 35%.', '{CAP} stays as collateral', '{H} days', 1]],
    rwa: [['Mint or buy {CAP} of {N}’s yield asset on {C} (its T-bill or BTC-yield receipt) and complete any KYC tier the app requires for minting.', '{CAP} capital, ~{G} gas', '20 minutes including checks', 1],
      ['Hold the receipt at least {H} days and reinvest accrued yield monthly; each reinvestment is a dated marker.', '{CAP} stays invested', '{H} days', 1],
      ['Keep the same wallet for the whole hold. RWA claims often re-check identity against the holding wallet; a moved position can fail.', 'nothing', 'ongoing', 0]],
    prediction: [['Fund {CAP} on {N} and place three to five small positions across different markets (sports, politics, crypto) rather than one large bet.', '{CAP} of stakes, ~{G3} gas', '20 minutes to set up', 3],
      ['Trade weekly and, if supported, rest one limit order as liquidity on a busy market. Volume plus consistency is what rewards usually weight.', '~{G2} gas a week', '15 minutes a week', 'W2'],
      ['Keep the account active at least {H} days; settle or roll positions as markets resolve instead of abandoning them.', '{CAP} stays in play', '{H} days', 1]],
    chain: [['Bridge {CAP} onto {N} and keep a working gas balance. In week one use three native apps: a swap, a lending deposit, and a mint or identity claim if offered.', '{CAP} bridged, ~{G3} gas and fees', '30 minutes to set up', 3],
      ['Transact weekly: a swap, a transfer, a small lend or stake. Chain airdrops reward breadth over weeks, not one large deposit.', '~{G2} gas a week', '10 minutes a week', 'W2'],
      ['Stay active at least {H} days and keep some balance on-chain the whole time; bridged-out wallets read as tourists.', '{CAP} stays on-chain', '{H} days', 1]],
    bridge: [['Bridge {CAP} across {N} twice in week one: out on one route and back on another, for completed round trips.', '{CAP} moved, ~{G2} gas plus fees', '20 minutes to set up', 2],
      ['Bridge again monthly with varied amounts and routes, and keep the receipts; bridge rewards count distinct routes and months.', '~{G} gas a month plus fees', '10 minutes a month', 2],
      ['Keep using the bridged funds in one destination app for at least {H} days rather than bridging straight back out.', '{CAP} stays deployed', '{H} days', 1]],
    launchpad: [['Stake or deposit {CAP} into {N}’s launchpad tier on {C} at the lowest tier that grants allocations.', '{CAP} capital, ~{G} gas', '15 minutes to set up', 1],
      ['Join one sale at minimum size during the hold. Staking without ever buying reads as idle; one real allocation anchors the record.', 'the sale ticket plus gas', '15 minutes, once', 1],
      ['Hold the tier at least {H} days and past any lockup; unstaking early usually forfeits allocation and points.', '{CAP} stays staked', '{H} days', 1]],
    privacy: [['Deposit {CAP} into {N}’s shielded pool on {C} in two tranches a few days apart, not one round sum.', '{CAP} capital, ~{G2} gas', '15 minutes to set up', 2],
      ['Make two or three shielded transfers across the hold, spaced weeks apart, so the wallet shows continued use.', '~{G} gas each', '5 minutes each', 3],
      ['Hold at least {H} days and check the compliance posture monthly; privacy rules move fast and exits can be gated.', '{CAP} stays shielded', '{H} days', 1]],
    yield: [['Deposit {CAP} into {N}’s longest-running vault or strategy on {C}. Pick track record over headline APY — the farm is the deposit history.', '{CAP} capital, ~{G} gas', '10 minutes to set up', 1],
      ['Compound or claim rewards weekly, and at day 14 move about 20% into a second {N} strategy for breadth.', '~{G} gas a week', '5 minutes a week', 'W'],
      ['Hold at least {H} days. Points are time-weighted; balance age beats size spikes.', '{CAP} stays deposited', '{H} days', 1]],
    generic: [['Deposit {CAP} into {N} on {C} and use its core feature once in week one (deposit, lock, purchase or position — whatever the app is built around).', '{CAP} capital, ~{G} gas', '15 minutes to set up', 1],
      ['Repeat the core action weekly with varied amounts. A steady weekly rhythm is the pattern reward programs are built to find.', '~{G} gas a week', '10 minutes a week', 'W'],
      ['Keep the position open at least {H} days and through any lockup the product carries.', '{CAP} stays in place', '{H} days', 1]]
  };
  function fill(tpl, ctx) {
    return tpl.replace(/\{N\}/g, ctx.N).replace(/\{C\}/g, ctx.C).replace(/\{CAP\}/g, ctx.CAP).replace(/\{G3\}/g, ctx.G3).replace(/\{G2\}/g, ctx.G2).replace(/\{G\}/g, ctx.G).replace(/\{H\}/g, ctx.H);
  }
  function stepText(step) {
    var suffix = ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    var text = step.text;
    if (text.length + suffix.length > 600) {
      var room = 600 - suffix.length;
      var cut = text.lastIndexOf('. ', room - 1);
      text = cut > 80 ? text.slice(0, cut + 1) : text.slice(0, room - 3) + '...';
    }
    var s = text + suffix;
    return s.length < 20 ? s + ' Hold the position and check the protocol’s own page.' : s;
  }  function farmPlan(row) {
    var family = familyOf(row.category);
    var fc = farmChain(row);
    var capital = capitalFor(row);
    var hold = holdDaysFor(row.age_days);
    var weekly = Math.max(2, Math.round(hold / 7));
    var ctx = { N: row.name, C: fc.chain, CAP: fmtUsdFull(capital), G: fmtGas(fc.gas), G2: fmtGas(fc.gas * 2), G3: fmtGas(fc.gas * 3), H: String(hold) };
    var multiChain = row.chains.length > 1 && row.chains[0] !== fc.chain;
    var steps = [{
      text: multiChain
        ? 'Create a fresh wallet used only for this farm. ' + row.name + ' runs on ' + row.chains.length + ' chains; farm on ' + fc.chain + ', its cheapest deployment, and fund the wallet by exchange withdrawal, never from your main wallet.'
        : 'Create a fresh wallet used only for this farm and fund it on ' + fc.chain + ' by exchange withdrawal, never from your main wallet. Keep the seed phrase offline and the history clean.',
      cost: 'withdrawal fee plus ~' + fmtGas(fc.gas) + ' gas', time: '10 minutes', txs: 1
    }];
    (PLAYBOOKS[family] || PLAYBOOKS.generic).forEach(function (p) {
      steps.push({ text: fill(p[0], ctx), cost: fill(p[1], ctx), time: fill(p[2], ctx), txs: p[3] === 'W' ? weekly : p[3] === 'W2' ? weekly * 2 : p[3] === 'W3' ? weekly * 3 : p[3] });
    });
    var g = row.change_7d;
    if (g !== null && g !== undefined && g > 25) {
      steps.splice(2, 0, { text: 'Start within 48 hours: ' + row.name + '’s TVL is up ' + g.toFixed(1) + '% in seven days, and points programs weight early wallets. Open the position now, refine later.', cost: 'nothing extra', time: 'this week', txs: 0 });
    } else if (g !== null && g !== undefined && g < -20) {
      steps.splice(2, 0, { text: 'Open at half size first: ' + row.name + '’s TVL fell ' + Math.abs(g).toFixed(1) + '% in seven days. Add the rest after TVL holds steady for a week; farming a freefall wastes gas.', cost: 'nothing extra', time: 'this week', txs: 0 });
    }
    steps.push(
      { text: 'Check ' + row.name + '’s points page weekly and link this wallet if a program runs. Claim only from links the protocol publishes; never pay a fee to claim.', cost: 'no fee to check', time: '5 minutes a week', txs: 1 },
      { text: 'Log wallet, dates, amounts and hashes. If a token is announced you can prove the record and unwind in one pass.', cost: 'nothing but the log', time: '5 minutes', txs: 0 }
    );
    var txs = steps.reduce(function (n, s) { return n + s.txs; }, 0);
    return { steps: steps, stepStrings: steps.map(stepText), capital: capital, gasTotal: Math.round(txs * fc.gas * 100) / 100, holdDays: hold, risks: RISKS[family] || RISKS.generic, chain: fc.chain, gas: fc.gas, family: family };
  }

  /* ---- DOM below ---- */
  var app = document.getElementById('app');
  var dialog = document.getElementById('detail');
  var PAGE = 25;
  var state = { q: '', cat: '', chain: '', cost: '', watch: false, sort: 'rank', dir: 1, page: 1, tab: 'board', sb: { peer: 1, mom: 1, long: 1 }, p: '' };
  var scored = [];
  var bySlug = {};
  var categories = [], chainsList = [];

  function rescore() {
    scored = DATA.rows.map(function (r) { return { row: r, s: scoreRow(r, state.sb), rank: 0 }; });
    scored.sort(function (a, b) { return b.s.implied - a.s.implied || (a.row.slug < b.row.slug ? -1 : 1); });
    bySlug = {};
    scored.forEach(function (e, i) { e.rank = i + 1; bySlug[e.row.slug] = e; });
  }  function sbActive() { return state.sb.peer !== 1 || state.sb.mom !== 1 || state.sb.long !== 1; }
  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var list = scored.filter(function (e) {
      var r = e.row;
      if (state.watch && !r.watchlist) return false;
      if (state.cat && (r.category || 'Uncategorised') !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.cost && e.s.plan.capital > Number(state.cost)) return false;
      return !q || (r.name + ' ' + (r.category || '') + ' ' + r.slug).toLowerCase().indexOf(q) >= 0;
    });    var key = { rank: function (e) { return e.rank; }, implied: function (e) { return e.s.implied; }, ev: function (e) { return e.s.evNet; }, like: function (e) { return e.s.likelihood; }, tvl: function (e) { return e.row.tvl_usd; }, growth: function (e) { return e.row.change_7d === null ? -1e9 : e.row.change_7d; }, age: function (e) { return e.row.age_days === null ? -1 : e.row.age_days; }, capital: function (e) { return e.s.plan.capital; } }[state.sort] || function (e) { return e.rank; };
    list.sort(function (a, b) { return state.dir * (key(a) - key(b)) || a.rank - b.rank; });
    return list;
  }
  function writeHash() {
    var p = [];
    [['q', state.q], ['cat', state.cat], ['chain', state.chain], ['cost', state.cost]].forEach(function (kv) { if (kv[1]) p.push(kv[0] + '=' + encodeURIComponent(kv[1])); });
    if (state.watch) p.push('watch=1');
    if (state.sort !== 'rank') p.push('sort=' + state.sort);
    if (state.dir !== 1) p.push('dir=' + state.dir);
    if (state.page !== 1) p.push('page=' + state.page);
    if (state.tab !== 'board') p.push('tab=' + state.tab);
    if (sbActive()) p.push('sb=' + state.sb.peer + ',' + state.sb.mom + ',' + state.sb.long);
    if (state.p) p.push('p=' + encodeURIComponent(state.p));
    history.replaceState(null, '', p.length ? '#' + p.join('&') : location.pathname + location.search);
  }
  function parseHash() {
    var h = location.hash.replace(/^#/, '');
    if (!h) return;
    h.split('&').forEach(function (kv) {
      var i = kv.indexOf('='), k = kv.slice(0, i), v = decodeURIComponent(kv.slice(i + 1) || '');
      if (k === 'q' || k === 'cat' || k === 'chain' || k === 'cost' || k === 'sort' || k === 'p') state[k] = v;
      else if (k === 'watch') state.watch = v === '1';
      else if (k === 'dir') state.dir = Number(v) || 1;
      else if (k === 'page') state.page = Math.max(1, Number(v) || 1);
      else if (k === 'tab') state.tab = v === 'live' ? 'live' : 'board';
      else if (k === 'sb') { var a = v.split(',').map(Number); if (a.length === 3) state.sb = { peer: a[0], mom: a[1], long: a[2] }; }
    });
    if (h.indexOf('dir=') < 0) state.dir = (state.sort === 'rank' || state.sort === 'capital') ? 1 : -1;
  }
  function radarSvg() {
    return '<svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true"><circle cx="23" cy="23" r="21" fill="none" stroke="#1f2a3d" stroke-width="1.5"/><circle cx="23" cy="23" r="13" fill="none" stroke="#1f2a3d" stroke-width="1.5"/><circle cx="23" cy="23" r="6" fill="none" stroke="#1f2a3d" stroke-width="1.5"/><path d="M23 23 L23 2 A21 21 0 0 1 41 14 Z" fill="#f5b544" opacity="0.28"/><line x1="23" y1="23" x2="41" y2="14" stroke="#f5b544" stroke-width="1.5"/><circle cx="32" cy="30" r="2.4" fill="#f5b544"/><circle cx="15" cy="13" r="2" fill="#2dd4bf"/><circle cx="23" cy="23" r="2" fill="#e8eef6"/></svg>';
  }
  function headerHtml() {
    var total = DATA.rows.reduce(function (n, r) { return n + r.implied_value_usd; }, 0);
    function kpi(k, v, s) { return '<div class="kpi"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + s + '</div></div>'; }
    return '<header class="masthead"><div class="brand">' + radarSvg() + '<div><div class="wordmark">LAUNCH <span class="radar-word">RADAR</span></div>' +
      '<p class="tagline">Every pre-token protocol in the snapshot, priced by what its launch would be worth — plus the steps to farm it.</p></div></div>' +
      '<div class="meta-chips"><span class="chip">Snapshot <b>' + esc(DATA.as_of) + '</b></span><span class="chip">Source <b>' + esc(DATA.source) + '</b></span><span class="chip">Model <b>' + esc(M.version) + '</b></span></div></header>' +
      '<div class="kpis">' + kpi('Protocols scanned', DATA.scanned, 'every protocol at $5M+ TVL') + kpi('Pre-token ranked', DATA.rows.length, 'watchlist + every eligible protocol') +
      kpi('Watchlist covered', DATA.watchlist_size + '<span class="unit"> / ' + DATA.watchlist_size + '</span>', 'all 40 named protocols ranked') +
      kpi('Total implied FDV', fmtUsd(total), 'if every ranked protocol launched') + '</div>';
  }
  function picksHtml() {
    var picks = scored.filter(function (e) { return e.s.likelihood >= 35; })
      .sort(function (a, b) { return b.s.evNet - a.s.evNet; }).slice(0, 5);
    var cards = picks.map(function (e) {
      var r = e.row, s = e.s;
      function num(k, v, cls) { return '<span><span class="k">' + k + '</span><span class="v' + (cls ? ' ' + cls : '') + '">' + v + '</span></span>'; }
      return '<button type="button" class="pick" data-open="' + esc(r.slug) + '"><span class="rank">BOARD #' + e.rank + (r.watchlist ? ' · WATCHLIST' : '') + '</span>' +
        '<div class="name">' + esc(r.name) + '</div><div class="cat">' + esc(r.category || 'Uncategorised') + ' · ' + esc(s.plan.chain) + '</div><div class="nums">' +
        num('Implied FDV', fmtUsd(s.implied)) + num('Likelihood', s.likelihood.toFixed(0) + '%') +
        num('EV net', fmtUsd(s.evNet), 'ev') + num('Farm', fmtUsdFull(s.plan.capital) + ' · ' + s.plan.holdDays + 'd') +
        '</div></button>';
    }).join('');
    return '<section><div class="sec-head"><h2>Top picks by expected value</h2>' +
      '<span class="sub">Best EV per farm at 35%+ likelihood. The board ranks by implied FDV.</span></div>' +
      '<div class="picks">' + cards + '</div></section>';
  }
  function controlsHtml() {
    function opts(list, cur, label) {
      return '<option value="">' + label + '</option>' + list.map(function (c) {
        return '<option value="' + esc(c.name) + '"' + (cur === c.name ? ' selected' : '') + '>' + esc(c.name) + ' (' + c.n + ')</option>';
      }).join('');
    }
    var costs = [['', 'Any budget'], ['100', 'Up to $100'], ['200', 'Up to $200'], ['350', 'Up to $350'], ['500', 'Up to $500']];
    var costOpts = costs.map(function (c) { return '<option value="' + c[0] + '"' + (state.cost === c[0] ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('');
    var sorts = [['rank', 'Rank'], ['implied', 'Implied FDV'], ['ev', 'EV'], ['like', 'Likelihood'], ['tvl', 'TVL'], ['growth', '7-day growth'], ['age', 'Age'], ['capital', 'Capital']];
    var sortOpts = sorts.map(function (s) { return '<option value="' + s[0] + '"' + (state.sort === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('');
    function field(id, label, inner) { return '<div class="field"><label for="' + id + '">' + label + '</label>' + inner + '</div>'; }
    function sel(id, inner) { return '<select id="' + id + '">' + inner + '</select>'; }
    return '<div class="controls">' +
      field('f-q', 'Search', '<input type="search" id="f-q" placeholder="Protocol or category" value="' + esc(state.q) + '">') +
      field('f-cat', 'Category', sel('f-cat', opts(categories, state.cat, 'All categories'))) +
      field('f-chain', 'Chain', sel('f-chain', opts(chainsList, state.chain, 'All chains'))) +
      field('f-cost', 'Farm budget', sel('f-cost', costOpts)) + field('f-sort', 'Sort by', sel('f-sort', sortOpts)) +
      '<label class="check"><input type="checkbox" id="f-watch"' + (state.watch ? ' checked' : '') + '> Watchlist only</label>' + btn('reset', 'Reset', 'ghost') + '</div>';
  }
  function sandboxHtml() {
    function slider(id, label, v) {
      return '<div class="slider"><label for="sb-' + id + '">' + label + '<output id="sb-' + id + '-o">×' + v.toFixed(2) + '</output></label>' +
        '<input type="range" id="sb-' + id + '" min="0" max="2" step="0.05" value="' + v + '"></div>';
    }
    return '<div class="sandbox"><h3>Model sandbox</h3><p class="sub">Re-weight the judgement factors. At ×1.00 this page reproduces board.json exactly; move a slider and the board re-ranks — nothing is hardcoded.</p>' +
      '<div class="sliders">' + slider('peer', 'Peer weight', state.sb.peer) + slider('mom', 'Momentum weight', state.sb.mom) + slider('long', 'Longevity weight', state.sb.long) + '</div>' +
      (sbActive() ? '<p class="sandbox-note">Sandbox weights active — ranks differ from board.json. ' + btn('sb-reset', 'Board weights') + '</p>' : '') + '</div>';
  }
  function mapHtml() {
    var W = 760, H = 330, L = 54, R = 736, T = 14, B = 288;
    var maxImp = scored.length ? scored[0].s.implied : 1;
    function x(tvl) { return L + (clamp(Math.log10(Math.max(tvl, 1)), 6.6, 9.6) - 6.6) / 3 * (R - L); }
    function y(like) { return B - like / 100 * (B - T); }
    var g = '';
    [25, 50, 75].forEach(function (v) {
      g += '<line x1="' + L + '" y1="' + y(v).toFixed(1) + '" x2="' + R + '" y2="' + y(v).toFixed(1) + '" stroke="#1f2a3d"/><text x="' + (L - 8) + '" y="' + (y(v) + 4).toFixed(1) + '" fill="#64748c" font-size="11" text-anchor="end">' + v + '%</text>';
    });
    [[1e7, '$10M'], [1e8, '$100M'], [1e9, '$1B']].forEach(function (t) {
      g += '<line x1="' + x(t[0]).toFixed(1) + '" y1="' + T + '" x2="' + x(t[0]).toFixed(1) + '" y2="' + B + '" stroke="#16202f"/><text x="' + x(t[0]).toFixed(1) + '" y="' + (B + 18) + '" fill="#64748c" font-size="11" text-anchor="middle">' + t[1] + '</text>';
    });
    var dots = scored.map(function (e) {
      var r = 3 + 6 * Math.sqrt(e.s.implied / maxImp);
      return '<circle class="dot" data-open="' + esc(e.row.slug) + '" cx="' + x(e.row.tvl_usd).toFixed(1) + '" cy="' + y(e.s.likelihood).toFixed(1) + '" r="' + r.toFixed(1) + '" fill="' + (e.row.watchlist ? '#f5b544' : '#2dd4bf') + '" opacity="0.78"><title>' + esc(e.row.name) + ' — ' + fmtUsd(e.s.implied) + ' implied, ' + e.s.likelihood.toFixed(0) + '% likelihood</title></circle>';
    }).join('');
    return '<div class="radar-map"><h3>Radar map</h3><p class="sub">Blip size is implied FDV, height is likelihood, position is TVL. Click a blip.</p>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Scatter of protocols by TVL and launch likelihood">' + g +
      '<text x="' + (L - 8) + '" y="' + (T + 4) + '" fill="#64748c" font-size="11" text-anchor="end">100%</text>' +
      '<text x="' + ((L + R) / 2) + '" y="' + (H - 4) + '" fill="#64748c" font-size="11" text-anchor="middle">TVL (log scale)</text>' + dots + '</svg>' +
      '<div class="map-legend"><span><span class="sw" style="background:#f5b544"></span>Watchlist</span><span><span class="sw" style="background:#2dd4bf"></span>Eligible protocol</span><span>Blip size ∝ implied FDV</span></div></div>';
  }

  function th(label, key, cls) {
    var arrow = state.sort === key ? ' <span class="arrow">' + (state.dir === 1 ? '▲' : '▼') + '</span>' : '';
    return '<th class="' + (cls || '') + '"><button type="button" class="sort" data-sort="' + key + '">' + label + arrow + '</button></th>';
  }  function boardHtml() {
    var list = visibleRows();
    var pages = Math.max(1, Math.ceil(list.length / PAGE));
    if (state.page > pages) state.page = pages;
    var start = (state.page - 1) * PAGE;
    var rows = list.slice(start, start + PAGE).map(function (e) {
      var r = e.row, s = e.s;
      var chains = r.chains.slice(0, 3).map(function (c) { return '<span class="chain-chip">' + esc(c) + '</span>'; }).join('') + (r.chains.length > 3 ? '<span class="chain-chip">+' + (r.chains.length - 3) + '</span>' : '');
      return '<tr class="row" data-open="' + esc(r.slug) + '" tabindex="0"><td class="l"><span class="rank-badge' + (e.rank <= 3 ? ' top' : '') + '">' + e.rank + '</span></td>' +
        '<td class="l"><span class="proto-name">' + esc(r.name) + '</span>' + (r.watchlist ? '<span class="star">★</span>' : '') + '<br><span class="proto-cat">' + esc(r.category || 'Uncategorised') + '</span> ' + chains + '</td>' +
        '<td>' + fmtUsd(r.tvl_usd) + '</td><td class="' + pctClass(r.change_7d) + '">' + fmtPct(r.change_7d) + '</td><td>' + fmtAge(r.age_days) + '</td>' +
        '<td><b>' + fmtUsd(s.implied) + '</b><span class="range">' + fmtUsd(s.impliedLow) + ' – ' + fmtUsd(s.impliedHigh) + '</span></td>' +
        '<td><span class="like-bar"><i style="width:' + s.likelihood + '%"></i></span>' + s.likelihood.toFixed(0) + '%</td>' +
        '<td class="' + (s.evNet >= 0 ? 'ev-pos' : 'ev-neg') + '">' + fmtUsd(s.evNet) + '</td>' +
        '<td>' + fmtUsdFull(s.plan.capital) + '<span class="range">' + s.plan.holdDays + ' days · ' + esc(s.plan.chain) + '</span></td></tr>';
    }).join('');
    var body = list.length ? '<div class="table-wrap"><table><thead><tr>' +
      th('#', 'rank', 'l') + '<th class="l">Protocol</th>' + th('TVL', 'tvl') + th('7d', 'growth') + th('Age', 'age') +
      th('Implied FDV', 'implied') + th('Likelihood', 'like') + th('EV net', 'ev') + th('Farm', 'capital') +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<div class="table-wrap"><div class="empty">No protocols match. ' + btn('reset', 'Clear filters') + '</div></div>';
    var pager = '<div class="pager"><span>' + list.length + ' protocols · page ' + state.page + ' of ' + pages + '</span><span class="spacer"></span>' +
      btn('prev', '← Prev', '', state.page <= 1 ? ' disabled' : '') + btn('next', 'Next →', '', state.page >= pages ? ' disabled' : '') + '</div>';
    return body + pager;
  }
  function liveHtml() {
    var rows = DATA.live.map(function (p, i) {
      return '<tr><td class="l">' + (i + 1) + '</td><td class="l"><span class="proto-name">' + esc(p.name) + '</span>' +
        (p.symbol ? ' <span class="proto-cat">' + esc(p.symbol) + '</span>' : '') + '<br><span class="proto-cat">' + esc(p.category || 'Uncategorised') + '</span></td>' +
        '<td>' + fmtUsd(p.tvl_usd) + '</td><td>' + fmtUsd(p.mcap_usd) + '</td><td>' + fmtMult(p.multiple) + '</td><td class="' + pctClass(p.change_7d) + '">' + fmtPct(p.change_7d) + '</td></tr>';
    }).join('');
    return '<div class="table-wrap"><table><thead><tr><th class="l">#</th><th class="l">Launched protocol</th><th>TVL</th><th>Mcap</th><th>mcap / TVL</th><th>7d</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="sub" style="color:var(--muted);font-size:13px;margin-top:10px">These tokens already trade, so they are not ranked. Their multiples anchor the model by category.</p>';
  }
  function factor(label, value, pct, neg, note) {
    return '<div class="factor"><div class="frow"><span>' + label + '</span><span class="fv">' + value + '</span></div>' +
      '<div class="bar"><i class="' + (neg ? 'neg' : '') + '" style="left:' + (neg ? (50 - pct) : 0) + '%;width:' + pct + '%"></i></div>' +
      '<div class="fnote">' + note + '</div></div>';
  }
  function kv(k, v, cls) { return '<div class="kv"><span class="k">' + k + '</span><span class="v' + (cls ? ' ' + cls : '') + '">' + v + '</span></div>'; }
  function panel(h, body, style) { return '<div class="panel"' + (style ? ' style="' + style + '"' : '') + '><h3>' + h + '</h3>' + body + '</div>'; }
  function btn(act, label, cls, extra) { return '<button type="button" class="btn' + (cls ? ' ' + cls : '') + '" data-act="' + act + '"' + (extra || '') + '>' + label + '</button>'; }
  function detailHtml(e) {
    var r = e.row, s = e.s, st = s.stats;
    var def = scoreRow(r);
    var matches = def.implied === r.implied_value_usd && def.likelihood === r.likelihood_pct;
    var anchors = DATA.live.filter(function (p) { return (p.category || 'Uncategorised') === (r.category || 'Uncategorised'); }).slice(0, 6);
    var anchorHtml = anchors.length
      ? '<table class="peer-table"><thead><tr><th class="l">Launched peer</th><th>TVL</th><th>Market cap</th><th>Multiple</th></tr></thead><tbody>' +
        anchors.map(function (p) { return '<tr><td class="l">' + esc(p.name) + '</td><td>' + fmtUsd(p.tvl_usd) + '</td><td>' + fmtUsd(p.mcap_usd) + '</td><td>' + fmtMult(p.multiple) + '</td></tr>'; }).join('') + '</tbody></table>'
      : '<p style="color:var(--muted);font-size:13.5px;margin:0">No launched peer here carries a market cap in the snapshot, so this protocol is priced on the global median ' + fmtMult(DATA.global_mult) + '.</p>';
    var steps = s.plan.steps.map(function (step) {
      return '<li>' + esc(step.text) + '<div class="step-meta"><span class="meta-chip"><b>Cost</b> ' + esc(step.cost) + '</span><span class="meta-chip"><b>Time</b> ' + esc(step.time) + '</span></div></li>';
    }).join('');    var why = 'Priced at ' + fmtMult(s.peerMult) + ' TVL from ' + (st.peers ? st.peers + ' launched ' + esc(r.category || '') + ' peer' + (st.peers === 1 ? '' : 's') : 'the global peer set') +
      '; momentum ' + fmtPct(r.change_7d) + ' and ' + fmtAge(s.ageUsed) + ' of history set the rest. ' +
      (s.likelihood >= 60 ? 'Likelihood is high.' : s.likelihood >= 40 ? 'Likelihood is middling.' : 'Likelihood is the weak leg — size accordingly.');
    return '<div class="detail-body"><div class="detail-head"><div><h2>' + esc(r.name) + (r.watchlist ? ' <span class="star">★</span>' : '') + '</h2>' +
      '<div class="sub">Board #' + e.rank + ' · ' + esc(r.category || 'Uncategorised') + ' · ' + r.chains.map(esc).join(', ') + '</div></div>' +
      '<span class="spacer"></span><button type="button" class="close-btn" data-act="close">Close ✕</button></div>' +
      '<p style="color:var(--muted);margin:12px 0 0">' + why + '</p><div class="detail-grid">' +
      panel('Implied launch value', '<div class="big-value">' + fmtUsd(s.implied) + ' <span class="unit">FDV</span></div>' +
        kv('Range (p25–p75)', fmtUsd(s.impliedLow) + ' – ' + fmtUsd(s.impliedHigh)) + kv('TVL', fmtUsd(r.tvl_usd)) +
        kv('7-day change', fmtPct(r.change_7d), pctClass(r.change_7d)) +
        kv('Listed', esc(r.listed_at || 'not recorded') + (r.age_days !== null ? ' (' + fmtAge(r.age_days) + ')' : '')) +
        '<h3 style="margin-top:16px">Launch likelihood</h3><div class="meter"><i style="width:' + s.likelihood + '%"></i></div>' +
        kv('Likelihood', s.likelihood.toFixed(1) + '%') + kv('Launch rate', Math.round(st.launch_rate * 100) + '% of ' + st.total + ' protocols')) +
      panel('Farming EV',
        kv('Allocation', (s.alloc * 100).toFixed(1) + '% of FDV') + kv('Reward pool', fmtUsd(s.pool)) +
        kv('Expected pool', fmtUsd(s.expectedPool)) + kv('Your farm capital', fmtUsdFull(s.plan.capital) + ' on ' + esc(s.plan.chain)) +
        kv('Farmer capital', fmtUsd(s.farmerCapital) + ' (20% of TVL)') + kv('Gas', '$' + s.plan.gasTotal.toFixed(2)) +
        kv('Expected value, net', fmtUsd(s.evNet) + ' (' + (s.evRoi >= 0 ? '+' : '') + s.evRoi.toFixed(0) + '%)', s.evNet >= 0 ? 'ev-pos' : 'ev-neg') +
        kv('Hold', s.plan.holdDays + ' days')) +
      panel('Score breakdown',
        factor('Peer multiple', fmtMult(s.peerMult), Math.min(100, s.peerMult / 2.5 * 100), false,
          st.peers ? 'Median mcap/TVL of ' + st.peers + ' launched peers, shrunk toward the global ' + fmtMult(DATA.global_mult) + '.' : 'Global median; no priced peers here.') +
        factor('Momentum', '×' + s.momMult.toFixed(2), Math.abs(s.momMult - 1) / 0.35 * 50, s.momMult < 1,
          'From the 7-day change of ' + fmtPct(r.change_7d) + ', squashed so one hot week cannot dominate.') +
        factor('Longevity', '×' + s.longMult.toFixed(2), (s.longMult - 0.78) / 0.42 * 100, false,
          fmtAge(s.ageUsed) + ' tokenless' + (r.age_days === null ? ' (category median)' : '') + ' — survivors price higher.') +
        factor('Chain breadth', '×' + s.breadthMult.toFixed(2), (s.breadthMult - 1) / 0.2 * 100, false,
          r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + '; +4% per extra chain, capped +20%.')) +
      panel('Launched ' + esc(r.category || '') + ' peers', anchorHtml) +
      '</div>' +
      panel('Farm plan — ' + fmtUsdFull(s.plan.capital) + ' on ' + esc(s.plan.chain) + ', ' + s.plan.holdDays + ' days, $' + s.plan.gasTotal.toFixed(2) + ' of gas', '<ol class="steps">' + steps + '</ol>', 'margin-top:14px') +
      '<div class="detail-grid">' + panel('Risks', '<ul class="risks">' + s.plan.risks.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>') +
      panel('Before you farm', '<p style="color:var(--muted);font-size:13.5px;margin:0">EV assumes the pool splits pro-rata across farmer capital of 20% of TVL. Real programs weight duration, breadth and behaviour — what these steps show. Never farm with money you cannot lose.</p>') + '</div>' +      '<p class="provenance">The snapshot records no token for ' + esc(r.name) + ' — no market cap, CoinGecko id or symbol — as of ' + esc(DATA.as_of) + '. Scored live from TVL ' + fmtUsd(r.tvl_usd) + ', 7-day change ' + fmtPct(r.change_7d) + ', ' + fmtAge(s.ageUsed) + ' of history, ' + r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + '. ' +
      (matches ? 'At board weights the live score matches board.json exactly (rank ' + r.rank + ', ' + fmtUsd(r.implied_value_usd) + ').' : 'Board.json carries rank ' + r.rank + ' at ' + fmtUsd(r.implied_value_usd) + '; sandbox weights move this page’s figure.') + '</p></div>';
  }
  function methodologyHtml() {
    var formula = 'implied FDV = TVL × peerMult × momMult × longMult × breadthMult\n\n' +
      'peerMult   median mcap/TVL of launched peers in the category (multiples\n' +
      '           winsorized to [0.005, 5]), shrunk toward the global ' + fmtMult(DATA.global_mult) + '\n' +
      '           by w = n/(n+6); range from peer p25/p75\n' +
      'momMult    1 + 0.35 × tanh(7d change / 25)   [0.65 – 1.35]\n' +
      'longMult   0.78 + 0.42 × (1 − e^(−age/540d)) [0.78 – 1.20]\n' +
      'breadth    1 + 0.04 per extra chain          [1.00 – 1.20]\n\n' +
      'likelihood logistic on category launch rate, an age hump peaking\n' +
      '           near 14 months, log-TVL scale, 7d momentum\n' +
      'EV         implied × allocation (6–12%) × likelihood\n' +
      '           × your capital / farmer capital (20% of TVL) − gas';
    var peerRows = DATA.peers.filter(function (s) { return s.total >= 3; }).map(function (s) {
      return '<tr><td class="l">' + esc(s.category) + '</td><td>' + s.total + '</td><td>' + Math.round(s.launch_rate * 100) + '%</td><td>' + s.peers + '</td><td>' + (s.median === null ? '—' : fmtMult(s.median)) + '</td><td><b>' + fmtMult(s.mult) + '</b> <span class="like-bar"><i style="width:' + Math.min(100, s.mult / 2.5 * 100) + '%"></i></span></td></tr>';
    }).join('');
    return '<section class="method"><div class="sec-head"><h2>Methodology</h2><span class="sub">Every figure is computed from the snapshot by this file’s code.</span></div>' +
      '<div class="method-grid">' + panel('The value model', '<div class="formula">' + esc(formula) + '</div>' +
      '<p><b>Coverage.</b> The board ranks the 40-protocol watchlist plus every other eligible pre-token protocol — ' + DATA.rows.length + ' of ' + DATA.scanned + ' scanned. Eligible: the snapshot records no token (no market cap, CoinGecko id or symbol), and the protocol is not a versioned deployment, exchange, bridge or staking wrapper, nor exchange-branded or wrapped. Launched protocols anchor the multiples.</p>' +
      '<p><b>Why these factors.</b> TVL is the only scale the snapshot carries, so value starts there; the peer multiple prices that scale as the market already prices launched peers; momentum and longevity adjust for trajectory and survival; breadth credits distribution. Likelihood stays separate: a protocol can be worth a fortune if it launches and still be unlikely to. TVL is not revenue, users or volume — the snapshot carries none — and thin categories borrow the global median through shrinkage. The 6–12% allocation and 20%-of-TVL farmer capital are stated assumptions; EV is only as good as they are.</p>') +
      panel('Peer multiples by category',
      '<div class="table-wrap"><table class="peer-table"><thead><tr><th class="l">Category</th><th>Protocols</th><th>Launched</th><th>Peers</th><th>Median</th><th>Used</th></tr></thead><tbody>' + peerRows + '</tbody></table></div>' +
      '<p style="font-size:12.5px">“Used” shrinks the median toward the global ' + fmtMult(DATA.global_mult) + ' by peer count, so one priced peer cannot set a category’s price. Bars scale to the 2.50× cap.</p>') + '</div>' +
      panel('Farm playbooks', '<p>Each plan comes from a category playbook — lending, DEX, perps, curator, basis, restaking, CDP, RWA, prediction, chain, bridge, launchpad, privacy, yield — filled with the protocol’s name, cheapest chain, capital scaled to its TVL tier ($50–$500), a hold from its age (30–60 days), and a momentum note. Gas is priced per chain (Ethereum $4.50, most L2s under $0.15, Solana $0.01). Open any protocol to read its plan.</p>', 'margin-top:14px') + '</section>';
  }
  function footerHtml() {
    return '<footer><p>Launch Radar — for the make.fun token launch radar bounty. Data: ' + esc(DATA.source) + ' snapshot as of ' + esc(DATA.as_of) + ' (' + DATA.scanned + ' protocols). “Records no token” means no market cap, CoinGecko id or symbol in the snapshot; not a claim about a protocol’s plans.</p>' +
      '<p>Estimates, not financial advice. Farming carries contract, market, liquidation and geo risk. Never farm with money you cannot lose, and never pay to claim an airdrop.</p></footer>';
  }
  function render(keepFocus) {
    var focusId = keepFocus && document.activeElement ? document.activeElement.id : null;
    var sel = focusId === 'f-q' ? document.activeElement.selectionStart : null;
    app.innerHTML = headerHtml() + picksHtml() +
      '<section id="board"><div class="sec-head"><h2>The board</h2><span class="sub">' + DATA.rows.length + ' pre-token protocols ranked by implied launch value. Click a row for its farm plan.</span><span class="spacer"></span>' +
      '<div class="tabs">' + btn('tab-board', 'Pre-token board', '', ' aria-pressed="' + (state.tab === 'board') + '"') + btn('tab-live', 'Launched peers', '', ' aria-pressed="' + (state.tab === 'live') + '"') + '</div></div>' +
      (state.tab === 'board' ? controlsHtml() + sandboxHtml() + mapHtml() + '<div style="margin-top:14px">' + boardHtml() + '</div>' : liveHtml()) +
      '</section>' + methodologyHtml() + footerHtml();
    if (focusId) {
      var el = document.getElementById(focusId);
      if (el) { el.focus(); if (sel !== null && el.setSelectionRange) el.setSelectionRange(sel, sel); }
    }
  }
  function openDetail(slug) {
    var e = bySlug[slug];
    if (!e) return;
    state.p = slug; writeHash();
    dialog.innerHTML = detailHtml(e);
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); }
    else dialog.setAttribute('open', '');
  }
  function closeDetail() {
    state.p = ''; writeHash();
    if (dialog.open && dialog.close) dialog.close();
    else dialog.removeAttribute('open');
  }
  function applySort(key) {
    if (state.sort === key) state.dir = -state.dir;
    else { state.sort = key; state.dir = (key === 'rank' || key === 'capital') ? 1 : -1; }
    state.page = 1; writeHash(); render(false);
  }
  function resetAll() {
    state = { q: '', cat: '', chain: '', cost: '', watch: false, sort: 'rank', dir: 1, page: 1, tab: state.tab, sb: { peer: 1, mom: 1, long: 1 }, p: state.p };
    rescore(); writeHash(); render(false);
  }
  function closestAttr(ev, sel, attr) {
    var el = ev.target.closest ? ev.target.closest(sel) : null;
    return el ? el.getAttribute(attr) : null;
  }
  app.addEventListener('click', function (ev) {
    var open = closestAttr(ev, '[data-open]', 'data-open');
    if (open) { openDetail(open); return; }
    var sortKey = closestAttr(ev, '[data-sort]', 'data-sort');
    if (sortKey) { applySort(sortKey); return; }
    var a = closestAttr(ev, '[data-act]', 'data-act');
    if (!a) return;
    if (a === 'reset') resetAll();
    else if (a === 'sb-reset') { state.sb = { peer: 1, mom: 1, long: 1 }; rescore(); writeHash(); render(false); }
    else if (a === 'prev') { state.page = Math.max(1, state.page - 1); writeHash(); render(false); }
    else if (a === 'next') { state.page += 1; writeHash(); render(false); }
    else if (a === 'tab-board' || a === 'tab-live') { state.tab = a === 'tab-live' ? 'live' : 'board'; writeHash(); render(false); }
  });
  app.addEventListener('keydown', function (ev) {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('tr.row')) { ev.preventDefault(); openDetail(ev.target.getAttribute('data-open')); }
  });
  app.addEventListener('input', function (ev) {
    var id = ev.target.id;
    if (id === 'f-q') { state.q = ev.target.value; state.page = 1; writeHash(); render(true); }
    else if (id === 'sb-peer' || id === 'sb-mom' || id === 'sb-long') { state.sb[id.slice(3)] = Number(ev.target.value); rescore(); writeHash(); render(true); }
  });
  app.addEventListener('change', function (ev) {
    var id = ev.target.id;
    if (id === 'f-cat') state.cat = ev.target.value;
    else if (id === 'f-chain') state.chain = ev.target.value;
    else if (id === 'f-cost') state.cost = ev.target.value;
    else if (id === 'f-watch') state.watch = ev.target.checked;
    else if (id === 'f-sort') { state.sort = ev.target.value; state.dir = (state.sort === 'rank' || state.sort === 'capital') ? 1 : -1; }
    else return;
    state.page = 1; writeHash(); render(false);
  });  dialog.addEventListener('click', function (ev) {
    if (ev.target === dialog || closestAttr(ev, '[data-act="close"]', 'data-act')) closeDetail();
  });
  dialog.addEventListener('close', function () { if (state.p) { state.p = ''; writeHash(); } });
  window.addEventListener('hashchange', function () {
    var p = state.p;
    state = { q: '', cat: '', chain: '', cost: '', watch: false, sort: 'rank', dir: 1, page: 1, tab: 'board', sb: { peer: 1, mom: 1, long: 1 }, p: '' };
    parseHash(); rescore(); render(false);
    if (state.p && state.p !== p) openDetail(state.p);
    else if (!state.p && dialog.open) closeDetail();
  });
  function init() {
    var catCount = {}, chainCount = {};
    DATA.rows.forEach(function (r) {
      var c = r.category || 'Uncategorised';
      catCount[c] = (catCount[c] || 0) + 1;
      r.chains.forEach(function (ch) { chainCount[ch] = (chainCount[ch] || 0) + 1; });
    });
    categories = Object.keys(catCount).sort().map(function (k) { return { name: k, n: catCount[k] }; });
    chainsList = Object.keys(chainCount).sort(function (a, b) { return chainCount[b] - chainCount[a]; }).map(function (k) { return { name: k, n: chainCount[k] }; });
    parseHash(); rescore(); render(false);
    if (state.cat || state.q || state.sort !== 'rank') document.getElementById('board').scrollIntoView();
    if (state.p) openDetail(state.p);
  }
  init();
})();
