// Farm plans: one playbook per protocol family, parameterised by the protocol's own snapshot
// record (category, chains, TVL, age, 7-day momentum). A plan is what a careful farmer would
// actually do: a fresh wallet, a core position sized to the protocol, weekly touches that vary
// like a human's, a hold long enough to cross snapshots, a points check, and a log. Every step
// states its cost and its time; gas is priced on the cheapest chain the protocol runs on.
// The dashboard renders these plans from data.js (structured steps per protocol), so the plan a
// reader sees on the page is the plan board.json carries; the playbooks themselves live here.

import type { SnapshotProtocol } from './model.ts';

/** One farm step before it is flattened to the board's string form. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
  txs: number;
}

/** A protocol's whole farm plan: the steps, the capital they tie up, and the gas they burn. */
export interface FarmPlan {
  steps: string[];
  stepDetails: { text: string; cost: string; time: string }[];
  capital: number;
  gasTotal: number;
  holdDays: number;
  /** Hands-on minutes the plan asks of the farmer: setups once, weekly touches per week of hold. */
  activeMinutes: number;
  chain: string;
  risks: string[];
}

/**
 * Hands-on minutes one step costs over the hold. A step's time string leads with its minutes
 * ("15 minutes to set up", "10 minutes a week"); weekly touches repeat per week of hold,
 * monthly per month, "each" per transaction. Hold steps ("30 days") are waiting, not work,
 * and timing notes ("this week") cost no minutes of their own.
 */
function stepMinutes(step: FarmStep, weeks: number, months: number): number {
  const m = /^(\d+) minutes/.exec(step.time);
  if (m === null) return 0;
  const mins = Number(m[1]);
  if (step.time.includes('a week')) return mins * weeks;
  if (step.time.includes('a month')) return mins * months;
  if (step.time.includes('each')) return mins * Math.max(step.txs, 1);
  return mins;
}

/** Typical 2026 transaction cost in dollars by chain, for gas budgeting. */
const GAS_USD: Record<string, number> = {
  Ethereum: 4.5, Arbitrum: 0.12, Base: 0.06, Optimism: 0.09, Polygon: 0.03, Solana: 0.01,
  Binance: 0.05, Avalanche: 0.06, Bitcoin: 0.9, Tron: 0.5, 'Hyperliquid L1': 0.01, Monad: 0.02,
  Berachain: 0.05, Sonic: 0.03, 'zkSync Era': 0.08, Linea: 0.06, Scroll: 0.05, Mantle: 0.04,
  Sei: 0.02, Aptos: 0.02, Sui: 0.02, Near: 0.01, Blast: 0.07, Mode: 0.05, Taiko: 0.06,
};
const GAS_DEFAULT = 0.2;

/** The cheapest chain a protocol runs on: where a farmer routes the activity. */
export function farmChain(p: SnapshotProtocol): { chain: string; gas: number } {
  let best: { chain: string; gas: number } | null = null;
  for (const c of p.chains) {
    const gas = GAS_USD[c] ?? GAS_DEFAULT;
    if (best === null || gas < best.gas) best = { chain: c, gas };
  }
  return best ?? { chain: 'Ethereum', gas: GAS_USD.Ethereum! };
}

/** Gas in words, matching the dashboard's formatter exactly. */
export function fmtGas(n: number): string {
  return n < 0.05 ? 'under $0.05' : `$${n.toFixed(2)}`;
}

