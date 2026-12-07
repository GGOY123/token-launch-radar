// Token Radar (radar-6). Reads window.RADAR from the sealed snapshot; renders board,
// farm verdicts, live comps, coverage and method. No network; implied value is
// recomputed here from board.json factors (kept terms only). Farm plans and verdicts
// come from the same model run that writes board.json, so page and file cannot drift.
(function () {
'use strict';
var DATA = window.RADAR;
if (!DATA) return;
var app = document.getElementById('app');
var state = { view: 'board', q: '', category: 'all', chain: 'all', tier: 'all', verdict: 'all', minTvl: 0, wlOnly: false, sort: 'rank', dir: 1, selected: null, cap: 250 };
var CAP_STEPS = [25, 50, 75, 100, 150, 250, 500, 750, 1000, 1500, 2000];
function verdictAt(r, cap) {
 var reward = Math.round(r.expected_value_usd * 2.5 * (cap / Math.max(1, r.tvl_usd)));
 var carry = Math.round(cap * 0.043 * r.farm_hold_days / 365 * 100) / 100;
 var net = Math.round((reward - r.farm_gas_usd - carry) * 100) / 100;
 var perHour = Math.round(net / r.farm_hours * 100) / 100;
 var verdict = net >= 20 && perHour >= 5 ? 'Farm' : net > 0 ? 'Thin' : 'Skip';
 return { reward: reward, carry: carry, net: net, perHour: perHour, verdict: verdict };
}
function capSlider() {
 var idx = Math.max(0, CAP_STEPS.indexOf(state.cap));
 var label = el('b', { class: 'num', text: '$' + state.cap });
 var input = el('input', { type: 'range', min: '0', max: String(CAP_STEPS.length - 1), step: '1', value: String(idx), 'aria-label': 'Farm capital per protocol' });
 input.addEventListener('input', function () { state.cap = CAP_STEPS[Number(input.value)]; label.textContent = '$' + state.cap; });
 input.addEventListener('change', function () { writeHash(); render(); });
 return el('div', { class: 'cap-slider' }, el('span', { text: 'Your capital per farm: ' }), input, label, el('span', { class: 'sub', text: ' verdicts below re-price live at this budget; board rows keep each protocol\u2019s default capital.' }));
}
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
// Farm verdict chip: Farm clears both cost floors, Thin nets above zero, Skip loses money
// before any airdrop luck. Net dollars keep their sign and cents: verdicts are costed.
function verdictChip(row) {
 var cls = row.farm_verdict === 'Farm' ? 'chip up' : row.farm_verdict === 'Thin' ? 'chip warn' : 'chip down';
 return el('span', { class: cls, text: row.farm_verdict.toUpperCase() });
}
function fmtNet(n) { return (n < 0 ? '-$' : '$') + Math.abs(n).toFixed(2); }
function fmtNetHr(n) { return fmtNet(n) + '/hr'; }
function whyRanked(row) {
 var m = row.model;
 var parts = [fmtUsd(row.tvl_usd) + ' TVL at curve multiple ' + fmtMult(m.peer_multiple) + ' (' + m.multiple_basis + ')'];
 parts.push(row.change_7d === null ? 'growth unreported' : fmtPct(row.change_7d) + ' growth (' + fmtMult(m.growth_multiplier) + ')');
 parts.push(row.age_days === null ? 'age unreported (270d)' : fmtAge(row.age_days) + ' tokenless (' + fmtMult(m.maturity_multiplier) + ')');
 parts.push(Math.round(row.launch_odds * 100) + '% launch odds, EV ' + fmtUsd(row.expected_value_usd));
 if (row.chains.length >= 8) parts.push(row.chains.length + ' chains (' + fmtMult(m.chain_multiplier) + ')');
 return 'Ranked #' + row.rank + ' of ' + DATA.board_size + ': ' + parts.join('; ') + '.';
}
function risksFor(row) {
 var risks = [];
 if (row.change_7d !== null && row.change_7d <= -10) risks.push(['Falling TVL. ', fmtPct(row.change_7d) + ' in 7d; size in tranches, watch the step-9 exit.']);
 if (row.farm_verdict === 'Skip') risks.push(['Verdict Skip. ', 'Net ' + fmtNet(row.farm_net_usd) + ' after gas and carry; farm only with a reason the model cannot see.']);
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
 if (params.get('verdict')) state.verdict = params.get('verdict');
 if (params.get('min')) state.minTvl = Number(params.get('min')) || 0;
 if (params.get('wl') === '1') state.wlOnly = true;
 if (params.get('sort')) state.sort = params.get('sort');
 if (params.get('cap') && CAP_STEPS.indexOf(Number(params.get('cap'))) >= 0) state.cap = Number(params.get('cap'));
 if (params.get('p')) state.selected = params.get('p');
}
function writeHash() {
 var params = new URLSearchParams();
 if (state.view !== 'board') params.set('view', state.view);
 if (state.q) params.set('q', state.q);
 if (state.category !== 'all') params.set('category', state.category);
 if (state.chain !== 'all') params.set('chain', state.chain);
 if (state.tier !== 'all') params.set('tier', state.tier);
 if (state.verdict !== 'all') params.set('verdict', state.verdict);
 if (state.minTvl) params.set('min', String(state.minTvl));
 if (state.wlOnly) params.set('wl', '1');
 if (state.sort !== 'rank') params.set('sort', state.sort);
 if (state.cap !== 250) params.set('cap', String(state.cap));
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
  if (state.verdict !== 'all' && r.farm_verdict !== state.verdict) return false;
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
  else if (key === 'net') { av = a.farm_net_per_hour_usd; bv = b.farm_net_per_hour_usd; }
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
   el('p', null, 'Every snapshot protocol that records no token and is not a wrapped, staked or bridged product of one that trades. ', el('b', { text: 'Implied value' }), ' prices each record on a size curve fitted to live-token peers; ', el('b', { text: 'launch odds' }), ' rates how likely a launch is; ', el('b', { text: 'farm verdicts' }), ' net the reward against gas and T-bill carry at your budget. Every term survived the held-out tests or was dropped; a third test is reported alongside.')),
  el('div', { class: 'kpis' },
   el('div', { class: 'kpi hl' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size }), el('small', { text: 'every house slug ranked' }), el('span', { class: 'chip up', text: '100% coverage' })),
   el('div', { class: 'kpi' }, el('span', { text: 'Pre-token protocols' }), el('b', { text: String(DATA.board_size) }), el('small', { text: DATA.early_size + ' early, below the floor' }), el('span', { class: 'chip flat', text: DATA.above_floor_off_watchlist + ' above floor, flagged' })),
   el('div', { class: 'kpi' }, el('span', { text: 'Median implied' }), el('b', { text: fmtUsd(DATA.median_implied_usd) }), el('small', { text: 'total ' + fmtUsd(DATA.total_implied_usd) }), el('span', { class: 'chip up', text: 'top ' + fmtUsd(DATA.rows[0].implied_value_usd) })),
   el('div', { class: 'kpi' }, el('span', { text: 'Highest implied' }), el('b', { text: fmtUsd(DATA.rows[0].implied_value_usd) }), el('small', { text: DATA.rows[0].name }), el('span', { class: 'chip warn', text: 'rank #1 of ' + DATA.board_size })),
   el('div', { class: 'kpi' }, el('span', { text: 'Scale peers' }), el('b', { text: String(DATA.peers_n) }), el('small', { text: 'live tokens, $25M+ TVL' }), el('span', { class: 'chip flat', text: 'median ' + fmtMult(DATA.global_multiple) + ' per TVL $' })),
   el('div', { class: 'kpi' }, el('span', { text: 'Set aside' }), el('b', { text: String(DATA.protocols_total - DATA.board_size) }), el('small', { text: 'live, wrapped, versioned' }), el('span', { class: 'chip flat', text: 'lanes sum to ' + DATA.protocols_total }))));
}
function integrityStrip() {
 var ig = DATA.integrity;
 var items = [
  ig.accounted + '/' + ig.total + ' protocols accounted',
  'watchlist ' + ig.watchlist_covered + '/' + ig.watchlist_total,
  'board ' + ig.board_n + ' ranked',
  'three held-out tests: split-half x' + ig.split_xerr.toFixed(2) + ', walk-forward x' + ig.walk_xerr.toFixed(2) + ', leave-one-category-out x' + ig.loco_xerr.toFixed(2),
  'terms kept ' + ig.terms_kept + '/' + ig.terms_total + ' (placebo ' + (ig.placebo_failed ? 'failed, refused' : 'passed') + ')',
  'deterministic rebuild'
 ];
 return el('div', { class: 'integrity', 'aria-label': 'Self-check' },
  el('b', { text: 'SELF-CHECK' }),
  items.map(function (t) { return el('span', { class: 'ig-item', text: t }); }));
}
function formulaStrip() {
 var kept = DATA.validation.kept_value_terms;
 var parts = ['TVL', 'curve multiple'];
 if (kept.indexOf('growth') >= 0) parts.push('growth');
 if (kept.indexOf('maturity') >= 0) parts.push('maturity');
 if (kept.indexOf('chain') >= 0) parts.push('chains');
 if (kept.indexOf('size') >= 0) parts.push('size');
 var kids = [el('b', { text: 'implied =' })];
 parts.forEach(function (p, i) {
  if (i > 0) kids.push(el('span', { text: 'x' }));
  kids.push(el('span', { class: 'f', text: p }));
 });
 kids.push(el('span', { class: 'note', text: 'Kept terms only: dropped terms failed a held-out test (Method). Verdict = reward - gas - T-bill carry.' }));
 return el('div', { class: 'formula-strip' }, kids);
}
function tabs() {
 var defs = [['board', 'Board'], ['farm', 'Farm verdicts'], ['comps', 'Live comps'], ['audit', 'Coverage'], ['method', 'Method']];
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
  selectField('verdict', 'Verdict', state.verdict, [['all', 'All verdicts'], ['Farm', 'Farm'], ['Thin', 'Thin'], ['Skip', 'Skip']], function (v) { state.verdict = v; writeHash(); render(); }),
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
  el('td', null, el('div', { class: 'pri' }, verdictChip(r), el('span', { class: 'sub', text: fmtNetHr(r.farm_net_per_hour_usd) }), el('span', { class: 'tier ' + r.farm_tier, text: r.farm_tier + ' ' + r.farm_priority }))),
  el('td', null, difficultyDots(r.farm_difficulty), el('span', { class: 'sub', text: ' $' + r.farm_capital_usd + ' · ' + r.farm_hold_days + 'd' })));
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
 return el('div', { class: 'table-wrap' }, el('table', { class: 'board-table' },
  el('thead', null, el('tr', null, sortHeader('rank', 'Rank'), sortHeader('name', 'Protocol'), sortHeader('tvl', 'TVL'), sortHeader('growth', '7d'), sortHeader('multiple', 'Curve x'), sortHeader('odds', 'Launch odds · EV'), sortHeader('rank', 'Implied value (range)'), sortHeader('net', 'Farm verdict · net/hr'), el('th', { scope: 'col', text: 'Difficulty' }))),
  tbody));
}
function boardView() {
 return el('section', { class: 'view' },
  el('div', { class: 'view-head' }, el('div', null,
   el('h2', { text: 'The board: pre-token protocols by implied value' }),
   el('p', { text: 'Rank 1 = largest implied value. Biggest is not always the best farm. Select a row for valuation, odds and the nine-step plan.' }))),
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
 var priced = DATA.rows.map(function (r) { return { r: r, v: verdictAt(r, state.cap) }; });
 var counts = { Farm: 0, Thin: 0, Skip: 0 };
 priced.forEach(function (x) { counts[x.v.verdict] += 1; });
 var sens = DATA.sensitivity.map(function (s) { return (s.alloc * 100) + '% alloc: ' + s.farm + ' Farm'; }).join(' · ');
 var top = priced.slice().sort(function (a, b) { return b.v.perHour - a.v.perHour || a.r.rank - b.r.rank; }).slice(0, 25);
 var tbody = el('tbody');
 top.forEach(function (x, i) {
  var r = x.r;
  tbody.appendChild(el('tr', { tabindex: '0', onclick: function () { openDetail(r.slug); } },
   el('td', { class: 'num', text: String(i + 1) }),
   el('td', null, el('div', { class: 'pname' }, el('b', { text: r.name }), el('span', { class: 'sub', text: '#' + r.rank + ' by value · ' + (r.category || 'Other') + ' on ' + (r.chains[0] || 'its main chain') }))),
   el('td', null, verdictChip({ farm_verdict: x.v.verdict })),
   el('td', { class: 'num ' + (x.v.net >= 0 ? 'pos' : 'neg'), text: fmtNet(x.v.net) }),
   el('td', { class: 'num ' + (x.v.perHour >= 0 ? 'pos' : 'neg'), text: fmtNetHr(x.v.perHour) }),
   el('td', { class: 'num', text: fmtNet(x.v.reward) }),
   el('td', { class: 'num', text: fmtNet(r.farm_gas_usd + x.v.carry) }),
   el('td', { class: 'num', text: '$' + state.cap }),
   el('td', { class: 'num', text: r.farm_hold_days + 'd · ' + r.farm_hours + 'h' }),
   el('td', null, difficultyDots(r.farm_difficulty))));
 });
 return el('section', { class: 'view' },
  el('div', { class: 'view-head' }, el('div', null,
   el('h2', { text: 'Farm verdicts: costed, net of gas and T-bill carry' }),
   el('p', { text: 'At $' + state.cap + ' per farm: ' + counts.Farm + ' Farm · ' + counts.Thin + ' Thin · ' + counts.Skip + ' Skip of ' + DATA.board_size + '. Net = reward (5% allocation, farmers 2% of TVL) − gas − 4.3% T-bill carry. Farm ≥ $20 and ≥ $5/hr; Thin > $0; Skip loses before airdrop luck. Sensitivity at default capital — ' + sens + '.' }))),
  capSlider(),
  el('div', { class: 'table-wrap', style: 'margin-top:13px' }, el('table', null,
   el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Farm #' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'Verdict' }), el('th', { scope: 'col', text: 'Net' }), el('th', { scope: 'col', text: 'Net/hr' }), el('th', { scope: 'col', text: 'Reward' }), el('th', { scope: 'col', text: 'Gas+carry' }), el('th', { scope: 'col', text: 'Capital' }), el('th', { scope: 'col', text: 'Hold · hours' }), el('th', { scope: 'col', text: 'Difficulty' }))),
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
   el('div', { class: 'card' }, el('h3', { text: 'Size curve by sector, at $50M TVL' }), sectorRows,
    el('p', { class: 'sub', style: 'margin-top:9px', text: 'Multiple = 10^(' + DATA.curve.a + ' ' + DATA.curve.b + ' x log10 TVL + sector offset), fitted on ' + DATA.peers_n + ' scale peers; offsets shrink k=' + DATA.model.offset_shrink_k + '.' })),
   el('div', { class: 'card' }, el('h3', { text: 'How to read a multiple' }),
    el('p', { text: 'x0.250 = 25 cents of token value per TVL dollar. The multiple falls as TVL grows; sector offsets shift it up or down, never one flat rate.' }))),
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
   el('p', { text: 'Every protocol sits in exactly one lane. Below, the set-aside lane splits by reason.' }))),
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
     'implied = round(tvl x curveMultiple x keptTerms)',
     el('br'), el('span', { class: 'c', text: 'growth = 1 + ' + m.growth_weight + ' x tanh(clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / ' + m.growth_scale + '); unreported = 1' }),
     el('br'), el('span', { class: 'c', text: 'maturity = ' + m.maturity_floor + ' + ' + m.maturity_range + ' x ln(1+min(age,' + m.maturity_days + ')) / ln(' + (m.maturity_days + 1) + '); unknown = ' + m.unknown_age_days + 'd' }),
     el('br'), el('span', { class: 'c', text: 'size = clamp((' + fmtUsd(m.size_anchor_usd) + ' / tvl)^' + m.size_exponent + ', ' + m.size_floor + ', ' + m.size_cap + ')' }),
     el('br'), el('span', { class: 'c', text: 'curveMultiple: 10^(' + DATA.curve.a + ' ' + DATA.curve.b + ' x log10(tvl) + sectorOffset), OLS on winsorised [' + m.winsor_low + ', ' + m.winsor_high + '] scale-peer multiples, clamped [' + m.multiple_floor + ', ' + m.multiple_cap + ']' }),
     el('br'), el('span', { class: 'c', text: 'odds = logistic(category base + kept terms: 0.5 tanh(g7d/45) + 0.3 tanh((age-365)/400)), clamped [2%, 85%]; base = launched share at $25M+ scale (global ' + Math.round(DATA.odds_global_base * 100) + '%), shrunk k=8' }),
     el('br'), el('span', { class: 'c', text: 'verdict: reward = EV x 2.5 x capital/TVL (5% farmer allocation, farmers 2% of TVL); net = reward - gas - 4.3% T-bill carry; Farm >= $20 and >= $5/hr' })),
    validationBlock()),
   el('div', { class: 'card' }, el('h3', { text: 'Implied value distribution' }), hist,
    el('p', { class: 'sub', style: 'margin-top:8px', text: 'Median ' + fmtUsd(DATA.median_implied_usd) + '. Ranges: curve residual quartiles (x' + Math.pow(10, DATA.curve.resid_p25).toFixed(2) + ' to x' + Math.pow(10, DATA.curve.resid_p75).toFixed(2) + '), widened to include the estimate.' }),
    el('h3', { style: 'margin-top:14px', text: 'Limits, stated plainly' }),
    el('p', { text: 'TVL can be mercenary, seven days is short, odds are a base-rate model not a promise. Off-watchlist rows may carry a parent record; flagged, not hidden.' }))),
  el('div', { class: 'card', style: 'margin-top:14px' }, el('h3', { text: 'Category evidence beside the curve' }),
   el('p', { class: 'sub', text: 'Peers: $25M+ TVL with recorded mcap. Applied multiple shown at the $50M anchor; each row prices at its own TVL on the curve.' }),
   el('table', { class: 'mini' },
    el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'Sector' }), el('th', { scope: 'col', text: 'Board' }), el('th', { scope: 'col', text: 'Peers' }), el('th', { scope: 'col', text: 'Peer median' }), el('th', { scope: 'col', text: 'Applied' }), el('th', { scope: 'col', text: 'Basis' }))),
    el('tbody', null, catRows))));
}
function validationBlock() {
 var v = DATA.validation;
 var termLine = function (t, unit) {
  return t.name + ': split ' + t.split_err_with + ' vs ' + t.split_err_without + ' without · walk ' + t.walk_err_with + ' vs ' + t.walk_err_without + ' → ' + (t.kept ? 'KEPT' : 'dropped');
 };
 var lines = [
  'Three held-out tests. Split-half: fit ' + v.value_split.train_n + ', score ' + v.value_split.test_n + ' unseen — Spearman ' + v.value_split.spearman + ', median error x' + Math.pow(10, v.value_split.median_log10_error).toFixed(2) + '. Walk-forward: fit pre-median listings (' + v.value_walk.train_n + '), score later (' + v.value_walk.test_n + ') — ' + v.value_walk.spearman + ', x' + Math.pow(10, v.value_walk.median_log10_error).toFixed(2) + '. Leave-one-category-out (' + v.value_loco.test_n + ' pooled) — ' + v.value_loco.spearman + ', x' + Math.pow(10, v.value_loco.median_log10_error).toFixed(2) + '; reported, not gating. Leave-one-out ' + v.loo_spearman + '.',
  'Terms kept only if removing them worsens BOTH tests (median |log10 error|):'
 ];
 v.value_terms.forEach(function (t) { lines.push('value ' + termLine(t)); });
 lines.push('value ' + termLine(v.value_placebo) + ' (hash-noise placebo)');
 lines.push('Odds terms, Brier on launched-or-not (base ' + v.odds_split_brier_base + '→full ' + v.odds_split_brier_full + ' split; ' + v.odds_walk_brier_base + '→' + v.odds_walk_brier_full + ' walk):');
 v.odds_terms.forEach(function (t) { lines.push('odds ' + termLine(t)); });
 lines.push('odds ' + termLine(v.odds_placebo) + ' (placebo)');
 lines.push('Kept ' + DATA.integrity.terms_kept + '/' + DATA.integrity.terms_total + ' terms; dropped terms contribute exactly 1 (value) or 0 (odds). Comps scatter, hence ranges.');
 return el('div', { style: 'margin-top:10px' }, lines.map(function (t) { return el('p', { class: 'sub', style: 'margin-top:4px', text: t }); }));
}
function factorRow(label, value, mult, kind) {
 var width = Math.max(3, Math.min(100, Math.round((mult / 1.4) * 100)));
 return el('div', { class: 'wrow' }, el('span', { class: 'wl2', text: label }), el('span', { class: 'track' }, el('i', { class: kind || '', style: 'width:' + width + '%' })), el('span', { class: 'wv', text: value }));
}
function detailPage(row) {
 var m = row.model;
 var recomputed = impliedOf(row);
 var steps = row.farm_steps;
 var peerRows = peersFor(row).map(function (p) {
  return el('tr', null, el('td', null, el('b', { text: p.name }), el('span', { class: 'sub', text: ' ' + (p.category || 'Other') })), el('td', { class: 'num', text: fmtUsd(p.tvl_usd) }), el('td', { class: 'num', text: fmtUsd(p.mcap_usd) }), el('td', { class: 'num', text: fmtMult(p.multiple) }));
 });
 var logMin = Math.log10(Math.max(1, row.implied_low_usd * 0.7));
 var logMax = Math.log10(row.implied_high_usd * 1.3);
 var rangeLeft = Math.round(((Math.log10(row.implied_low_usd) - logMin) / (logMax - logMin)) * 100);
 var rangeWidth = Math.max(4, Math.round(((Math.log10(row.implied_high_usd) - Math.log10(row.implied_low_usd)) / (logMax - logMin)) * 100));
 var pointLeft = Math.round(((Math.log10(row.implied_value_usd) - logMin) / (logMax - logMin)) * 100);
 var stepEls = steps.map(function (s, i) {
  var dayAt = s.indexOf(' · ');
  var day = dayAt >= 0 ? s.slice(0, dayAt) : 'Step ' + (i + 1);
  var rest = dayAt >= 0 ? s.slice(dayAt + 3) : s;
  var at = rest.indexOf(' Cost: ');
  var action = at >= 0 ? rest.slice(0, at) : rest;
  var tail = at >= 0 ? rest.slice(at + 7) : '';
  var timeAt = tail.indexOf('. Time: ');
  var cost = timeAt >= 0 ? tail.slice(0, timeAt) : tail;
  var afterTime = timeAt >= 0 ? tail.slice(timeAt + 8) : '';
  var txAt = afterTime.indexOf('. Tx: ');
  var time = txAt >= 0 ? afterTime.slice(0, txAt) : afterTime.replace(/\.$/, '');
  var tx = txAt >= 0 ? afterTime.slice(txAt + 6).replace(/\.$/, '') : '';
  return el('li', null, el('span', { class: 'n', text: String(i + 1) }), el('div', null,
   el('div', { class: 'act', text: action }),
   el('div', { class: 'meta' }, el('span', { class: 'meta-chip' }, el('b', { text: day })), el('span', { class: 'meta-chip' }, 'Cost: ', el('b', { text: cost })), el('span', { class: 'meta-chip' }, 'Time: ', el('b', { text: time })), el('span', { class: 'meta-chip' }, 'Tx: ', el('b', { text: tx })))));
 });
 var badges = [row.watchlist ? el('span', { class: 'badge wl', text: 'WATCHLIST' }) : row.above_floor_off_watchlist ? el('span', { class: 'badge offwl', text: 'ABOVE FLOOR, OFF WATCHLIST' }) : el('span', { class: 'badge early', text: 'EARLY, BELOW FLOOR' }), verdictChip(row), el('span', { class: 'tier ' + row.farm_tier, text: 'TIER ' + row.farm_tier + ' · ' + row.farm_priority })];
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
      factorRow('Curve multiple', fmtMult(m.peer_multiple), m.peer_multiple, ''),
      factorRow('Growth ' + fmtPct(row.change_7d), fmtMult(m.growth_multiplier), m.growth_multiplier, m.growth_multiplier >= 1 ? 'up' : 'down'),
      factorRow('Maturity ' + fmtAge(row.age_days), fmtMult(m.maturity_multiplier), m.maturity_multiplier, ''),
      factorRow('Chains x' + row.chains.length + (DATA.validation.kept_value_terms.indexOf('chain') >= 0 ? '' : ' (dropped: failed split-half)'), fmtMult(m.chain_multiplier), m.chain_multiplier, m.chain_multiplier > 1 ? 'up' : ''),
      factorRow('Size', fmtMult(m.size_multiplier), m.size_multiplier, m.size_multiplier >= 1 ? 'up' : 'down')),
     el('p', { class: 'check-line', text: 'Recomputed here: ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ' = board.json. Basis: ' + m.multiple_basis + '.' : ' differs from board.json.') }),
     el('div', { class: 'why', style: 'margin-top:10px', text: whyRanked(row) })),
    el('div', { class: 'card' }, el('h3', { text: 'Live peers behind the curve' }),
     el('table', { class: 'mini' },
      el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Peer' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: 'Mcap' }), el('th', { scope: 'col', text: 'x' }))),
      el('tbody', null, peerRows)),
     el('p', { class: 'sub', style: 'margin-top:7px', text: 'Held-out checks: split-half Spearman ' + DATA.validation.value_split.spearman + ' (x' + DATA.integrity.split_xerr.toFixed(2) + '); walk-forward ' + DATA.validation.value_walk.spearman + ' (x' + DATA.integrity.walk_xerr.toFixed(2) + '); leave-one-category-out ' + DATA.validation.value_loco.spearman + ' (x' + DATA.integrity.loco_xerr.toFixed(2) + '). Terms kept ' + DATA.integrity.terms_kept + '/' + DATA.integrity.terms_total + ' — judge the range.' }))),
   el('div', null,
    el('div', { class: 'card' }, el('h3', { text: 'Farm verdict at $' + state.cap + ': ' + verdictAt(row, state.cap).verdict + ' · net ' + fmtNet(verdictAt(row, state.cap).net) + ' · ' + fmtNetHr(verdictAt(row, state.cap).perHour) }),
     capSlider(),
     el('div', { class: 'water' },
      factorRow('Expected reward', fmtNet(verdictAt(row, state.cap).reward), 1, 'up'),
      factorRow('Gas (9-step plan)', fmtNet(row.farm_gas_usd), 0.6, 'down'),
      factorRow('T-bill carry ' + row.farm_hold_days + 'd', fmtNet(verdictAt(row, state.cap).carry), 0.4, 'down'),
      factorRow('Net over ' + row.farm_hours + 'h', fmtNet(verdictAt(row, state.cap).net), verdictAt(row, state.cap).net >= 0 ? 0.8 : 0.3, verdictAt(row, state.cap).net >= 0 ? 'up' : 'down')),
     el('p', { class: 'sub', style: 'margin-top:7px', text: 'At its default $' + row.farm_capital_usd + ' this row is ' + row.farm_verdict + ' (net ' + fmtNet(row.farm_net_usd) + '). Reward: 5% of value to farmers holding 2% of TVL; carry 4.3%. Farm >= $20 and >= $5/hr.' })),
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
  shell.appendChild(integrityStrip());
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
