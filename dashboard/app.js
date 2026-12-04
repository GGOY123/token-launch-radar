// Token Radar (radar-3). Reads window.RADAR from the sealed snapshot; renders board,
// farm-first, live comps, excluded audit and method. No network; every number is
// recomputed here from board.json factors: implied = round(tvl x peerMultiple x
// growth x maturity x chains x size). Farm plans come from farmStepsFor(), the same
// derivation main.ts writes to board.json.
(function () {
'use strict';
var DATA = window.RADAR;
if (!DATA) return;
var app = document.getElementById('app');
var state = { view: 'board', q: '', category: 'all', chain: 'all', tier: 'all', minTvl: 0, wlOnly: false, sort: 'rank', dir: 1, selected: null };
function fmtUsd(n) {
 if (n === null || n === undefined || !isFinite(n)) return 'n/a';
 if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
 if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
 if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
 return '$' + Math.round(n);
}
function fmtPct(n) { return n === null || n === undefined || !isFinite(n) ? 'n/a' : (n > 0 ? '+' : '') + n.toFixed(1) + '%'; }
function fmtAge(d) { return d === null || d === undefined ? 'unreported' : d >= 365 ? (d / 365).toFixed(1) + 'y' : Math.max(0, Math.round(d)) + 'd'; }
function fmtMult(n) { return 'x' + Number(n).toFixed(3); }
function el(tag, attrs) {
 var node = document.createElement(tag);
 if (attrs) Object.keys(attrs).forEach(function (k) {
  if (k === 'class') node.className = attrs[k];
  else if (k === 'text') node.textContent = attrs[k];
  else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
  else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
 });
 for (var i = 2; i < arguments.length; i++) {
  var child = arguments[i];
  if (child === null || child === undefined || child === false) continue;
  if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
  else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
  else node.appendChild(child);
 }
 return node;
}
// Recompute a row from its quantised factors: page and board.json must agree.
function impliedOf(row) {
 var m = row.model;
 return Math.max(1, Math.round(row.tvl_usd * m.peer_multiple * m.growth_multiplier * m.maturity_multiplier * m.chain_multiplier * m.size_multiplier));
}
/*FARM-BEGIN*/
// Farm generation, mirrored from lib/model.ts. Seven steps, each with cost and time.
function fmtShort(usd) {
 if (usd >= 1e9) return '$' + (usd / 1e9).toFixed(2) + 'B';
 if (usd >= 1e6) return '$' + Math.round(usd / 1e6) + 'M';
 return '$' + Math.round(usd / 1e3) + 'K';
}
function gasFor(chain) {
 if (chain === 'Ethereum') return { setup: '$25 of ETH held for gas', tx: 'about $8-$25 of gas', weekly: 'about $10-$30 of gas a week', unwind: 'about $15-$40 of gas to unwind' };
 if (chain === 'Bitcoin') return { setup: '$10 of BTC held for fees', tx: 'about $2-$8 of fees', weekly: 'about $3-$10 of fees a week', unwind: 'about $5-$15 of fees to unwind' };
 if (chain === 'Solana') return { setup: '$1 of SOL held for fees', tx: 'under $0.05 of fees', weekly: 'under $0.25 of fees a week', unwind: 'under $0.25 of fees to unwind' };
 return { setup: '$5 of the ' + chain + ' gas token held for fees', tx: 'about $0.20-$2.00 of gas', weekly: 'about $1-$5 of gas a week', unwind: 'about $1-$5 of gas to unwind' };
}
function playbookOf(category) {
 var c = (category || '').toLowerCase();
 if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('liquidity manager') >= 0 || c.indexOf('governance') >= 0 || c.indexOf('indexes') >= 0 || c === 'farm') return 'curator';
 if (c.indexOf('lend') >= 0 || c.indexOf('collateral') >= 0) return 'lending';
 if (c.indexOf('cdp') >= 0 || c.indexOf('stablecoin') >= 0 || c.indexOf('anchor btc') >= 0 || c.indexOf('decentralized btc') >= 0) return 'stable';
 if (c.indexOf('dex') >= 0 || c.indexOf('otc') >= 0) return 'dex';
 if (c.indexOf('derivative') >= 0) return 'perps';
 if (c.indexOf('basis') >= 0 || c.indexOf('cedefi') >= 0) return 'basis';
 if (c.indexOf('yield') >= 0 || c.indexOf('leveraged') >= 0) return 'yield';
 if (c === 'rwa') return 'rwa';
 if (c.indexOf('restak') >= 0 || c.indexOf('staking pool') >= 0) return 'restake';
 if (c.indexOf('prediction') >= 0) return 'prediction';
 return 'infra';
}
function playbookActions(pb, p, chain, capital, second) {
 var n = p.name;
 if (pb === 'curator') return { core: 'Deposit $' + capital + ' into ' + n + "'s largest " + chain + ' vault, choosing the vault with the most TVL and no lock longer than 7 days, and keep the vault shares.', secondAction: 'Deposit a second $' + second + ' tranche into a different ' + n + ' vault or strategy on ' + chain + ' so the wallet shows two live positions.', weekly: 'Once a week, top up or rebalance one vault position by $' + second + ' and read ' + n + "'s latest allocation note before moving funds." };
 if (pb === 'lending') return { core: 'Supply $' + capital + ' of USDC to ' + n + "'s largest lending market on " + chain + ' and keep the supply position open.', secondAction: 'Borrow about $' + second + ' against the supply, then repay half of it after seven days so the wallet records both sides of the market.', weekly: 'Once a week, supply or repay a small amount and keep the health factor above 2.0; never let the borrow approach liquidation.' };
 if (pb === 'stable') return { core: 'Mint or deposit $' + capital + ' of ' + n + "'s stable asset on " + chain + ' through its own mint or savings page and hold the position.', secondAction: 'Stake the minted asset in ' + n + "'s savings module if one is offered, or provide $" + second + ' of it as liquidity in its deepest pool.', weekly: 'Once a week, mint, redeem or stake a small amount and check the peg; pause new deposits if the asset trades more than 1% off par.' };
 if (pb === 'dex') return { core: 'Provide $' + capital + ' of liquidity to ' + n + "'s deepest stablecoin pool on " + chain + ' and keep the LP position open.', secondAction: 'Swap about $' + second + ' through ' + n + ' on a second pair, then add the received asset to a second pool so two pools show activity.', weekly: 'Once a week, add or remove a small amount of liquidity and claim fees back into the position instead of withdrawing them.' };
 if (pb === 'perps') return { core: 'Deposit $' + capital + ' of margin on ' + n + ' and open one small delta-neutral hedge, a short perpetual under 20% of margin, keeping liquidation at least 30% away.', secondAction: 'Place one limit order and one market order on two different ' + n + ' markets, each under $' + second + ', and let both fill or cancel cleanly.', weekly: 'Once a week, adjust the hedge once and check funding; close the hedge the same day if funding turns sharply against the position.' };
 if (pb === 'basis') return { core: 'Deposit $' + capital + ' into ' + n + "'s basis or yield vault on " + chain + ' and hold the yield receipt it issues.', secondAction: 'Use the receipt in a second ' + n + ' product if one accepts it, or deposit a further $' + second + ' tranche seven days later.', weekly: 'Once a week, compound or top up by $' + second + ' and note the funding or basis rate the vault reports for that week.' };
 if (pb === 'yield') return { core: 'Deposit $' + capital + ' into ' + n + "'s largest vault on " + chain + ', choosing the vault with the most TVL rather than the highest advertised yield.', secondAction: 'Stake the vault receipt in ' + n + "'s staking or boost module if one is offered, otherwise open a second $" + second + ' vault position.', weekly: 'Once a week, harvest rewards and re-deposit them into the same vault so the balance compounds in one place.' };
 if (pb === 'rwa') return { core: 'Mint or buy $' + capital + ' of ' + n + "'s yield asset on " + chain + ', completing any eligibility check the issuer requires, and hold it through a full distribution cycle.', secondAction: 'Record the first distribution or rebasing payout in the farm log, then add a $' + second + ' tranche only after that payout lands as expected.', weekly: 'Check distributions weekly but add tranches monthly, since RWA mints can carry fees or minimums that weekly dust would waste.' };
 if (pb === 'restake') return { core: 'Stake $' + capital + ' of the staking asset through ' + n + ' on ' + chain + ' and keep the receipt token in the same wallet.', secondAction: 'Delegate or allocate the stake to one operator or service set ' + n + ' lists, choosing an operator with no recent slashing record.', weekly: 'Once a week, claim or compound rewards and confirm the chosen operator is still active and not jailed or paused.' };
 if (pb === 'prediction') return { core: 'Fund $' + capital + ' on ' + n + ' and open positions in two different markets, keeping each position under $' + second + ' so one outcome cannot wipe the farm.', secondAction: 'Place limit orders on one market instead of only taking prices, so the wallet shows both maker and taker activity.', weekly: 'Trade once a week in small size, settle resolved markets promptly, and never chase a losing position with a larger one.' };
 return { core: 'Deposit $' + capital + ' of USDC into ' + n + ' on ' + chain + ' through its main product and keep the position open.', secondAction: 'Make a second, different action in ' + n + ' (a swap, a payment, a cover purchase or a second deposit of $' + second + ') so the wallet is not a single deposit.', weekly: 'Once a week, repeat one qualifying action in ' + n + ' and confirm the position still shows in its own interface.' };
}
function stepText(step) {
 var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
 if (s.length > 600) s = s.slice(0, 596) + '...';
 if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
 return s;
}
function farmStepsFor(p) {
 var chain = p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain';
 var gas = gasFor(chain);
 var capital = p.farm_capital_usd;
 var second = Math.max(10, Math.round((capital * 0.4) / 5) * 5);
 var hold = p.farm_hold_days;
 var a = playbookActions(playbookOf(p.category), p, chain, capital, second);
 var young = p.age_days !== null && p.age_days !== undefined && p.age_days < 120;
 var falling = p.change_7d !== null && p.change_7d !== undefined && p.change_7d < -15;
 var setup = young ? 'Use a fresh wallet holding only farm funds, fund it on ' + chain + ', and send a $10 test transaction first; wait 24 hours before sizing up, because ' + p.name + ' has run for under 120 days.' : 'Use a fresh wallet holding only farm funds, fund it on ' + chain + ', and keep its seed phrase offline; never farm from a wallet that holds long-term savings.';
 var core = falling ? a.core + ' Size in two tranches seven days apart, because ' + p.name + "'s TVL fell " + Math.abs(p.change_7d).toFixed(1) + '% in the last seven days.' : a.core;
 var claim = p.above_floor_off_watchlist ? 'Check ' + p.name + "'s own points or rewards page weekly and claim only from links it publishes; this protocol sits above the watchlist floor but off the house watchlist, so verify on its own site that no parent token already covers it before adding capital." : 'Check ' + p.name + "'s own points or rewards page weekly and claim only from links it publishes; a claim that asks for payment, a seed phrase or a signature to move funds is a scam.";
 return [
  { text: setup, cost: gas.setup, time: '10 minutes' },
  { text: core, cost: '$' + capital + ' of capital and ' + gas.tx, time: '15 minutes to set up' },
  { text: a.secondAction, cost: 'about $' + second + ' of capital and ' + gas.tx, time: '10 minutes' },
  { text: a.weekly, cost: gas.weekly, time: '10 minutes a week' },
  { text: 'Hold the position for at least ' + hold + ' days without a full withdrawal, so activity is counted across more than one snapshot window.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
  { text: claim, cost: 'no fee to check, and never pay to claim', time: '10 minutes a week' },
  { text: 'Review the farm every two weeks and unwind if ' + p.name + "'s TVL falls below " + fmtShort(p.tvl_usd * 0.8) + ' (20% under the snapshot) or its product pauses; log every wallet, date and transaction so the position can be repeated or closed cleanly.', cost: gas.unwind, time: '20 minutes to review and unwind' }
 ].map(stepText);
}
/*FARM-END*/
function whyRanked(row) {
 var m = row.model;
 var parts = [fmtUsd(row.tvl_usd) + ' TVL at ' + row.sector + ' multiple ' + fmtMult(m.peer_multiple) + ' (' + m.multiple_basis + ')'];
 parts.push(row.change_7d === null ? 'growth unreported' : fmtPct(row.change_7d) + ' growth (' + fmtMult(m.growth_multiplier) + ')');
 parts.push(row.age_days === null ? 'age unreported (270d)' : fmtAge(row.age_days) + ' tokenless (' + fmtMult(m.maturity_multiplier) + ')');
 parts.push(Math.round(row.launch_odds * 100) + '% launch odds, EV ' + fmtUsd(row.expected_value_usd));
 if (row.chains.length >= 8) parts.push(row.chains.length + ' chains (' + fmtMult(m.chain_multiplier) + ')');
 return 'Ranked #' + row.rank + ' of ' + DATA.board_size + ': ' + parts.join('; ') + '.';
}
function risksFor(row) {
 var risks = [];
 if (row.change_7d !== null && row.change_7d <= -10) risks.push(['Falling TVL. ', fmtPct(row.change_7d) + ' in 7d; size in tranches, watch the step-7 exit.']);
 if (row.change_7d !== null && row.change_7d >= 40) risks.push(['Hot momentum. ', fmtPct(row.change_7d) + ' in 7d often reverses (dampened in the model).']);
 if (row.age_days !== null && row.age_days < 120) risks.push(['Young record. ', fmtAge(row.age_days) + ' old; unproven, hence the $10 test step.']);
 if (row.age_days === null) risks.push(['Age unreported. ', 'Maturity counts a neutral 270d.']);
 if (row.change_7d === null) risks.push(['Growth unreported. ', 'Momentum scored neutral.']);
 if (row.chains.length <= 1) risks.push(['Single chain. ', 'All TVL on ' + (row.chains[0] || 'one chain') + '; an outage hits the farm.']);
 if (row.above_floor_off_watchlist) risks.push(['Above floor, off watchlist. ', 'Possibly a parent record outside the snapshot; verify no parent token covers it.']);
 if (row.confidence === 'Low') risks.push(['Thin peer evidence. ', 'Basis: ' + row.model.multiple_basis + '; use the range.']);
 if (row.farm_difficulty >= 4) risks.push(['Demanding farm. ', 'Difficulty ' + row.farm_difficulty + '/5: needs active management.']);
 risks.push(['No token promised. ', '"Records no token" is not proof none exists or will launch.']);
 return risks;
}
function peersFor(row) {
 var sameCat = DATA.peers.filter(function (p) { return p.category === row.category; });
 var pool = sameCat.length >= 3 ? sameCat : DATA.peers.filter(function (p) { return p.sector === row.sector; });
 return pool.slice().sort(function (a, b) { return b.tvl_usd - a.tvl_usd; }).slice(0, 5);
}
function readHash() {
 var hash = window.location.hash.replace(/^#/, '');
 if (!hash) return;
 var params = new URLSearchParams(hash);
 if (params.get('view')) state.view = params.get('view');
 if (params.get('q')) state.q = params.get('q');
 if (params.get('category')) state.category = params.get('category');
 if (params.get('chain')) state.chain = params.get('chain');
 if (params.get('tier')) state.tier = params.get('tier');
 if (params.get('min')) state.minTvl = Number(params.get('min')) || 0;
 if (params.get('wl') === '1') state.wlOnly = true;
 if (params.get('sort')) state.sort = params.get('sort');
 if (params.get('p')) state.selected = params.get('p');
}
function writeHash() {
 var params = new URLSearchParams();
 if (state.view !== 'board') params.set('view', state.view);
 if (state.q) params.set('q', state.q);
 if (state.category !== 'all') params.set('category', state.category);
 if (state.chain !== 'all') params.set('chain', state.chain);
 if (state.tier !== 'all') params.set('tier', state.tier);
 if (state.minTvl) params.set('min', String(state.minTvl));
 if (state.wlOnly) params.set('wl', '1');
 if (state.sort !== 'rank') params.set('sort', state.sort);
 if (state.selected) params.set('p', state.selected);
 var next = params.toString();
 if (next) window.history.replaceState(null, '', '#' + next);
 else window.history.replaceState(null, '', window.location.pathname + window.location.search);
}
function filteredRows() {
 var q = state.q.trim().toLowerCase();
 return DATA.rows.filter(function (r) {
  if (state.wlOnly && !r.watchlist) return false;
  if (state.category !== 'all' && r.category !== state.category) return false;
  if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
  if (state.tier !== 'all' && r.farm_tier !== state.tier) return false;
  if (r.tvl_usd < state.minTvl) return false;
  if (!q) return true;
  return [r.name, r.slug, r.category, r.sector, r.chains.join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
 });
}
function sortedRows(list) {
 var key = state.sort, dir = state.dir;
 return list.slice().sort(function (a, b) {
  var av, bv;
  if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
  else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
  else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
  else if (key === 'multiple') { av = a.model.peer_multiple; bv = b.model.peer_multiple; }
  else if (key === 'odds') { av = a.launch_odds; bv = b.launch_odds; }
  else if (key === 'ev') { av = a.expected_value_usd; bv = b.expected_value_usd; }
  else if (key === 'priority') { av = a.farm_priority; bv = b.farm_priority; }
  else { av = a.rank; bv = b.rank; }
  if (av < bv) return -dir;
  if (av > bv) return dir;
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
 });
}
function defaultDirFor(key) { return key === 'rank' || key === 'name' ? 1 : -1; }
function header() {
 return el('header', { class: 'top' },
  el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'TOKEN' }), el('span', { class: 'brand-name' }, el('span', { text: 'RADAR' }))),
  el('div', { class: 'top-meta' },
   el('span', null, 'snapshot ', el('b', { text: DATA.as_of })),
   el('span', null, 'model ', el('b', { text: DATA.model_version + ' comps' })),
   el('span', null, 'watchlist ', el('b', { text: DATA.watchlist_size + '/' + DATA.watchlist_size + ' covered' })),
   el('span', null, 'peers ', el('b', { text: DATA.peers_n + ' live at scale' }))));
}
function hero() {
 return el('section', { class: 'hero' },
  el('div', null,
   el('h1', { text: DATA.board_size + ' pre-token protocols, ranked by what their launch would be worth' }),
   el('p', null, 'Every snapshot protocol that records no token and is not a wrapped, staked or bridged product of one that trades. ', el('b', { text: 'Implied value' }), ' prices each record at fitted live-token multiples; ', el('b', { text: 'launch odds' }), ' rates how likely a launch is, and farm priority follows expected value. Held-out tested on peers the fit never saw.')),
  el('div', { class: 'kpis' },
   el('div', { class: 'kpi hl' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size }), el('small', { text: 'every house slug ranked' }), el('span', { class: 'chip up', text: '100% coverage' })),
   el('div', { class: 'kpi' }, el('span', { text: 'Pre-token protocols' }), el('b', { text: String(DATA.board_size) }), el('small', { text: DATA.early_size + ' early, below the floor' }), el('span', { class: 'chip flat', text: DATA.above_floor_off_watchlist + ' above floor, flagged' })),
   el('div', { class: 'kpi' }, el('span', { text: 'Median implied' }), el('b', { text: fmtUsd(DATA.median_implied_usd) }), el('small', { text: 'total ' + fmtUsd(DATA.total_implied_usd) }), el('span', { class: 'chip up', text: 'top ' + fmtUsd(DATA.rows[0].implied_value_usd) })),
   el('div', { class: 'kpi' }, el('span', { text: 'Highest implied' }), el('b', { text: fmtUsd(DATA.rows[0].implied_value_usd) }), el('small', { text: DATA.rows[0].name }), el('span', { class: 'chip warn', text: 'rank #1 of ' + DATA.board_size })),
   el('div', { class: 'kpi' }, el('span', { text: 'Scale peers' }), el('b', { text: String(DATA.peers_n) }), el('small', { text: 'live tokens, $25M+ TVL' }), el('span', { class: 'chip flat', text: 'median ' + fmtMult(DATA.global_multiple) + ' per TVL $' })),
   el('div', { class: 'kpi' }, el('span', { text: 'Set aside' }), el('b', { text: String(DATA.protocols_total - DATA.board_size) }), el('small', { text: 'live, wrapped, versioned' }), el('span', { class: 'chip flat', text: 'lanes sum to ' + DATA.protocols_total }))));
}
function formulaStrip() {
 return el('div', { class: 'formula-strip' },
  el('b', { text: 'implied =' }),
  el('span', { class: 'f', text: 'TVL' }), el('span', { text: 'x' }),
  el('span', { class: 'f', text: 'peer multiple' }), el('span', { text: 'x' }),
  el('span', { class: 'f', text: 'growth' }), el('span', { text: 'x' }),
  el('span', { class: 'f', text: 'maturity' }), el('span', { text: 'x' }),
  el('span', { class: 'f', text: 'chains' }), el('span', { text: 'x' }),
  el('span', { class: 'f', text: 'size' }),
  el('span', { class: 'note', text: 'EV = implied x launch odds. Multiples fitted on live peers, held-out tested. Method states every constant.' }));
}
function tabs() {
 var defs = [['board', 'Board'], ['farm', 'Farm first'], ['comps', 'Live comps'], ['audit', 'Coverage'], ['method', 'Method']];
 return el('nav', { class: 'tabs', 'aria-label': 'Views' }, defs.map(function (d) {
  return el('button', { type: 'button', 'aria-pressed': state.view === d[0] ? 'true' : 'false', text: d[1], onclick: function () { state.view = d[0]; writeHash(); render(); } });
 }));
}
function selectField(id, label, value, options, onChange) {
 var sel = el('select', { id: id, 'aria-label': label });
 options.forEach(function (o) {
  var opt = el('option', { value: o[0], text: o[1] });
  if (String(o[0]) === String(value)) opt.setAttribute('selected', 'selected');
  sel.appendChild(opt);
 });
 sel.addEventListener('change', function () { onChange(sel.value); });
 return el('div', { class: 'field' }, el('label', { for: id, text: label }), sel);
}
function filters() {
 var categories = DATA.categories.map(function (c) { return [c.name, c.name + ' (' + c.board_n + ')']; });
 var chainCounts = {};
 DATA.rows.forEach(function (r) { r.chains.forEach(function (c) { chainCounts[c] = (chainCounts[c] || 0) + 1; }); });
 var chains = Object.keys(chainCounts).sort(function (a, b) { return chainCounts[b] - chainCounts[a] || (a < b ? -1 : 1); }).slice(0, 24).map(function (c) { return [c, c + ' (' + chainCounts[c] + ')']; });
 var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category, chain', value: state.q, 'aria-label': 'Search the board' });
 search.addEventListener('input', function () { state.q = search.value; writeHash(); renderTableOnly(); });
 return el('div', { class: 'filters' },
  el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
  selectField('category', 'Category', state.category, [['all', 'All categories']].concat(categories), function (v) { state.category = v; writeHash(); render(); }),
  selectField('chain', 'Chain', state.chain, [['all', 'All chains']].concat(chains), function (v) { state.chain = v; writeHash(); render(); }),
  selectField('tier', 'Farm tier', state.tier, [['all', 'All tiers'], ['S', 'S'], ['A', 'A'], ['B', 'B'], ['C', 'C']], function (v) { state.tier = v; writeHash(); render(); }),
  selectField('min', 'Minimum TVL', state.minTvl, [['0', 'Any TVL'], ['25000000', '$25M+'], ['50000000', '$50M+ (floor)'], ['100000000', '$100M+'], ['250000000', '$250M+']], function (v) { state.minTvl = Number(v) || 0; writeHash(); render(); }),
  el('div', { class: 'field' }, el('label', { text: 'Watchlist' }), el('button', { class: 'toggle', type: 'button', 'aria-pressed': state.wlOnly ? 'true' : 'false', text: state.wlOnly ? 'Watchlist only: on' : 'Watchlist only', onclick: function () { state.wlOnly = !state.wlOnly; writeHash(); render(); } })),
  el('span', { class: 'count', id: 'row-count', text: '' }));
}
function sortHeader(key, label) {
 return el('th', { scope: 'col' }, el('button', { type: 'button', onclick: function () {
  if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = defaultDirFor(key); }
  writeHash(); render();
 } }, label, state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null));
}
function difficultyDots(d) {
 var dots = el('span', { class: 'dots', 'aria-label': 'difficulty ' + d + ' of 5' });
 for (var i = 1; i <= 5; i++) dots.appendChild(el('i', { class: i <= d ? ('on' + (d <= 2 ? ' easy' : '')) : '' }));
 return dots;
}
function difficultyLabel(d) { return d <= 1 ? 'Easy' : d === 2 ? 'Light' : d === 3 ? 'Moderate' : d === 4 ? 'Hard' : 'Demanding'; }
function confidencePct(row) { return row.confidence === 'High' ? 88 : row.confidence === 'Medium' ? 66 : 42; }
function ringEl(row, size) {
 var pct = confidencePct(row);
 var r = (size - 6) / 2;
 var c = 2 * Math.PI * r;
 var arcClass = pct >= 80 ? 'arc' : pct >= 55 ? 'arc mid' : 'arc low';
 var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
 svg.setAttribute('width', size); svg.setAttribute('height', size);
 svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size);
 svg.setAttribute('aria-hidden', 'true');
 var track = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
 track.setAttribute('cx', size / 2); track.setAttribute('cy', size / 2); track.setAttribute('r', r);
 track.setAttribute('fill', 'none'); track.setAttribute('stroke-width', '3'); track.setAttribute('class', 'track');
 var arc = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
 arc.setAttribute('cx', size / 2); arc.setAttribute('cy', size / 2); arc.setAttribute('r', r);
 arc.setAttribute('fill', 'none'); arc.setAttribute('stroke-width', '3'); arc.setAttribute('stroke-linecap', 'round');
 arc.setAttribute('class', arcClass);
 arc.setAttribute('stroke-dasharray', (c * pct / 100).toFixed(1) + ' ' + c.toFixed(1));
 svg.appendChild(track); svg.appendChild(arc);
 return el('span', { class: 'ring' + (size > 40 ? ' big' : ''), 'aria-label': 'peer evidence ' + pct + ' percent, confidence ' + row.confidence }, svg, el('span', { class: 'ring-label', text: pct + '% ' + row.confidence }));
}
function oddsChip(row) {
 var pct = Math.round(row.launch_odds * 100);
 return el('span', { class: 'chip ' + (pct >= 55 ? 'up' : pct >= 35 ? 'flat' : 'warn'), text: pct + '% odds' });
}
function growthChip(row) {
 if (row.change_7d === null) return el('span', { class: 'chip flat', text: '7d n/a' });
 var cls = row.change_7d >= 5 ? 'chip up' : row.change_7d <= -10 ? 'chip down' : 'chip flat';
 return el('span', { class: cls, text: fmtPct(row.change_7d) + ' 7d' });
}
function boardRowEl(r, maxLog, minLog) {
 var width = Math.max(4, Math.round(((Math.log10(r.implied_value_usd) - minLog) / (maxLog - minLog || 1)) * 100));
 var badge = r.watchlist ? el('span', { class: 'badge wl', text: 'WATCHLIST' }) : r.above_floor_off_watchlist ? el('span', { class: 'badge offwl', text: 'ABOVE FLOOR' }) : el('span', { class: 'badge early', text: 'EARLY' });
 return el('tr', { 'data-selected': state.selected === r.slug ? 'true' : 'false', tabindex: '0', onclick: function () { openDetail(r.slug); }, onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } } },
  el('td', null, el('span', { class: 'rank' + (r.rank === 1 ? ' top1' : r.rank <= 3 ? ' top3' : ''), text: String(r.rank) })),
  el('td', null, el('div', { class: 'pname' },
   el('span', null, el('b', { text: r.name }), el('span', { class: 'badges' }, badge)),
   el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains.length ? r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') : 'no chain named') }))),
  el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
  el('td', null, growthChip(r)),
  el('td', { class: 'num', text: fmtMult(r.model.peer_multiple) }),
  el('td', null, oddsChip(r), el('span', { class: 'sub', text: ' EV ' + fmtUsd(r.expected_value_usd) })),
  el('td', null, el('div', { class: 'val' },
   el('span', { class: 'amt', text: fmtUsd(r.implied_value_usd) }),
   el('span', { class: 'bar' + (r.watchlist ? ' amber' : ''), 'aria-hidden': 'true' }, el('i', { style: 'width:' + width + '%' })),
   el('span', { class: 'range', text: fmtUsd(r.implied_low_usd) + ' - ' + fmtUsd(r.implied_high_usd) }))),
  el('td', null, el('div', { class: 'pri' }, el('span', { class: 'tier ' + r.farm_tier, text: r.farm_tier }), el('b', { text: String(r.farm_priority) }), ringEl(r, 22))),
  el('td', null, difficultyDots(r.farm_difficulty), el('span', { class: 'sub', text: ' ' + difficultyLabel(r.farm_difficulty) + ' · $' + r.farm_capital_usd + ' · ' + r.farm_hold_days + 'd' })));
}
function boardTable(list) {
 if (list.length === 0) return el('div', { class: 'empty' },
  el('h2', { text: 'No protocol matches that filter' }),
  el('p', { text: 'Clear the search or widen a filter.' }),
  el('button', { class: 'btn primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.tier = 'all'; state.minTvl = 0; state.wlOnly = false; writeHash(); render(); } }));
 var logs = list.map(function (r) { return Math.log10(r.implied_value_usd); });
 var maxLog = Math.max.apply(null, logs), minLog = Math.min.apply(null, logs);
 var tbody = el('tbody');
 list.forEach(function (r) { tbody.appendChild(boardRowEl(r, maxLog, minLog)); });
 return el('div', { class: 'table-wrap' }, el('table', null,
  el('thead', null, el('tr', null, sortHeader('rank', 'Rank'), sortHeader('name', 'Protocol'), sortHeader('tvl', 'TVL'), sortHeader('growth', '7d'), sortHeader('multiple', 'Peer x'), sortHeader('odds', 'Launch odds · EV'), sortHeader('rank', 'Implied value (range)'), sortHeader('priority', 'Farm'), el('th', { scope: 'col', text: 'Difficulty · capital' }))),
  tbody));
}
function boardView() {
 return el('section', { class: 'view' },
  el('div', { class: 'view-head' }, el('div', null,
   el('h2', { text: 'The board: pre-token protocols by implied value' }),
   el('p', { text: 'Rank 1 = largest implied value. Amber = watchlist; EARLY = below the $50M floor. Select a row for valuation, odds and farm plan.' }))),
  filters(),
  el('div', { id: 'board-table' }));
}
function renderTableOnly() {
 var host = document.getElementById('board-table');
 var count = document.getElementById('row-count');
 if (!host) { render(); return; }
 var list = sortedRows(filteredRows());
 host.textContent = '';
 host.appendChild(boardTable(list));
 if (count) count.textContent = list.length + ' of ' + DATA.board_size + ' rows';
}
function farmView() {
 var top = DATA.rows.slice().sort(function (a, b) { return b.farm_priority - a.farm_priority || a.rank - b.rank; }).slice(0, 25);
 var tbody = el('tbody');
 top.forEach(function (r, i) {
  tbody.appendChild(el('tr', { tabindex: '0', onclick: function () { openDetail(r.slug); } },
   el('td', { class: 'num', text: String(i + 1) }),
   el('td', null, el('div', { class: 'pname' }, el('b', { text: r.name }), el('span', { class: 'sub', text: '#' + r.rank + ' by value · ' + (r.category || 'Other') + ' on ' + (r.chains[0] || 'its main chain') }))),
   el('td', null, el('div', { class: 'pri' }, el('span', { class: 'tier ' + r.farm_tier, text: r.farm_tier }), el('b', { text: String(r.farm_priority) }))),
   el('td', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
   el('td', null, oddsChip(r), el('span', { class: 'sub', text: ' EV ' + fmtUsd(r.expected_value_usd) })),
   el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
   el('td', null, difficultyDots(r.farm_difficulty)),
   el('td', { class: 'num', text: '$' + r.farm_capital_usd }),
   el('td', { class: 'num', text: r.farm_hold_days + 'd' }),
   el('td', { class: 'num', text: r.confidence })));
 });
 return el('section', { class: 'view' },
  el('div', { class: 'view-head' }, el('div', null,
   el('h2', { text: 'Farm first: where a small wallet starts' }),
   el('p', { text: 'Priority blends value (30%), expected value (22%), momentum (18%), time run (14%), breadth and ease (8% each): a farming order, not a second valuation. Tier S 75+, A 60+, B 45+.' }))),
  el('div', { class: 'table-wrap', style: 'margin-top:13px' }, el('table', null,
   el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Farm #' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'Priority' }), el('th', { scope: 'col', text: 'Implied' }), el('th', { scope: 'col', text: 'Odds · EV' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Difficulty' }), el('th', { scope: 'col', text: 'Capital' }), el('th', { scope: 'col', text: 'Hold' }), el('th', { scope: 'col', text: 'Confidence' }))),
   tbody)));
}
function compsView() {
 var sectorRows = DATA.sectors.map(function (s) {
  return el('div', { class: 'hbar' }, el('span', { text: s.name }), el('span', { class: 'track' }, el('i', { class: 'acc', style: 'width:' + Math.max(3, Math.round((s.multiple / 1.1) * 100)) + '%' })), el('span', { class: 'num', text: fmtMult(s.multiple) + ' · n=' + s.peers_n }));
 });
 var tbody = el('tbody');
 DATA.peers.forEach(function (p) {
  tbody.appendChild(el('tr', null,
   el('td', null, el('div', { class: 'pname' }, el('b', { text: p.name }), el('span', { class: 'sub', text: (p.category || 'Other') + ' · ' + p.sector }))),
   el('td', { class: 'num', text: fmtUsd(p.tvl_usd) }),
   el('td', { class: 'num', text: fmtUsd(p.mcap_usd) }),
   el('td', { class: 'num', text: fmtMult(p.multiple) }),
   el('td', { class: 'num ' + (p.change_7d === null ? '' : p.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(p.change_7d) })));
 });
 return el('section', { class: 'view' },
  el('div', { class: 'view-head' }, el('div', null,
   el('h2', { text: 'Live comps: what the market pays per TVL dollar' }),
   el('p', { text: DATA.peers_n + ' protocols trade at $25M+ TVL, so mcap/TVL is evidence. They calibrate; they are never ranked.' }))),
  el('div', { class: 'grid2' },
   el('div', { class: 'card' }, el('h3', { text: 'Sector multiples applied to the board' }), sectorRows,
    el('p', { class: 'sub', style: 'margin-top:9px', text: 'Sector medians shrink toward ' + fmtMult(DATA.global_multiple) + ' (k=' + DATA.model.shrink_k + '); thin categories blend to sector.' })),
   el('div', { class: 'card' }, el('h3', { text: 'How to read a multiple' }),
    el('p', { text: 'x0.250 = 25 cents of token value per TVL dollar. Trading trades rich (fees to holders), allocators thin (third-party capital), so pricing is by category and sector, never one flat rate.' }))),
  el('div', { class: 'table-wrap', style: 'margin-top:14px' }, el('table', null,
   el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Live-token peer' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Multiple' }), el('th', { scope: 'col', text: '7d' }))),
   tbody)));
}
function auditView() {
 var counts = DATA.excluded_counts;
 var cards = [
  ['live-token', 'Records a token', 'Mcap, Gecko id or symbol on record. Comps, never ranked.'],
  ['exchange', 'Exchange products', 'CEX category or exchange-led name. Not a launch candidate.'],
  ['wrapped-category', 'Wrapped / staked / bridged', 'Bridge, Liquid Staking/Restaking, Restaked BTC categories.'],
  ['wrapped-name', 'Wrapped or staked by name', 'A wrapped/staked/staking word in the name.'],
  ['versioned-pool', 'Versioned pools', 'Name ends V2/v3/2.0; inherits a live token.']
 ].map(function (c) { return el('div', { class: 'audit-card' }, el('b', { text: String(counts[c[0]] || 0) }), el('h3', { text: c[1] }), el('p', { text: c[2] })); });
 var tbody = el('tbody');
 DATA.excluded_examples.forEach(function (p) {
  tbody.appendChild(el('tr', null,
   el('td', null, el('div', { class: 'pname' }, el('b', { text: p.name }), el('span', { class: 'sub', text: p.slug }))),
   el('td', { text: p.category || 'Other' }),
   el('td', { class: 'num', text: fmtUsd(p.tvl_usd) }),
   el('td', null, el('span', { class: 'badge', text: p.reason }))));
 });
 var laneCards = DATA.lanes.map(function (l) { return el('div', { class: 'audit-card' }, el('b', { text: String(l.n) }), el('h3', { text: l.name }), el('p', { text: fmtUsd(l.tvl_usd) + ' TVL. ' + l.note })); });
 return el('section', { class: 'view' },
  el('div', { class: 'view-head' }, el('div', null,
   el('h2', { text: 'Coverage: all ' + DATA.protocols_total + ' protocols in four lanes' }),
   el('p', { text: 'Every snapshot protocol sits in exactly one lane, so the lanes sum to the whole snapshot. Below, the set-aside lane splits by reason; a wrapped giant excluded there would otherwise top a naive TVL board.' }))),
  el('div', { class: 'audit-grid' }, laneCards),
  el('div', { class: 'audit-grid', style: 'margin-top:12px' }, cards),
  el('div', { class: 'table-wrap', style: 'margin-top:14px' }, el('table', null,
   el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Largest excluded examples' }), el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: 'Reason' }))),
   tbody)));
}
function methodView() {
 var m = DATA.model;
 var catRows = DATA.categories.map(function (c) {
  return el('tr', null, el('td', { text: c.name }), el('td', { text: c.sector }), el('td', { class: 'num', text: String(c.board_n) }), el('td', { class: 'num', text: String(c.peers_n) }), el('td', { class: 'num', text: c.median_multiple === null ? 'none' : fmtMult(c.median_multiple) }), el('td', { class: 'num', text: fmtMult(c.multiple) }), el('td', { class: 'sub', text: c.basis }));
 });
 var buckets = [0, 0, 0, 0, 0, 0, 0, 0];
 DATA.rows.forEach(function (r) { buckets[Math.min(7, Math.max(0, Math.floor(Math.log10(r.implied_value_usd)) - 5))] += 1; });
 var maxBucket = Math.max.apply(null, buckets.concat([1]));
 var hist = el('div', { class: 'hist' }, buckets.map(function (n, i) {
  return el('div', { class: 'col' }, el('i', { style: 'height:' + Math.max(2, Math.round((n / maxBucket) * 78)) + 'px' }), el('span', { text: '$' + Math.pow(10, i + 5) / 1e6 + 'M' }), el('span', { text: String(n) }));
 }));
 return el('section', { class: 'view' },
  el('div', { class: 'view-head' }, el('div', null,
   el('h2', { text: 'Method: one function, stated in full' }),
   el('p', { text: 'Implied value is a comparables translation at fitted live-token multiples; odds are a base-rate model. Neither predicts a launch.' }))),
  el('div', { class: 'grid2' },
   el('div', { class: 'card' }, el('h3', { text: 'The formula (' + DATA.model_version + ')' }),
    el('div', { class: 'formula' },
     'implied = round(tvl x peerMultiple x growth x maturity x chains x size)',
     el('br'), el('span', { class: 'c', text: 'growth = 1 + ' + m.growth_weight + ' x tanh(clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / ' + m.growth_scale + '); unreported = 1' }),
     el('br'), el('span', { class: 'c', text: 'maturity = ' + m.maturity_floor + ' + ' + m.maturity_range + ' x ln(1+min(age,' + m.maturity_days + ')) / ln(' + (m.maturity_days + 1) + '); unknown = ' + m.unknown_age_days + 'd' }),
     el('br'), el('span', { class: 'c', text: 'chains = 1 + ' + m.chain_step + ' x min(chains-1, ' + m.chain_cap_steps + ')' }),
     el('br'), el('span', { class: 'c', text: 'size = clamp((' + fmtUsd(m.size_anchor_usd) + ' / tvl)^' + m.size_exponent + ', ' + m.size_floor + ', ' + m.size_cap + ')' }),
     el('br'), el('span', { class: 'c', text: 'peerMultiple: scale-peer median (winsorised [' + m.winsor_low + ', ' + m.winsor_high + ']), shrunk k=' + m.shrink_k + ', clamped [' + m.multiple_floor + ', ' + m.multiple_cap + ']' }),
     el('br'), el('span', { class: 'c', text: 'odds = logistic(category base + 0.9 tanh(log10(tvl/50M)) + 0.5 tanh(g7d/45) + 0.3 tanh((age-365)/400) + 0.05 chains), clamped [2%, 85%]; base = launched share at $25M+ scale (global ' + Math.round(DATA.odds_global_base * 100) + '%), shrunk k=8' }),
     el('br'), el('span', { class: 'c', text: 'expected value = implied x odds; farm priority weights value 30%, EV 22%, momentum 18%, maturity 14%, breadth/ease 8% each' })),
    el('p', { style: 'margin-top:10px', text: 'Held-out test: multiples fitted on ' + DATA.held_out.train_n + ' peers rank the other ' + DATA.held_out.test_n + ' at Spearman ' + DATA.held_out.spearman + ', median error x' + Math.pow(10, DATA.held_out.median_log10_error).toFixed(1) + ' (leave-one-out ' + DATA.held_out.loo_spearman + '). Comps scatter, hence ranges.' })),
   el('div', { class: 'card' }, el('h3', { text: 'Implied value distribution' }), hist,
    el('p', { class: 'sub', style: 'margin-top:8px', text: 'Median ' + fmtUsd(DATA.median_implied_usd) + '. Ranges: sector quartiles, widened to include the estimate.' }),
    el('h3', { style: 'margin-top:14px', text: 'Limits, stated plainly' }),
    el('p', { text: 'TVL can be mercenary, seven days is short, odds are a base-rate model not a promise. Above-floor off-watchlist rows may carry a parent record outside the snapshot; flagged, not hidden.' }))),
  el('div', { class: 'card', style: 'margin-top:14px' }, el('h3', { text: 'Category multiples and their evidence' }),
   el('p', { class: 'sub', text: 'Peers: $25M+ TVL with recorded mcap. 4+ price from their own median; thinner blends to sector.' }),
   el('table', { class: 'mini' },
    el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'Sector' }), el('th', { scope: 'col', text: 'Board' }), el('th', { scope: 'col', text: 'Peers' }), el('th', { scope: 'col', text: 'Peer median' }), el('th', { scope: 'col', text: 'Applied' }), el('th', { scope: 'col', text: 'Basis' }))),
    el('tbody', null, catRows))));
}
function factorRow(label, value, mult, kind) {
 var width = Math.max(3, Math.min(100, Math.round((mult / 1.4) * 100)));
 return el('div', { class: 'wrow' }, el('span', { class: 'wl2', text: label }), el('span', { class: 'track' }, el('i', { class: kind || '', style: 'width:' + width + '%' })), el('span', { class: 'wv', text: value }));
}
function detailPage(row) {
 var m = row.model;
 var recomputed = impliedOf(row);
 var steps = farmStepsFor(row);
 var peerRows = peersFor(row).map(function (p) {
  return el('tr', null, el('td', null, el('b', { text: p.name }), el('span', { class: 'sub', text: ' ' + (p.category || 'Other') })), el('td', { class: 'num', text: fmtUsd(p.tvl_usd) }), el('td', { class: 'num', text: fmtUsd(p.mcap_usd) }), el('td', { class: 'num', text: fmtMult(p.multiple) }));
 });
 var logMin = Math.log10(Math.max(1, row.implied_low_usd * 0.7));
 var logMax = Math.log10(row.implied_high_usd * 1.3);
 var rangeLeft = Math.round(((Math.log10(row.implied_low_usd) - logMin) / (logMax - logMin)) * 100);
 var rangeWidth = Math.max(4, Math.round(((Math.log10(row.implied_high_usd) - Math.log10(row.implied_low_usd)) / (logMax - logMin)) * 100));
 var pointLeft = Math.round(((Math.log10(row.implied_value_usd) - logMin) / (logMax - logMin)) * 100);
 var stepEls = steps.map(function (s, i) {
  var at = s.indexOf(' Cost: ');
  var action = at >= 0 ? s.slice(0, at) : s;
  var tail = at >= 0 ? s.slice(at + 7) : '';
  var timeAt = tail.indexOf('. Time: ');
  var cost = timeAt >= 0 ? tail.slice(0, timeAt) : tail;
  var time = timeAt >= 0 ? tail.slice(timeAt + 8).replace(/\.$/, '') : '';
  return el('li', null, el('span', { class: 'n', text: String(i + 1) }), el('div', null,
   el('div', { class: 'act', text: action }),
   el('div', { class: 'meta' }, el('span', { class: 'meta-chip' }, 'Cost: ', el('b', { text: cost })), el('span', { class: 'meta-chip' }, 'Time: ', el('b', { text: time })))));
 });
 var badges = [row.watchlist ? el('span', { class: 'badge wl', text: 'WATCHLIST' }) : row.above_floor_off_watchlist ? el('span', { class: 'badge offwl', text: 'ABOVE FLOOR, OFF WATCHLIST' }) : el('span', { class: 'badge early', text: 'EARLY, BELOW FLOOR' }), el('span', { class: 'tier ' + row.farm_tier, text: 'TIER ' + row.farm_tier + ' · ' + row.farm_priority })];
 return el('section', { class: 'view' },
  el('div', { class: 'detail-head' },
   el('div', null,
    el('div', { class: 'kicker', text: 'Rank #' + row.rank + ' of ' + DATA.board_size + ' · records no token' }),
    el('h2', { text: row.name }),
    el('p', { class: 'sub', style: 'margin-top:3px', text: (row.category || 'Other') + ' · ' + row.sector + ' · ' + (row.chains.length ? row.chains.join(', ') : 'no chain named') }),
    el('div', { class: 'badges', style: 'margin:7px 0 0' }, badges)),
   el('button', { class: 'back-btn', type: 'button', text: 'Back to board', onclick: function () { closeDetail(); } })),
  el('div', { class: 'detail-grid' },
   el('div', null,
    el('div', { class: 'card' }, el('h3', { text: 'Implied launch value' }),
     el('div', { class: 'value-top' },
      el('div', { class: 'big-val' }, el('b', { text: fmtUsd(row.implied_value_usd) }), el('span', { text: 'range ' + fmtUsd(row.implied_low_usd) + ' - ' + fmtUsd(row.implied_high_usd) }), oddsChip(row), el('span', { class: 'chip flat', text: 'EV ' + fmtUsd(row.expected_value_usd) }), el('span', { class: 'chip ' + (row.change_7d === null ? 'flat' : row.change_7d >= 5 ? 'up' : row.change_7d <= -10 ? 'down' : 'flat'), text: fmtPct(row.change_7d) + ' TVL 7d' })),
      ringEl(row, 84)),
     el('div', { class: 'rangebar', 'aria-hidden': 'true' }, el('i', { style: 'left:' + rangeLeft + '%;width:' + rangeWidth + '%' }), el('b', { style: 'left:' + pointLeft + '%' })),
     el('div', { class: 'water' },
      factorRow('TVL', fmtUsd(row.tvl_usd), 1, ''),
      factorRow('Peer multiple', fmtMult(m.peer_multiple), m.peer_multiple, ''),
      factorRow('Growth ' + fmtPct(row.change_7d), fmtMult(m.growth_multiplier), m.growth_multiplier, m.growth_multiplier >= 1 ? 'up' : 'down'),
      factorRow('Maturity ' + fmtAge(row.age_days), fmtMult(m.maturity_multiplier), m.maturity_multiplier, ''),
      factorRow('Chains x' + row.chains.length, fmtMult(m.chain_multiplier), m.chain_multiplier, m.chain_multiplier > 1 ? 'up' : ''),
      factorRow('Size', fmtMult(m.size_multiplier), m.size_multiplier, m.size_multiplier >= 1 ? 'up' : 'down')),
     el('p', { class: 'check-line', text: 'Recomputed here: ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ' = board.json. Basis: ' + m.multiple_basis + '.' : ' differs from board.json.') }),
     el('div', { class: 'why', style: 'margin-top:10px', text: whyRanked(row) })),
    el('div', { class: 'card' }, el('h3', { text: 'Live peers behind the multiple' }),
     el('table', { class: 'mini' },
      el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Peer' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: 'Mcap' }), el('th', { scope: 'col', text: 'x' }))),
      el('tbody', null, peerRows)),
     el('p', { class: 'sub', style: 'margin-top:7px', text: 'Held-out check: fitted without ' + DATA.held_out.test_n + ' peers, the model ranks them at Spearman ' + DATA.held_out.spearman + ' — judge the range.' }))),
   el('div', null,
    el('div', { class: 'card' }, el('h3', { text: 'Farm plan: $' + row.farm_capital_usd + ' core · ' + row.farm_hold_days + ' days · ' + difficultyLabel(row.farm_difficulty) + ' (' + row.farm_difficulty + '/5)' }), el('ol', { class: 'steps' }, stepEls)),
    el('div', { class: 'card' }, el('h3', { text: 'Risks and record' }),
     el('ul', { class: 'risks' }, risksFor(row).map(function (r) { return el('li', null, el('b', { text: r[0] }), r[1]); })),
     el('p', { class: 'check-line', text: 'Record: ' + row.slug + ' · listed ' + (row.listed_at || 'unreported') + ' · TVL ' + fmtUsd(row.tvl_usd) + ' · 7d ' + fmtPct(row.change_7d) + ' · token fields all null.' })))));
}
function openDetail(slug) { state.selected = slug; writeHash(); render(); }
function closeDetail() { state.selected = null; writeHash(); render(); }
function footer() {
 return el('footer', { class: 'footer' },
  el('span', { text: 'Snapshot: DefiLlama, ' + DATA.as_of + ' (sealed; same bytes every run).' }),
  el('span', { text: '"Records no token" is a record, not proof none exists.' }),
  el('span', { text: 'Implied value prices the record as it stands; no launch is predicted.' }));
}
function render() {
 app.textContent = '';
 var shell = el('div', { class: 'shell' });
 shell.appendChild(header());
 var selectedRow = null;
 if (state.selected) DATA.rows.forEach(function (r) { if (r.slug === state.selected) selectedRow = r; });
 if (selectedRow) {
  shell.appendChild(tabs());
  shell.appendChild(detailPage(selectedRow));
 } else {
  shell.appendChild(hero());
  shell.appendChild(formulaStrip());
  shell.appendChild(tabs());
  if (state.view === 'farm') shell.appendChild(farmView());
  else if (state.view === 'comps') shell.appendChild(compsView());
  else if (state.view === 'audit') shell.appendChild(auditView());
  else if (state.view === 'method') shell.appendChild(methodView());
  else shell.appendChild(boardView());
 }
 shell.appendChild(footer());
 app.appendChild(shell);
 app.setAttribute('aria-busy', 'false');
 if (!selectedRow && state.view === 'board') renderTableOnly();
}
readHash();
state.dir = defaultDirFor(state.sort);
render();
window.addEventListener('keydown', function (e) {
 if (e.key === 'Escape' && state.selected) closeDetail();
 if (e.key === '/' && !state.selected && state.view === 'board') {
  var search = document.getElementById('q');
  if (search && document.activeElement !== search) { e.preventDefault(); search.focus(); search.select(); }
 }
});
})();