/** Capital with thousands separators, matching the dashboard's formatter exactly. */
export function fmtUsd(n: number): string {
  return `$${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}

/** The playbook family a category farms under. */
export function familyOf(category: string | null): string {
  const c = (category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp manager')) return 'lending';
  if (c.includes('dex') || c.includes('liquidity manager')) return 'dex';
  if (c.includes('derivative') || c.includes('synthetic') || c.includes('perpetual')) return 'perps';
  if (c.includes('curator') || c.includes('allocator')) return 'curator';
  if (c.includes('basis')) return 'basis';
  if (c.includes('restak') || c.includes('staking pool') || c.includes('collateral')) return 'restake';
  if (c.includes('cdp') || c.includes('stablecoin')) return 'cdp';
  if (c.includes('rwa') || c.includes('anchor btc') || c.includes('decentralized btc') || c.includes('cedefi')) return 'rwa';
  if (c.includes('prediction')) return 'prediction';
  if (c.includes('chain') && !c.includes('bridge')) return 'chain';
  if (c.includes('bridge')) return 'bridge';
  if (c.includes('launchpad')) return 'launchpad';
  if (c.includes('privacy')) return 'privacy';
  if (c.includes('yield') || c.includes('farm')) return 'yield';
  return 'generic';
}

/** Base farm capital by family, scaled by the protocol's TVL tier and clamped to $50-$500. */
const CAPITAL_BASE: Record<string, number> = {
  lending: 250, dex: 200, perps: 150, curator: 250, basis: 200, restake: 200, cdp: 200,
  rwa: 250, prediction: 100, chain: 100, bridge: 100, launchpad: 150, privacy: 100,
  yield: 200, generic: 150,
};

export function capitalFor(p: SnapshotProtocol): number {
  const base = CAPITAL_BASE[familyOf(p.category)] ?? 150;
  const tier = p.tvl_usd < 25_000_000 ? 0.6 : p.tvl_usd < 100_000_000 ? 0.8 : p.tvl_usd < 1_000_000_000 ? 1 : 1.5;
  return Math.min(500, Math.max(50, Math.round((base * tier) / 10) * 10));
}

/** Hold length from protocol age: younger protocols need a longer record to cross snapshots. */
export function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The three risks that matter most per family, shown beside every plan. */
const RISKS: Record<string, string[]> = {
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
  generic: ['Smart-contract risk on deposited funds', 'The protocol may never issue a token', 'Points can be diluted by later farmers'],
};

/**
 * Playbooks: [text, cost, time, txs] with {N} name, {C} chain, {CAP} capital, {G}/{G2}/{G3}
 * gas for 1/2/3 transactions, {H} hold days. txs 'W'/'W2'/'W3' scale with the hold's weeks.
 * The filled plans ship to the dashboard in data.js; the playbooks themselves stay here.
 */
const PLAYBOOKS: Record<string, [string, string, string, number | string][]> = {
  lending: [
    ['Supply {CAP} of USDC to {N} on {C}, then borrow ~30% back in a second asset for two-sided activity. Keep the health factor above 1.6.', '{CAP} capital, ~{G2} gas', '15 minutes to set up', 2],
    ['Weekly: repay a slice, re-borrow a different slice, rotate collateral once. Vary amounts — round numbers and identical repeats read as a bot.', '~{G} gas a week', '10 minutes a week', 'W'],
    ['Hold {H}+ days; top up collateral the day the health factor falls under 1.5. A liquidation ends the farm and the record.', '{CAP} stays supplied', '{H} days', 1]],
  dex: [
    ['Add {CAP} of liquidity to {N}’s deepest stablecoin pair on {C}: volume credit without impermanent loss.', '{CAP} capital, ~{G2} gas', '15 minutes to set up', 2],
    ['Swap $20-$40 twice a week across 2-3 pairs, varying sizes and times. Route through {N} even when a rival is cents cheaper; volume is the metric.', '~{G2} gas a week plus fees', '10 minutes a week', 'W2'],
    ['Keep liquidity in {H}+ days; harvest fees weekly — each harvest is a dated activity marker.', '{CAP} stays in the pool', '{H} days', 'W']],
  perps: [
    ['Deposit {CAP} of margin on {N}; open a small delta-neutral pair (equal long and short, hedged on spot or a second venue) so volume accrues without directional risk.', '{CAP} margin, ~{G3} gas', '20 minutes to set up', 3],
    ['Trade 2-4 times a week at $50-$150 notional, mixing maker and taker orders, leverage ≤3x. Consistency across weeks beats one large day.', '~{G3} gas a week plus fees', '15 minutes a week', 'W3'],
    ['Keep the account active {H}+ days; top up margin before liquidation distance closes under 15%.', '{CAP} stays as margin', '{H} days', 1]],
  curator: [
    ['Deposit {CAP} into a {N}-curated USDC vault on {C}. If curators launch, vault depositors are the natural recipients — the deposit is the farm.', '{CAP} capital, ~{G} gas', '10 minutes to set up', 1],
    ['After two weeks move ~30% into a second {N} vault: breadth reads as a real depositor and spreads curator risk.', '~{G} gas', '10 minutes, once', 1],
    ['Hold {H}+ days. Check allocations weekly; exit if risk parameters loosen sharply — the farm is not worth a bad allocation.', '{CAP} stays deposited', '{H} days', 1]],
  basis: [
    ['Deposit {CAP} into {N}’s delta-neutral basis vault on {C}. The strategy earns funding; the deposit earns whatever points the protocol recognises.', '{CAP} capital, ~{G} gas', '10 minutes to set up', 1],
    ['Hold {H}+ days; check the funding regime weekly. Note negative-funding weeks rather than churning in and out.', '{CAP} stays deposited', '{H} days', 1],
    ['Add a second, smaller deposit ~day 21 if funding stayed positive: staggered entries read as a depositor, not a snapshot sniper.', '~{G} gas', '5 minutes, once', 1]],
  restake: [
    ['Stake {CAP} of ETH or an ETH liquid-staking token through {N} on {C}; prefer an operator offering slashing cover.', '{CAP} capital, ~{G} gas', '15 minutes to set up', 1],
    ['Delegate to 1-2 operators or AVSs, not spread thin: concentrated delegation is easier for a points program to credit.', '~{G} gas', '10 minutes, once', 1],
    ['Hold {H}+ days and through any unbonding. Points are time-weighted; early exits forfeit the record.', '{CAP} stays staked', '{H} days plus unbonding', 1]],
  cdp: [
    ['Deposit {CAP} of ETH or an ETH liquid-staking token as collateral in {N} on {C}; mint its stablecoin at ≤50% LTV, keeping a 40%+ liquidation buffer.', '{CAP} collateral, ~{G2} gas', '15 minutes to set up', 2],
    ['Park the minted stablecoin in {N}’s savings module if it has one: mint-and-hold, not mint-and-dump.', '~{G} gas', '5 minutes, once', 1],
    ['Hold {H}+ days; top up collateral the day the buffer falls under 35%.', '{CAP} stays as collateral', '{H} days', 1]],
  rwa: [
    ['Mint or buy {CAP} of {N}’s yield asset on {C} (T-bill or BTC-yield receipt); complete any KYC tier minting requires.', '{CAP} capital, ~{G} gas', '20 minutes including checks', 1],
    ['Hold the receipt {H}+ days; reinvest accrued yield monthly — each reinvestment is a dated marker.', '{CAP} stays invested', '{H} days', 1],
    ['Keep one wallet for the whole hold: RWA claims often re-check identity against the holding wallet; a moved position can fail.', 'nothing', 'ongoing', 0]],
  prediction: [
    ['Fund {CAP} on {N}; place 3-5 small positions across markets (sports, politics, crypto), not one large bet.', '{CAP} of stakes, ~{G3} gas', '20 minutes to set up', 3],
    ['Trade weekly; rest one limit order as liquidity on a busy market if supported. Rewards weight volume plus consistency.', '~{G2} gas a week', '15 minutes a week', 'W2'],
    ['Stay active {H}+ days; settle or roll positions as markets resolve instead of abandoning them.', '{CAP} stays in play', '{H} days', 1]],
  chain: [
    ['Bridge {CAP} onto {N}; keep a working gas balance. Week one: use three native apps — a swap, a lending deposit, a mint or identity claim if offered.', '{CAP} bridged, ~{G3} gas and fees', '30 minutes to set up', 3],
    ['Transact weekly (swap, transfer, small lend or stake). Chain airdrops reward breadth over weeks, not one large deposit.', '~{G2} gas a week', '10 minutes a week', 'W2'],
    ['Stay active {H}+ days with some balance on-chain throughout; bridged-out wallets read as tourists.', '{CAP} stays on-chain', '{H} days', 1]],
  bridge: [
    ['Bridge {CAP} across {N} twice in week one — out on one route, back on another — for completed round trips.', '{CAP} moved, ~{G2} gas plus fees', '20 minutes to set up', 2],
    ['Bridge monthly with varied amounts and routes; keep receipts. Bridge rewards count distinct routes and months.', '~{G} gas a month plus fees', '10 minutes a month', 2],
    ['Use the bridged funds in one destination app for {H}+ days rather than bridging straight back out.', '{CAP} stays deployed', '{H} days', 1]],
  launchpad: [
    ['Stake or deposit {CAP} into {N}’s launchpad tier on {C} at the lowest tier granting allocations.', '{CAP} capital, ~{G} gas', '15 minutes to set up', 1],
    ['Join one sale at minimum size during the hold: staking without ever buying reads as idle; one real allocation anchors the record.', 'the sale ticket plus gas', '15 minutes, once', 1],
    ['Hold the tier {H}+ days and past any lockup; unstaking early usually forfeits allocation and points.', '{CAP} stays staked', '{H} days', 1]],
  privacy: [
    ['Deposit {CAP} into {N}’s shielded pool on {C} in two tranches days apart, not one round sum.', '{CAP} capital, ~{G2} gas', '15 minutes to set up', 2],
    ['Make 2-3 shielded transfers across the hold, spaced weeks apart, so the wallet shows continued use.', '~{G} gas each', '5 minutes each', 3],
    ['Hold {H}+ days; check the compliance posture monthly — privacy rules move fast and exits can be gated.', '{CAP} stays shielded', '{H} days', 1]],
  yield: [
    ['Deposit {CAP} into {N}’s longest-running vault or strategy on {C}. Track record over headline APY — the farm is the deposit history.', '{CAP} capital, ~{G} gas', '10 minutes to set up', 1],
    ['Compound or claim rewards weekly; at day 14 move ~20% into a second {N} strategy for breadth.', '~{G} gas a week', '5 minutes a week', 'W'],
    ['Hold {H}+ days. Points are time-weighted; balance age beats size spikes.', '{CAP} stays deposited', '{H} days', 1]],
  generic: [
    ['Deposit {CAP} into {N} on {C}; use its core feature once in week one (deposit, lock, purchase or position — whatever the app is built around).', '{CAP} capital, ~{G} gas', '15 minutes to set up', 1],
    ['Repeat the core action weekly with varied amounts: a steady rhythm is the pattern reward programs are built to find.', '~{G} gas a week', '10 minutes a week', 'W'],
    ['Keep the position open {H}+ days and through any lockup the product carries.', '{CAP} stays in place', '{H} days', 1]],
};

/** Fill a playbook template with one protocol's own figures. */
function fill(tpl: string, ctx: Record<string, string>): string {
  return tpl.replace(/\{N\}/g, ctx.N!).replace(/\{C\}/g, ctx.C!).replace(/\{CAP\}/g, ctx.CAP!)
    .replace(/\{G3\}/g, ctx.G3!).replace(/\{G2\}/g, ctx.G2!).replace(/\{G\}/g, ctx.G!).replace(/\{H\}/g, ctx.H!);
}

/** The family's three core steps, filled with the protocol's name, chain, capital, gas and hold. */
function familySteps(family: string, name: string, chain: string, capital: number, gas: number, hold: number): FarmStep[] {
  const weekly = Math.max(2, Math.round(hold / 7));
  const ctx: Record<string, string> = {
    N: name, C: chain, CAP: fmtUsd(capital),
    G: fmtGas(gas), G2: fmtGas(gas * 2), G3: fmtGas(gas * 3), H: String(hold),
  };
  return (PLAYBOOKS[family] ?? PLAYBOOKS.generic!).map(([text, cost, time, txs]) => ({
    text: fill(text, ctx),
    cost: fill(cost, ctx),
    time: fill(time, ctx),
    txs: txs === 'W' ? weekly : txs === 'W2' ? weekly * 2 : txs === 'W3' ? weekly * 3 : (txs as number),
  }));
}

/** A step as one board string: its action, then its cost and time, inside the gate's 20..600. */
export function stepText(step: FarmStep): string {
  const suffix = ` Cost: ${step.cost}. Time: ${step.time}.`;
  let text = step.text;
  if (text.length + suffix.length > 600) {
    const room = 600 - suffix.length;
    const cut = text.lastIndexOf('. ', room - 1);
    text = cut > 80 ? text.slice(0, cut + 1) : `${text.slice(0, room - 3)}...`;
  }
  const s = `${text}${suffix}`;
  return s.length < 20 ? `${s} Hold the position and check the protocol’s own page.` : s;
}

/**
 * One protocol's farm plan, derived from its own record: family playbook, cheapest-chain routing,
 * capital scaled to its TVL, a hold from its age, and a momentum note from its 7-day change.
 */
export function farmPlan(p: SnapshotProtocol, age: number | null): FarmPlan {
  const family = familyOf(p.category);
  const { chain, gas } = farmChain(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const g = p.change_7d;
  const multiChain = p.chains.length > 1 && p.chains[0] !== chain;
  const steps: FarmStep[] = [
    {
      text: multiChain
        ? `Create a fresh wallet used only for this farm. ${p.name} runs on ${p.chains.length} chains; farm on ${chain}, its cheapest deployment, funded by exchange withdrawal, never from your main wallet.`
        : `Create a fresh wallet used only for this farm; fund it on ${chain} by exchange withdrawal, never from your main wallet. Keep the seed offline and the history clean.`,
      cost: `withdrawal fee plus ~${fmtGas(gas)} gas`,
      time: '10 minutes',
      txs: 1,
    },
    ...familySteps(family, p.name, chain, capital, gas, hold),
  ];
  if (g !== null && g > 25) {
    steps.splice(2, 0, {
      text: `Start within 48 hours: ${p.name}’s TVL is up ${g.toFixed(1)}% in seven days, and points programs weight early wallets. Open now, refine later.`,
      cost: 'nothing extra',
      time: 'this week',
      txs: 0,
    });
  } else if (g !== null && g < -20) {
    steps.splice(2, 0, {
      text: `Open at half size first: ${p.name}’s TVL fell ${Math.abs(g).toFixed(1)}% in seven days. Add the rest after TVL holds steady for a week; farming a freefall wastes gas.`,
      cost: 'nothing extra',
      time: 'this week',
      txs: 0,
    });
  }
  steps.push(
    {
      text: `Check ${p.name}’s points page weekly and link this wallet if a program runs. Claim only from links the protocol publishes; never pay a fee to claim.`,
      cost: 'no fee to check',
      time: '5 minutes a week',
      txs: 1,
    },
    {
      text: `Log wallet, dates, amounts and hashes. If a token is announced you can prove the record and unwind in one pass.`,
      cost: 'nothing but the log',
      time: '5 minutes',
      txs: 0,
    },
  );
  const txs = steps.reduce((n, s) => n + s.txs, 0);
  const weeks = Math.max(2, Math.round(hold / 7));
  const months = Math.max(1, Math.round(hold / 30));
  return {
    steps: steps.map(stepText),
    stepDetails: steps.map(({ text, cost, time }) => ({ text, cost, time })),
    capital,
    gasTotal: Math.round(txs * gas * 100) / 100,
    holdDays: hold,
    activeMinutes: steps.reduce((n, s) => n + stepMinutes(s, weeks, months), 0),
    chain,
    risks: RISKS[family] ?? RISKS.generic!,
  };
}
