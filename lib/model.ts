// Token Radar model (radar-7): one sealed snapshot in, one ranked board out.
//
// The board is every protocol that records no token and is not a wrapped, staked or bridged
// product of a token that already trades, a versioned pool of another protocol, or an exchange
// product. That is the house watchlist rule applied at every size: the watchlist itself (the
// same rule above a $50M floor) is covered in full, and the smaller protocols the floor leaves
// out are the early rows a radar exists to find. Protocols set aside are counted and named in
// an excluded audit, never silently dropped.
//
// Implied value is a comparables translation, not a forecast. Live-token protocols at scale
// ($25M+ TVL with a recorded market cap) say what the market pays per TVL dollar, and that
// price falls as TVL grows: the peer multiple is a size curve fitted to those peers, with a
// per-sector offset for sectors that price above or below the curve:
//
//   implied = round( tvl_usd x curveMultiple x growthMult x maturityMult x chainMult x sizeMult )
//   curveMultiple 10^(a + b x log10(tvl_usd) + sectorOffset), OLS on winsorised peer multiples
//   growthMult    1 + 0.35 x tanh(clamp(change_7d, -80, 120) / 45); unreported growth is neutral
//   maturityMult  0.72 + 0.28 x ln(1 + min(age_days, 1460)) / ln(1461); unknown age counts 270d
//   chainMult     1 + 0.015 x min(chains - 1, 12)
//   sizeMult      clamp((50M / tvl_usd) ^ 0.04, 0.85, 1.08): peer multiples fall as TVL grows
//
// Every factor is rounded to four decimals before it is multiplied, so the dashboard page
// recomputes the same implied value from the same factors and the board cannot drift from the
// page. No protocol name is special-cased anywhere: category, chains, TVL, growth and age
// decide the multiple, the rank, the farm plan and every flag.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, stated in the dashboard so a reader can recompute every row. */
export interface ModelConstants {
  peer_min_tvl_usd: number;
  winsor_low: number;
  winsor_high: number;
  shrink_k: number;
  offset_shrink_k: number;
  multiple_floor: number;
  multiple_cap: number;
  growth_weight: number;
  growth_scale: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  chain_step: number;
  chain_cap_steps: number;
  size_exponent: number;
  size_floor: number;
  size_cap: number;
  size_anchor_usd: number;
}

export const MODEL: ModelConstants = {
  peer_min_tvl_usd: 25_000_000,
  winsor_low: 0.01,
  winsor_high: 2,
  shrink_k: 6,
  offset_shrink_k: 4,
  multiple_floor: 0.03,
  multiple_cap: 1.1,
  growth_weight: 0.35,
  growth_scale: 45,
  growth_floor: -80,
  growth_cap: 120,
  maturity_floor: 0.72,
  maturity_range: 0.28,
  maturity_days: 1460,
  unknown_age_days: 270,
  chain_step: 0.015,
  chain_cap_steps: 12,
  size_exponent: 0.04,
  size_floor: 0.85,
  size_cap: 1.08,
  size_anchor_usd: 50_000_000,
};

/** The model's version label, named in the dashboard and in board.json. */
export const MODEL_VERSION = 'radar-7';

/** Farm-verdict constants: the reward model the verdicts are costed against, stated on Method. */
export const VERDICT = {
  farmer_allocation_share: 0.05,
  farmer_tvl_share: 0.02,
  tbill_rate: 0.043,
  farm_net_floor_usd: 20,
  farm_hour_floor_usd: 5,
};

/** Launch-odds constants: stated on the Method view, fitted to nothing hidden. */
export const ODDS = {
  scale_floor_usd: 25_000_000,
  shrink_k: 8,
  scale_weight: 0.9,
  growth_weight: 0.5,
  age_weight: 0.3,
  chain_weight: 0.05,
  floor: 0.02,
  cap: 0.85,
};

/** Why a protocol is not on the board. The audit counts every protocol exactly once. */
export type ExclusionReason = 'live-token' | 'exchange' | 'wrapped-category' | 'wrapped-name' | 'versioned-pool';

/** One row of board.json: the ranked board's row, with the model that produced it. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  sector: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  above_floor_off_watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  launch_odds: number;
  expected_value_usd: number;
  model: {
    peer_multiple: number;
    multiple_basis: string;
    peers_n: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    size_multiplier: number;
    age_days: number | null;
  };
  farm_priority: number;
  farm_tier: string;
  farm_difficulty: number;
  farm_capital_usd: number;
  farm_hold_days: number;
  farm_verdict: string;
  farm_reward_usd: number;
  farm_gas_usd: number;
  farm_carry_usd: number;
  farm_net_usd: number;
  farm_hours: number;
  farm_net_per_hour_usd: number;
  confidence: string;
  farm_steps: string[];
}

/** A live-token scale peer: the market's own multiple, kept apart from the ranked board. */
export interface PeerRow {
  slug: string;
  name: string;
  category: string | null;
  sector: string;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  multiple: number;
  change_7d: number | null;
}

/** One sector's peer evidence, as the Method view states it. */
export interface SectorStat {
  name: string;
  peers_n: number;
  median_multiple: number;
  p25_multiple: number;
  p75_multiple: number;
  offset: number;
  multiple: number;
}

/** The fitted size curve: log10(multiple) = a + b x log10(TVL), with residual quartiles. */
export interface CurveStat {
  a: number;
  b: number;
  resid_p25: number;
  resid_p75: number;
}

/** One category's peer evidence and the multiple the board applies to it. */
export interface CategoryStat {
  name: string;
  sector: string;
  board_n: number;
  peers_n: number;
  median_multiple: number | null;
  multiple: number;
  basis: string;
}

/** An excluded protocol named in the audit, with the reason it is set aside. */
export interface ExcludedRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  reason: ExclusionReason;
}

/** One coverage lane: a named slice of the whole snapshot, counts summing to the total. */
export interface LaneStat {
  name: string;
  n: number;
  tvl_usd: number;
  note: string;
}

/** One held-out test's score: peers the fit never saw, ranked and priced. */
export interface HeldOutTest {
  train_n: number;
  test_n: number;
  spearman: number;
  median_log10_error: number;
}

/** One model term's verdict across both held-out tests: kept only when it passes both. */
export interface TermVerdict {
  name: string;
  split_err_with: number;
  split_err_without: number;
  walk_err_with: number;
  walk_err_without: number;
  split_pass: boolean;
  walk_pass: boolean;
  kept: boolean;
}

/** Verdict counts if the farmer allocation were half or double the base assumption. */
export interface SensitivityRow {
  alloc: number;
  farm: number;
  thin: number;
  skip: number;
}

/** Three held-out tests for value (two gating, one reported), odds tests, terms kept, placebo refused. */
export interface ValidationStat {
  value_split: HeldOutTest;
  value_walk: HeldOutTest;
  value_loco: HeldOutTest;
  loo_spearman: number;
  loo_median_log10_error: number;
  value_terms: TermVerdict[];
  value_placebo: TermVerdict;
  odds_split_brier_base: number;
  odds_split_brier_full: number;
  odds_walk_brier_base: number;
  odds_walk_brier_full: number;
  odds_terms: TermVerdict[];
  odds_placebo: TermVerdict;
  kept_value_terms: string[];
  kept_odds_terms: string[];
}

/** The board cover's self-check, every figure computed from the snapshot and the tests. */
export interface IntegrityStat {
  accounted: number;
  total: number;
  watchlist_covered: number;
  watchlist_total: number;
  board_n: number;
  split_xerr: number;
  walk_xerr: number;
  loco_xerr: number;
  terms_kept: number;
  terms_total: number;
  placebo_failed: boolean;
}

/** Everything the dashboard renders, computed once from the snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  global_multiple: number;
  curve: CurveStat;
  protocols_total: number;
  board_size: number;
  watchlist_size: number;
  early_size: number;
  above_floor_off_watchlist: number;
  live_total: number;
  peers_n: number;
  median_implied_usd: number;
  total_implied_usd: number;
  sectors: SectorStat[];
  categories: CategoryStat[];
  rows: BoardRow[];
  peers: PeerRow[];
  excluded_counts: Record<ExclusionReason, number>;
  excluded_examples: ExcludedRow[];
  lanes: LaneStat[];
  validation: ValidationStat;
  sensitivity: SensitivityRow[];
  integrity: IntegrityStat;
  odds_global_base: number;
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** Round to four decimals: factors are quantised before use so page and board agree exactly. */
export function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all: no market cap, no CoinGecko id, no symbol. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories the watchlist rule treats as wrapped, staked or bridged products. */
const WRAPPED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);

/** Exchange names a wrapped or staked product may begin with. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a name carries a whole wrapped/staked/staking word, in any case. */
function hasWrappedWord(name: string): boolean {
  return /\b(wrapped|staked|staking)\b/i.test(name);
}

/** Whether a name begins with an exchange's name. */
function hasExchangePrefix(name: string): boolean {
  return EXCHANGE_PREFIXES.some((e) => name.startsWith(e));
}

/**
 * Why a protocol is set aside, or null when it belongs on the board. The order is the audit's:
 * a recorded token first, then exchange products, then wrapped categories, wrapped names and
 * versioned pools, so each protocol is counted once and WBTC lands in wrapped-category.
 */
export function exclusionReason(p: SnapshotProtocol): ExclusionReason | null {
  if (!isPreToken(p)) return 'live-token';
  if (p.category === 'CEX' || hasExchangePrefix(p.name)) return 'exchange';
  if (p.category !== null && WRAPPED_CATEGORIES.has(p.category)) return 'wrapped-category';
  if (hasWrappedWord(p.name)) return 'wrapped-name';
  if (VERSIONED.test(p.name)) return 'versioned-pool';
  return null;
}

/** Whether a protocol is one the board ranks: no token recorded, and no exclusion applies. */
export function isBoardProtocol(p: SnapshotProtocol): boolean {
  return exclusionReason(p) === null;
}

/**
 * The sector a category's peers are borrowed from when the category itself has too few scale
 * peers. Sectors group categories whose tokens are paid for the same thing (credit risk,
 * trading fees, allocation fees, real-world yield, staking security, infrastructure use).
 */
const SECTORS: Record<string, string> = {
  Lending: 'Credit', CDP: 'Credit', 'CDP Manager': 'Credit', 'Uncollateralized Lending': 'Credit',
  'Collateral Markets': 'Credit', 'Collateral Management': 'Credit',
  Dexs: 'Trading', Derivatives: 'Trading', 'Basis Trading': 'Trading', 'Prediction Market': 'Trading',
  'Options Vault': 'Trading', Options: 'Trading', 'Interest Rate Derivatives': 'Trading',
  'OTC Marketplace': 'Trading', Synthetics: 'Trading',
  'Risk Curators': 'Allocators & Yield', 'Onchain Capital Allocator': 'Allocators & Yield',
  Yield: 'Allocators & Yield', 'Yield Aggregator': 'Allocators & Yield', 'Liquidity Manager': 'Allocators & Yield',
  Farm: 'Allocators & Yield', 'Leveraged Farming': 'Allocators & Yield', 'Governance Incentives': 'Allocators & Yield',
  Indexes: 'Allocators & Yield',
  RWA: 'Real-world & Stable', 'Stablecoin Wrapper': 'Real-world & Stable', 'Dual-Token Stablecoin': 'Real-world & Stable',
  CeDeFi: 'Real-world & Stable', 'Anchor BTC': 'Real-world & Stable', 'Decentralized BTC': 'Real-world & Stable',
  'Algo-Stables': 'Real-world & Stable', 'Stablecoin Issuer': 'Real-world & Stable',
  Restaking: 'Staking & Security', 'Liquid Restaking': 'Staking & Security', 'Staking Pool': 'Staking & Security',
  Insurance: 'Staking & Security', Privacy: 'Staking & Security', 'Token Locker': 'Staking & Security',
  Chain: 'Infrastructure', Payments: 'Infrastructure', 'Crypto Card Issuer': 'Infrastructure',
  Launchpad: 'Infrastructure', 'NFT Marketplace': 'Infrastructure', 'AI Agents': 'Infrastructure',
  'Decentralized AI': 'Infrastructure', Bridge: 'Infrastructure', 'Canonical Bridge': 'Infrastructure',
  'Cross Chain Bridge': 'Infrastructure', 'Liquid Staking': 'Infrastructure', 'Restaked BTC': 'Infrastructure',
};

/** The sector of a category; an unlisted category borrows from Infrastructure. */
export function sectorOf(category: string | null): string {
  if (category === null) return 'Infrastructure';
  return SECTORS[category] ?? 'Infrastructure';
}

/** The median of a non-empty list, computed on a sorted copy so input order never matters. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The q-quantile (0..1) of a non-empty list by nearest rank, for peer interquartile ranges. */
function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const at = Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)));
  return sorted[at]!;
}

/** A peer multiple with its tails cut: one speculative microcap must not price a whole category. */
function winsorise(multiple: number, model: ModelConstants): number {
  return Math.min(model.winsor_high, Math.max(model.winsor_low, multiple));
}

/** A live-token protocol at scale: the only protocols whose multiple is evidence, not noise. */
function isScalePeer(p: SnapshotProtocol, model: ModelConstants): boolean {
  return p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd >= model.peer_min_tvl_usd && p.category !== 'CEX';
}

/** The peer evidence behind every multiple: the fitted size curve and its sector offsets. */
export interface PeerEvidence {
  global_multiple: number;
  curve: CurveStat;
  sectorOffsets: Map<string, number>;
  categoryPeers: Map<string, number>;
  peers: PeerRow[];
  sectors: SectorStat[];
  categories: CategoryStat[];
}

/** Ordinary least squares of ys on xs; a degenerate slice prices flat at the median instead. */
function ols(xs: number[], ys: number[]): { a: number; b: number } {
  const n = xs.length;
  if (n < 3) return { a: n === 0 ? 0 : ys[0]!, b: 0 };
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  if (den === 0) return { a: my, b: 0 };
  const b = num / den;
  return { a: my - b * mx, b };
}

/** A fitted size curve over one peer slice: slope, sector offsets, residual quartiles. */
export interface CurveFit {
  a: number;
  b: number;
  offsets: Map<string, number>;
  resid_p25: number;
  resid_p75: number;
  global: number;
}

/**
 * Fit the size curve to a peer slice: log10 of the winsorised multiple on log10 of TVL, then
 * each sector's median residual shrunk by offset_shrink_k so a two-peer sector cannot bend
 * the price of every protocol in it.
 */
export function fitCurve(peers: { tvl_usd: number; multiple: number; sector: string }[], model: ModelConstants = MODEL): CurveFit {
  const wins = peers.map((p) => winsorise(p.multiple, model));
  const global = peers.length > 0 ? median(wins) : 0.1;
  const xs = peers.map((p) => Math.log10(Math.max(1, p.tvl_usd)));
  const ys = wins.map((m) => Math.log10(m));
  const { a, b } = ols(xs, ys);
  const residuals = peers.map((p, i) => ys[i]! - (a + b * xs[i]!));
  const bySector = new Map<string, number[]>();
  peers.forEach((p, i) => {
    if (!bySector.has(p.sector)) bySector.set(p.sector, []);
    bySector.get(p.sector)!.push(residuals[i]!);
  });
  const offsets = new Map<string, number>();
  for (const [sector, values] of bySector) {
    offsets.set(sector, round4((values.length * median(values)) / (values.length + model.offset_shrink_k)));
  }
  return {
    a: round4(a),
    b: round4(b),
    offsets,
    resid_p25: residuals.length > 0 ? round4(quantile(residuals, 0.25)) : 0,
    resid_p75: residuals.length > 0 ? round4(quantile(residuals, 0.75)) : 0,
    global: round4(global),
  };
}

/** The curve multiple of one protocol: its own TVL on the curve, shifted by its sector offset. */
export function curveMultiple(fit: CurveFit, tvl: number, sector: string, model: ModelConstants = MODEL): number {
  const raw = Math.pow(10, fit.a + fit.b * Math.log10(Math.max(1, tvl)) + (fit.offsets.get(sector) ?? 0));
  return round4(Math.min(model.multiple_cap, Math.max(model.multiple_floor, raw)));
}

/**
 * Build the peer evidence: the size curve over every scale peer, sector offsets, and each
 * category's own peer count and median kept as evidence beside the curve price.
 */
export function peerEvidence(snapshot: Snapshot, model: ModelConstants = MODEL): PeerEvidence {
  const peerProtocols = snapshot.protocols.filter((p) => isScalePeer(p, model));
  const winsorised = peerProtocols.map((p) => winsorise(p.mcap_usd! / p.tvl_usd, model));
  const globalMultiple = median(winsorised);
  const fit = fitCurve(peerProtocols.map((p, i) => ({ tvl_usd: p.tvl_usd, multiple: winsorised[i]!, sector: sectorOf(p.category) })), model);

  const bySector = new Map<string, number[]>();
  const byCategory = new Map<string, number[]>();
  peerProtocols.forEach((p, i) => {
    const m = winsorised[i]!;
    const sector = sectorOf(p.category);
    if (!bySector.has(sector)) bySector.set(sector, []);
    bySector.get(sector)!.push(m);
    const cat = p.category ?? 'Other';
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat)!.push(m);
  });

  const sectors: SectorStat[] = [...bySector.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([name, values]) => ({
      name,
      peers_n: values.length,
      median_multiple: round4(median(values)),
      p25_multiple: round4(quantile(values, 0.25)),
      p75_multiple: round4(quantile(values, 0.75)),
      offset: fit.offsets.get(name) ?? 0,
      multiple: curveMultiple(fit, model.size_anchor_usd, name, model),
    }));

  const boardCounts = new Map<string, number>();
  for (const p of snapshot.protocols) {
    if (isBoardProtocol(p)) boardCounts.set(p.category ?? 'Other', (boardCounts.get(p.category ?? 'Other') ?? 0) + 1);
  }

  const categoryPeers = new Map<string, number>();
  const categories: CategoryStat[] = [...boardCounts.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([name, board_n]) => {
      const sector = sectorOf(name === 'Other' ? null : name);
      const values = byCategory.get(name) ?? [];
      categoryPeers.set(name, values.length);
      return {
        name,
        sector,
        board_n,
        peers_n: values.length,
        median_multiple: values.length > 0 ? round4(median(values)) : null,
        multiple: curveMultiple(fit, model.size_anchor_usd, sector, model),
        basis: `size curve + ${sector} offset (sector peers n=${(bySector.get(sector) ?? []).length})`,
      };
    });

  const peers: PeerRow[] = peerProtocols
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      sector: sectorOf(p.category),
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      multiple: round4(p.mcap_usd! / p.tvl_usd),
      change_7d: p.change_7d,
    }))
    .sort((a, b) => b.mcap_usd - a.mcap_usd || (a.slug < b.slug ? -1 : 1));

  return {
    global_multiple: round4(globalMultiple),
    curve: { a: fit.a, b: fit.b, resid_p25: fit.resid_p25, resid_p75: fit.resid_p75 },
    sectorOffsets: fit.offsets,
    categoryPeers,
    peers,
    sectors,
    categories,
  };
}

/** The value terms the held-out discipline can keep or drop, by name. */
export const VALUE_TERMS = ['growth', 'maturity', 'chain', 'size'] as const;

/** The odds terms the held-out discipline can keep or drop, by name. */
export const ODDS_TERMS = ['scale', 'growth', 'age', 'chains'] as const;

/** Deterministic hash noise in [-1, 1): a placebo signal with no information about value. */
export function hashNoise(slug: string): number {
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return ((h % 1000) / 1000) * 2 - 1;
}

/** A placebo multiplier from hash noise alone, swung as wide as the strongest real term. */
export function placeboMult(p: SnapshotProtocol): number {
  return round4(1 + 0.35 * hashNoise(p.slug));
}

/**
 * The four record multipliers of one protocol, each quantised so the page recomputes exactly.
 * A term the held-out tests dropped contributes exactly 1: the shipped model is the kept model.
 */
export function recordMultipliers(p: SnapshotProtocol, asOf: string, model: ModelConstants, kept?: ReadonlySet<string>): {
  growth: number; maturity: number; chain: number; size: number; age: number | null;
} {
  const age = ageDays(asOf, p.listed_at);
  const on = (term: string): boolean => kept === undefined || kept.has(term);
  const growth = !on('growth') || p.change_7d === null
    ? 1
    : round4(1 + model.growth_weight * Math.tanh(Math.min(model.growth_cap, Math.max(model.growth_floor, p.change_7d)) / model.growth_scale));
  const ageForModel = age ?? model.unknown_age_days;
  const maturity = on('maturity')
    ? round4(model.maturity_floor + model.maturity_range * (Math.log1p(Math.min(Math.max(ageForModel, 0), model.maturity_days)) / Math.log1p(model.maturity_days)))
    : 1;
  const chain = on('chain') ? round4(1 + model.chain_step * Math.min(Math.max(p.chains.length - 1, 0), model.chain_cap_steps)) : 1;
  const size = on('size')
    ? round4(Math.min(model.size_cap, Math.max(model.size_floor, Math.pow(model.size_anchor_usd / p.tvl_usd, model.size_exponent))))
    : 1;
  return { growth, maturity, chain, size, age };
}

/** The implied value of one protocol under a peer multiple: TVL translated at peer prices. */
export function impliedValue(tvl: number, multiple: number, growth: number, maturity: number, chain: number, size: number): number {
  return Math.max(1, Math.round(tvl * multiple * growth * maturity * chain * size));
}

/** How much capital one farm position needs, from the protocol's own TVL. */
export function capitalFor(tvl: number): number {
  if (tvl >= 1_000_000_000) return 250;
  if (tvl >= 250_000_000) return 150;
  if (tvl >= 50_000_000) return 100;
  if (tvl >= 15_000_000) return 75;
  return 50;
}

/** How long to hold: younger and falling protocols need a longer qualifying window. */
export function holdDaysFor(age: number | null, change7d: number | null): number {
  let hold = 30;
  if (age === null) hold = 45;
  else if (age < 120) hold = 60;
  else if (age < 365) hold = 45;
  if (change7d !== null && change7d < -15) hold = Math.max(hold, 60);
  return hold;
}

/** The farm playbook a category follows; playbooks group categories farmed the same way. */
export function playbookOf(category: string | null): string {
  const c = (category ?? '').toLowerCase();
  if (c.includes('curator') || c.includes('allocator') || c.includes('liquidity manager') || c.includes('governance') || c.includes('indexes') || c === 'farm') return 'curator';
  if (c.includes('lend') || c.includes('collateral')) return 'lending';
  if (c.includes('cdp') || c.includes('stablecoin') || c.includes('anchor btc') || c.includes('decentralized btc')) return 'stable';
  if (c.includes('dex') || c.includes('otc')) return 'dex';
  if (c.includes('derivative')) return 'perps';
  if (c.includes('basis') || c.includes('cedefi')) return 'basis';
  if (c.includes('yield') || c.includes('leveraged')) return 'yield';
  if (c === 'rwa') return 'rwa';
  if (c.includes('restak') || c.includes('staking pool')) return 'restake';
  if (c.includes('prediction')) return 'prediction';
  return 'infra';
}

/** Base farm difficulty by playbook: vault deposits are simple, hedged perps are not. */
const PLAYBOOK_DIFFICULTY: Record<string, number> = {
  curator: 1, yield: 2, lending: 2, stable: 2, dex: 3, rwa: 3, restake: 2, basis: 4, perps: 4, prediction: 3, infra: 2,
};

/** Farm difficulty 1 (easiest) to 5: playbook, mainnet gas and a young record all add friction. */
export function difficultyFor(p: SnapshotProtocol, age: number | null): number {
  let d = PLAYBOOK_DIFFICULTY[playbookOf(p.category)] ?? 2;
  if (p.chains[0] === 'Ethereum') d += 1;
  if (age !== null && age < 120) d += 1;
  return Math.min(5, Math.max(1, d));
}

/** How much the peer evidence supports a row's multiple, stated rather than hidden. */
export function confidenceFor(peersN: number, age: number | null, change7d: number | null, tvl: number): string {
  if (peersN >= 4 && age !== null && change7d !== null) return 'High';
  if (peersN === 0 && (age === null || change7d === null)) return 'Low';
  if (tvl < 15_000_000 && peersN < 4) return 'Low';
  return 'Medium';
}

/** A farm step before formatting: its day, the action, its cost, its time and its transactions. */
export interface FarmStep {
  day: number;
  text: string;
  cost: string;
  time: string;
  tx: string;
}

/** A step as one string: day, action, cost, time, tx count, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `Day ${step.day} · ${step.text} Cost: ${step.cost}. Time: ${step.time}. Tx: ${step.tx}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The dollar gas of a chain, for costing a farm verdict: mainnet actions cost real money. */
function gasUsdFor(chain: string): { setup: number; tx: number; weekly: number; unwind: number } {
  if (chain === 'Ethereum') return { setup: 25, tx: 16, weekly: 20, unwind: 27 };
  if (chain === 'Bitcoin') return { setup: 10, tx: 5, weekly: 6, unwind: 10 };
  if (chain === 'Solana') return { setup: 1, tx: 0.05, weekly: 0.25, unwind: 0.25 };
  return { setup: 5, tx: 1.1, weekly: 3, unwind: 3 };
}

/**
 * A farm verdict, costed: the expected reward if a launch allocates the stated share of its
 * value to farmers who hold the stated share of TVL, minus the plan's gas and the T-bill
 * carry on the deposit over the hold. Farm clears both floors; Thin nets above zero; Skip
 * loses money before any airdrop luck. Assumptions are stated on the Method view.
 */
export function farmVerdict(p: SnapshotProtocol, expectedValue: number, capital: number, hold: number): {
  verdict: string; reward: number; gas: number; carry: number; net: number; hours: number; netPerHour: number;
} {
  const chain = p.chains.length > 0 ? p.chains[0]! : 'its main chain';
  const g = gasUsdFor(chain);
  const weeks = Math.ceil(hold / 7);
  const gas = Math.round((g.setup + g.tx * 3 + g.weekly * weeks + g.unwind) * 100) / 100;
  const carry = Math.round(capital * VERDICT.tbill_rate * (hold / 365) * 100) / 100;
  const reward = Math.round(expectedValue * (VERDICT.farmer_allocation_share / VERDICT.farmer_tvl_share) * (capital / Math.max(1, p.tvl_usd)));
  const net = Math.round((reward - gas - carry) * 100) / 100;
  const hours = Math.round(((80 + 20 * weeks) / 60) * 10) / 10;
  const netPerHour = Math.round((net / hours) * 100) / 100;
  const verdict = net >= VERDICT.farm_net_floor_usd && netPerHour >= VERDICT.farm_hour_floor_usd ? 'Farm' : net > 0 ? 'Thin' : 'Skip';
  return { verdict, reward, gas, carry, net, hours, netPerHour };
}

/** Compact dollars for farm text: $2.20B, $410M, $38M. */
function fmtShort(usd: number): string {
  if (usd >= 1e9) return `$${(usd / 1e9).toFixed(2)}B`;
  if (usd >= 1e6) return `$${Math.round(usd / 1e6)}M`;
  return `$${Math.round(usd / 1e3)}K`;
}

/** The gas budget of a chain: mainnet actions cost real money, L2 and Solana actions do not. */
function gasFor(chain: string): { setup: string; tx: string; weekly: string; unwind: string } {
  if (chain === 'Ethereum') return { setup: '$25 of ETH held for gas', tx: 'about $8-$25 of gas', weekly: 'about $10-$30 of gas a week', unwind: 'about $15-$40 of gas to unwind' };
  if (chain === 'Bitcoin') return { setup: '$10 of BTC held for fees', tx: 'about $2-$8 of fees', weekly: 'about $3-$10 of fees a week', unwind: 'about $5-$15 of fees to unwind' };
  if (chain === 'Solana') return { setup: '$1 of SOL held for fees', tx: 'under $0.05 of fees', weekly: 'under $0.25 of fees a week', unwind: 'under $0.25 of fees to unwind' };
  return { setup: `$5 of the ${chain} gas token held for fees`, tx: 'about $0.20-$2.00 of gas', weekly: 'about $1-$5 of gas a week', unwind: 'about $1-$5 of gas to unwind' };
}

/** The core position and second qualifying action of a playbook, in words a farmer can follow. */
function playbookActions(playbook: string, p: SnapshotProtocol, chain: string, capital: number, second: number): { core: string; secondAction: string; weekly: string } {
  const name = p.name;
  switch (playbook) {
    case 'curator':
      return {
        core: `Deposit $${capital} into ${name}'s largest ${chain} vault, choosing the vault with the most TVL and no lock longer than 7 days, and keep the vault shares.`,
        secondAction: `Deposit a second $${second} tranche into a different ${name} vault or strategy on ${chain} so the wallet shows two live positions.`,
        weekly: `Once a week, top up or rebalance one vault position by $${second} and read ${name}'s latest allocation note before moving funds.`,
      };
    case 'lending':
      return {
        core: `Supply $${capital} of USDC to ${name}'s largest lending market on ${chain} and keep the supply position open.`,
        secondAction: `Borrow about $${second} against the supply, then repay half of it after seven days so the wallet records both sides of the market.`,
        weekly: `Once a week, supply or repay a small amount and keep the health factor above 2.0; never let the borrow approach liquidation.`,
      };
    case 'stable':
      return {
        core: `Mint or deposit $${capital} of ${name}'s stable asset on ${chain} through its own mint or savings page and hold the position.`,
        secondAction: `Stake the minted asset in ${name}'s savings module if one is offered, or provide $${second} of it as liquidity in its deepest pool.`,
        weekly: `Once a week, mint, redeem or stake a small amount and check the peg; pause new deposits if the asset trades more than 1% off par.`,
      };
    case 'dex':
      return {
        core: `Provide $${capital} of liquidity to ${name}'s deepest stablecoin pool on ${chain} and keep the LP position open.`,
        secondAction: `Swap about $${second} through ${name} on a second pair, then add the received asset to a second pool so two pools show activity.`,
        weekly: `Once a week, add or remove a small amount of liquidity and claim fees back into the position instead of withdrawing them.`,
      };
    case 'perps':
      return {
        core: `Deposit $${capital} of margin on ${name} and open one small delta-neutral hedge, a short perpetual under 20% of margin, keeping liquidation at least 30% away.`,
        secondAction: `Place one limit order and one market order on two different ${name} markets, each under $${second}, and let both fill or cancel cleanly.`,
        weekly: `Once a week, adjust the hedge once and check funding; close the hedge the same day if funding turns sharply against the position.`,
      };
    case 'basis':
      return {
        core: `Deposit $${capital} into ${name}'s basis or yield vault on ${chain} and hold the yield receipt it issues.`,
        secondAction: `Use the receipt in a second ${name} product if one accepts it, or deposit a further $${second} tranche seven days later.`,
        weekly: `Once a week, compound or top up by $${second} and note the funding or basis rate the vault reports for that week.`,
      };
    case 'yield':
      return {
        core: `Deposit $${capital} into ${name}'s largest vault on ${chain}, choosing the vault with the most TVL rather than the highest advertised yield.`,
        secondAction: `Stake the vault receipt in ${name}'s staking or boost module if one is offered, otherwise open a second $${second} vault position.`,
        weekly: `Once a week, harvest rewards and re-deposit them into the same vault so the balance compounds in one place.`,
      };
    case 'rwa':
      return {
        core: `Mint or buy $${capital} of ${name}'s yield asset on ${chain}, completing any eligibility check the issuer requires, and hold it through a full distribution cycle.`,
        secondAction: `Record the first distribution or rebasing payout in the farm log, then add a $${second} tranche only after that payout lands as expected.`,
        weekly: `Check distributions weekly but add tranches monthly, since RWA mints can carry fees or minimums that weekly dust would waste.`,
      };
    case 'restake':
      return {
        core: `Stake $${capital} of the staking asset through ${name} on ${chain} and keep the receipt token in the same wallet.`,
        secondAction: `Delegate or allocate the stake to one operator or service set ${name} lists, choosing an operator with no recent slashing record.`,
        weekly: `Once a week, claim or compound rewards and confirm the chosen operator is still active and not jailed or paused.`,
      };
    case 'prediction':
      return {
        core: `Fund $${capital} on ${name} and open positions in two different markets, keeping each position under $${second} so one outcome cannot wipe the farm.`,
        secondAction: `Place limit orders on one market instead of only taking prices, so the wallet shows both maker and taker activity.`,
        weekly: `Trade once a week in small size, settle resolved markets promptly, and never chase a losing position with a larger one.`,
      };
    default:
      return {
        core: `Deposit $${capital} of USDC into ${name} on ${chain} through its main product and keep the position open.`,
        secondAction: `Make a second, different action in ${name} (a swap, a payment, a cover purchase or a second deposit of $${second}) so the wallet is not a single deposit.`,
        weekly: `Once a week, repeat one qualifying action in ${name} and confirm the position still shows in its own interface.`,
      };
  }
}

/**
 * A protocol's farm plan: nine dated steps, each an action with a cost, a time and a
 * transaction count. The plan is derived from the protocol's own record (playbook, primary
 * chain, TVL, age, momentum and watchlist standing), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, watchlist: boolean): FarmStep[] {
  const chain = p.chains.length > 0 ? p.chains[0]! : 'its main chain';
  const gas = gasFor(chain);
  const capital = capitalFor(p.tvl_usd);
  const second = Math.max(10, Math.round((capital * 0.4) / 5) * 5);
  const hold = holdDaysFor(age, p.change_7d);
  const weeks = Math.ceil(hold / 7);
  const actions = playbookActions(playbookOf(p.category), p, chain, capital, second);
  const young = age !== null && age < 120;
  const falling = p.change_7d !== null && p.change_7d < -15;
  const offWatchlistAboveFloor = !watchlist && p.tvl_usd >= 50_000_000;
  const exitTvl = fmtShort(p.tvl_usd * 0.8);
  const setup = young
    ? `Use a fresh wallet holding only farm funds, fund it on ${chain}, and send a $10 test transaction first; wait 24 hours before sizing up, because ${p.name} has run for under 120 days.`
    : `Use a fresh wallet holding only farm funds, fund it on ${chain}, and keep its seed phrase offline; never farm from a wallet that holds long-term savings.`;
  const core = falling
    ? `${actions.core} Size in two tranches seven days apart, because ${p.name}'s TVL fell ${Math.abs(p.change_7d!).toFixed(1)}% in the last seven days.`
    : actions.core;
  const claim = offWatchlistAboveFloor
    ? `Check ${p.name}'s own points or rewards page weekly and claim only from links it publishes; this protocol sits above the watchlist floor but off the house watchlist, so verify on its own site that no parent token already covers it before adding capital.`
    : `Check ${p.name}'s own points or rewards page weekly and claim only from links it publishes; a claim that asks for payment, a seed phrase or a signature to move funds is a scam.`;
  return [
    { day: 0, text: setup, cost: gas.setup, time: '10 minutes', tx: '1 funding transfer' },
    { day: 0, text: core, cost: `$${capital} of capital and ${gas.tx}`, time: '15 minutes to set up', tx: '1-2 transactions' },
    { day: 1, text: actions.secondAction, cost: `about $${second} of capital and ${gas.tx}`, time: '10 minutes', tx: '1 transaction' },
    { day: 7, text: actions.weekly, cost: gas.weekly, time: '10 minutes a week', tx: '1 transaction a week' },
    { day: 14, text: `Mid-hold check: confirm the position still shows in ${p.name}'s own interface and its TVL has not broken ${exitTvl}; top up by $${second} only if both hold.`, cost: `about $${second} of capital and ${gas.tx}`, time: '10 minutes', tx: '1 transaction' },
    { day: hold, text: `Complete a ${hold}-day hold without a full withdrawal, so activity is counted across more than one snapshot window.`, cost: `the $${capital} stays in the position`, time: `${hold} days`, tx: 'none while holding' },
    { day: 7, text: claim, cost: 'no fee to check, and never pay to claim', time: '10 minutes a week', tx: 'none to check' },
    { day: hold, text: `Verdict review: compare what the position earned or points it holds against the gas spent and the T-bill carry on $${capital}; extend one more ${weeks}-week cycle only if the farm still nets above carry.`, cost: 'no fee to review', time: '10 minutes', tx: 'none' },
    { day: hold, text: `Unwind if ${p.name}'s TVL falls below ${exitTvl} (20% under the snapshot), its product pauses, or rewards end; log every wallet, date and transaction so the position can be repeated or closed cleanly.`, cost: gas.unwind, time: '15 minutes to unwind', tx: '1-2 transactions' },
  ];
}

/** Category launch base rates from the scale set: launched share, shrunk to the global share. */
export function oddsBaseRates(snapshot: Snapshot): { global: number; byCategory: Map<string, number> } {
  const scale = snapshot.protocols.filter((p) => p.tvl_usd >= ODDS.scale_floor_usd && p.category !== 'CEX');
  const live = scale.filter((p) => !isPreToken(p));
  const global = scale.length === 0 ? 0.3 : live.length / scale.length;
  const byCategory = new Map<string, number>();
  const cats = new Map<string, { live: number; total: number }>();
  for (const p of scale) {
    const key = p.category ?? 'Other';
    const c = cats.get(key) ?? { live: 0, total: 0 };
    c.total += 1;
    if (!isPreToken(p)) c.live += 1;
    cats.set(key, c);
  }
  for (const [key, c] of cats) byCategory.set(key, (c.live + ODDS.shrink_k * global) / (c.total + ODDS.shrink_k));
  return { global, byCategory };
}

/** Launch odds for one pre-token protocol: category base rate adjusted by the kept terms only. */
export function launchOdds(p: SnapshotProtocol, age: number | null, base: number, kept?: ReadonlySet<string>): number {
  const on = (term: string): boolean => kept === undefined || kept.has(term);
  const b = Math.min(0.95, Math.max(0.01, base));
  let logit = Math.log(b / (1 - b));
  if (on('scale')) logit += ODDS.scale_weight * Math.tanh(Math.log10(Math.max(1, p.tvl_usd) / 50_000_000));
  if (on('growth')) logit += p.change_7d === null ? 0 : ODDS.growth_weight * Math.tanh(Math.min(120, Math.max(-80, p.change_7d)) / 45);
  if (on('age')) logit += ODDS.age_weight * Math.tanh((Math.min(age ?? 270, 1460) - 365) / 400);
  if (on('chains')) logit += ODDS.chain_weight * Math.min(Math.max(p.chains.length - 1, 0), 8);
  const odds = 1 / (1 + Math.exp(-logit));
  return Math.round(Math.min(ODDS.cap, Math.max(ODDS.floor, odds)) * 1000) / 1000;
}

/** Spearman rank correlation of two equal-length series. */
export function spearman(xs: number[], ys: number[]): number {
  const ranks = (v: number[]): number[] => {
    const order = v.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
    const r = new Array<number>(v.length);
    order.forEach(([, i], pos) => { r[i] = pos; });
    return r;
  };
  const rx = ranks(xs);
  const ry = ranks(ys);
  const n = xs.length;
  if (n < 3) return 0;
  const mx = rx.reduce((a, b) => a + b, 0) / n;
  const my = ry.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    num += (rx[i]! - mx) * (ry[i]! - my);
    dx += (rx[i]! - mx) ** 2;
    dy += (ry[i]! - my) ** 2;
  }
  return dx === 0 || dy === 0 ? 0 : Math.round((num / Math.sqrt(dx * dy)) * 1000) / 1000;
}

/** The size curve fitted on a train slice of peers, exactly as the shipped model fits it. */
function fitTrainCurve(train: PeerRow[], model: ModelConstants): CurveFit {
  return fitCurve(train.map((p) => ({ tvl_usd: p.tvl_usd, multiple: p.multiple, sector: p.sector })), model);
}

/** Median absolute log10 error of predictions against actuals: the tests' one error ruler. */
function medianLogError(pred: number[], actual: number[]): number {
  const errors = pred.map((v, i) => Math.abs(Math.log10(Math.max(1, v)) - Math.log10(Math.max(1, actual[i]!))));
  return Math.round(median(errors) * 1000) / 1000;
}

/**
 * Two held-out tests, one discipline. Split-half fits on half the scale peers and scores the
 * half it never saw; walk-forward fits on peers listed before the median listing date and
 * scores the later-listed peers, the direction time actually runs. A term is kept only when
 * removing it makes BOTH tests worse (within a small tolerance for noise); the slug-length
 * placebo is run through the same gate and must fail it. Odds terms face the same two tests
 * scored by Brier error on whether a scale protocol launched.
 */
export function validationReport(snapshot: Snapshot, evidence: PeerEvidence, model: ModelConstants = MODEL): ValidationStat {
  const peers = evidence.peers;
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const parity = (slug: string): number => [...slug].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 2;
  const dated = peers.filter((p) => bySlug.get(p.slug)!.listed_at !== null)
    .sort((a, b) => (bySlug.get(a.slug)!.listed_at! < bySlug.get(b.slug)!.listed_at! ? -1 : 1) || (a.slug < b.slug ? -1 : 1));
  const cutoff = dated.length > 0 ? bySlug.get(dated[Math.floor(dated.length / 2)]!.slug)!.listed_at! : '';
  const splits: { name: 'split' | 'walk'; train: PeerRow[]; test: PeerRow[] }[] = [
    { name: 'split', train: peers.filter((p) => parity(p.slug) === 0), test: peers.filter((p) => parity(p.slug) === 1) },
    {
      name: 'walk',
      train: dated.filter((p) => bySlug.get(p.slug)!.listed_at! <= cutoff),
      test: dated.filter((p) => bySlug.get(p.slug)!.listed_at! > cutoff),
    },
  ];
  const predictWith = (peer: PeerRow, multiple: number, kept: ReadonlySet<string>, placebo: boolean): number => {
    const p = bySlug.get(peer.slug)!;
    const f = recordMultipliers(p, snapshot.as_of, model, kept);
    const base = impliedValue(p.tvl_usd, multiple, f.growth, f.maturity, f.chain, f.size);
    return placebo ? Math.max(1, Math.round(base * placeboMult(p))) : base;
  };
  const allTerms = new Set<string>(VALUE_TERMS);
  const testScores: Record<'split' | 'walk', HeldOutTest> = {} as Record<'split' | 'walk', HeldOutTest>;
  const termErrors = new Map<string, { splitWith: number; splitWithout: number; walkWith: number; walkWithout: number }>();
  for (const split of splits) {
    const fit = fitTrainCurve(split.train, model);
    const multOf = (p: PeerRow): number => curveMultiple(fit, p.tvl_usd, p.sector, model);
    const actual = split.test.map((p) => p.mcap_usd);
    const full = split.test.map((p) => predictWith(p, multOf(p), allTerms, false));
    testScores[split.name] = {
      train_n: split.train.length,
      test_n: split.test.length,
      spearman: spearman(full.map((v) => Math.log10(Math.max(1, v))), actual.map((v) => Math.log10(Math.max(1, v)))),
      median_log10_error: medianLogError(full, actual),
    };
    const record = (name: string, without: number[]): void => {
      const cur = termErrors.get(name) ?? { splitWith: 0, splitWithout: 0, walkWith: 0, walkWithout: 0 };
      if (split.name === 'split') { cur.splitWith = testScores.split.median_log10_error; cur.splitWithout = medianLogError(without, actual); }
      else { cur.walkWith = testScores.walk.median_log10_error; cur.walkWithout = medianLogError(without, actual); }
      termErrors.set(name, cur);
    };
    for (const term of VALUE_TERMS) {
      const kept = new Set([...allTerms].filter((t) => t !== term));
      record(term, split.test.map((p) => predictWith(p, multOf(p), kept, false)));
    }
    const placeboPred = split.test.map((p) => predictWith(p, multOf(p), allTerms, true));
    const cur = termErrors.get('placebo') ?? { splitWith: 0, splitWithout: 0, walkWith: 0, walkWithout: 0 };
    if (split.name === 'split') { cur.splitWith = medianLogError(placeboPred, actual); cur.splitWithout = testScores.split.median_log10_error; }
    else { cur.walkWith = medianLogError(placeboPred, actual); cur.walkWithout = testScores.walk.median_log10_error; }
    termErrors.set('placebo', cur);
  }
  const verdictOf = (name: string): TermVerdict => {
    const e = termErrors.get(name)!;
    const splitPass = e.splitWith <= e.splitWithout + 0.005;
    const walkPass = e.walkWith <= e.walkWithout + 0.005;
    return {
      name, split_err_with: e.splitWith, split_err_without: e.splitWithout,
      walk_err_with: e.walkWith, walk_err_without: e.walkWithout,
      split_pass: splitPass, walk_pass: walkPass, kept: splitPass && walkPass,
    };
  };
  const valueTerms = VALUE_TERMS.map(verdictOf);
  const valuePlacebo = verdictOf('placebo');
  const shippedFit: CurveFit = { a: evidence.curve.a, b: evidence.curve.b, offsets: evidence.sectorOffsets, resid_p25: evidence.curve.resid_p25, resid_p75: evidence.curve.resid_p75, global: evidence.global_multiple };
  const looPred = peers.map((p) => predictWith(p, curveMultiple(shippedFit, p.tvl_usd, p.sector, model), allTerms, false));
  // Odds: the same two splits over scale protocols, scored by Brier error on launched-or-not.
  const scale = snapshot.protocols.filter((p) => p.tvl_usd >= ODDS.scale_floor_usd && p.category !== 'CEX');
  const scaleDated = scale.filter((p) => p.listed_at !== null)
    .sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1) || (a.slug < b.slug ? -1 : 1));
  const oddsCutoff = scaleDated.length > 0 ? scaleDated[Math.floor(scaleDated.length / 2)]!.listed_at! : '';
  const oddsSplits: { name: 'split' | 'walk'; train: SnapshotProtocol[]; test: SnapshotProtocol[] }[] = [
    { name: 'split', train: scale.filter((p) => parity(p.slug) === 0), test: scale.filter((p) => parity(p.slug) === 1) },
    { name: 'walk', train: scaleDated.filter((p) => p.listed_at! <= oddsCutoff), test: scaleDated.filter((p) => p.listed_at! > oddsCutoff) },
  ];
  const oddsErrors = new Map<string, { splitWith: number; splitWithout: number; walkWith: number; walkWithout: number }>();
  const oddsBrier: Record<string, number> = {};
  const allOdds = new Set<string>(ODDS_TERMS);
  for (const split of oddsSplits) {
    const liveTrain = split.train.filter((p) => !isPreToken(p));
    const gTrain = split.train.length === 0 ? 0.3 : liveTrain.length / split.train.length;
    const cats = new Map<string, { live: number; total: number }>();
    for (const p of split.train) {
      const key = p.category ?? 'Other';
      const c = cats.get(key) ?? { live: 0, total: 0 };
      c.total += 1;
      if (!isPreToken(p)) c.live += 1;
      cats.set(key, c);
    }
    const baseOf = (p: SnapshotProtocol): number => {
      const c = cats.get(p.category ?? 'Other');
      return c === undefined ? gTrain : (c.live + ODDS.shrink_k * gTrain) / (c.total + ODDS.shrink_k);
    };
    const brier = (pred: number[]): number => Math.round((pred.reduce((a, v, i) => a + (v - (isPreToken(split.test[i]!) ? 0 : 1)) ** 2, 0) / Math.max(1, pred.length)) * 1000) / 1000;
    const full = split.test.map((p) => launchOdds(p, ageDays(snapshot.as_of, p.listed_at), baseOf(p), allOdds));
    const baseOnly = split.test.map((p) => launchOdds(p, ageDays(snapshot.as_of, p.listed_at), baseOf(p), new Set<string>()));
    oddsBrier[`${split.name}_full`] = brier(full);
    oddsBrier[`${split.name}_base`] = brier(baseOnly);
    const record = (name: string, without: number[]): void => {
      const cur = oddsErrors.get(name) ?? { splitWith: 0, splitWithout: 0, walkWith: 0, walkWithout: 0 };
      if (split.name === 'split') { cur.splitWith = oddsBrier.split_full!; cur.splitWithout = brier(without); }
      else { cur.walkWith = oddsBrier.walk_full!; cur.walkWithout = brier(without); }
      oddsErrors.set(name, cur);
    };
    for (const term of ODDS_TERMS) {
      const kept = new Set([...allOdds].filter((t) => t !== term));
      record(term, split.test.map((p) => launchOdds(p, ageDays(snapshot.as_of, p.listed_at), baseOf(p), kept)));
    }
    const placeboPred = split.test.map((p) => {
      const o = launchOdds(p, ageDays(snapshot.as_of, p.listed_at), baseOf(p), allOdds);
      const logit = Math.log(o / (1 - o)) + 0.5 * hashNoise(p.slug);
      return 1 / (1 + Math.exp(-logit));
    });
    const cur = oddsErrors.get('placebo') ?? { splitWith: 0, splitWithout: 0, walkWith: 0, walkWithout: 0 };
    if (split.name === 'split') { cur.splitWith = brier(placeboPred); cur.splitWithout = oddsBrier.split_full!; }
    else { cur.walkWith = brier(placeboPred); cur.walkWithout = oddsBrier.walk_full!; }
    oddsErrors.set('placebo', cur);
  }
  const oddsVerdictOf = (name: string): TermVerdict => {
    const e = oddsErrors.get(name)!;
    const splitPass = e.splitWith <= e.splitWithout + 0.002;
    const walkPass = e.walkWith <= e.walkWithout + 0.002;
    return {
      name, split_err_with: e.splitWith, split_err_without: e.splitWithout,
      walk_err_with: e.walkWith, walk_err_without: e.walkWithout,
      split_pass: splitPass, walk_pass: walkPass, kept: splitPass && walkPass,
    };
  };
  const oddsTerms = ODDS_TERMS.map(oddsVerdictOf);
  // Third test, reported not gating: leave-one-category-out. Fit the size curve on every
  // category but one, predict the held-out category, pool all held-out predictions.
  const locoCats = [...new Set(peers.map((p) => p.category))].sort();
  const locoPred: number[] = [];
  const locoActual: number[] = [];
  for (const cat of locoCats) {
    const train = peers.filter((p) => p.category !== cat);
    const held = peers.filter((p) => p.category === cat);
    if (held.length === 0) continue;
    const fit = fitTrainCurve(train, model);
    for (const p of held) {
      locoPred.push(predictWith(p, curveMultiple(fit, p.tvl_usd, p.sector, model), allTerms, false));
      locoActual.push(p.mcap_usd);
    }
  }
  return {
    value_split: testScores.split,
    value_walk: testScores.walk,
    value_loco: {
      train_n: peers.length,
      test_n: locoActual.length,
      spearman: spearman(locoPred.map((v) => Math.log10(Math.max(1, v))), locoActual.map((v) => Math.log10(Math.max(1, v)))),
      median_log10_error: medianLogError(locoPred, locoActual),
    },
    loo_spearman: spearman(looPred.map((v) => Math.log10(Math.max(1, v))), peers.map((p) => Math.log10(Math.max(1, p.mcap_usd)))),
    loo_median_log10_error: medianLogError(looPred, peers.map((p) => p.mcap_usd)),
    value_terms: valueTerms,
    value_placebo: valuePlacebo,
    odds_split_brier_base: oddsBrier.split_base!,
    odds_split_brier_full: oddsBrier.split_full!,
    odds_walk_brier_base: oddsBrier.walk_base!,
    odds_walk_brier_full: oddsBrier.walk_full!,
    odds_terms: oddsTerms,
    odds_placebo: oddsVerdictOf('placebo'),
    kept_value_terms: valueTerms.filter((t) => t.kept).map((t) => t.name),
    kept_odds_terms: oddsTerms.filter((t) => t.kept).map((t) => t.name),
  };
}

/** The farm priority score (0-100): value and expected value first, then momentum, maturity, breadth and ease. */
export function farmPriority(rank: number, boardSize: number, evPct: number, p: SnapshotProtocol, maturity: number, difficulty: number): number {
  const valuePct = boardSize <= 1 ? 1 : (boardSize - rank) / (boardSize - 1);
  const momentum = p.change_7d === null ? 0.5 : (Math.tanh(Math.min(120, Math.max(-80, p.change_7d)) / 45) + 1) / 2;
  const maturityNorm = Math.min(1, Math.max(0, (maturity - 0.72) / 0.28));
  const chainNorm = Math.min(p.chains.length, 8) / 8;
  const ease = 1 - (difficulty - 1) / 4;
  return Math.round(100 * (0.3 * valuePct + 0.22 * evPct + 0.18 * momentum + 0.14 * maturityNorm + 0.08 * chainNorm + 0.08 * ease));
}

/** The farm tier of a priority score: S farms first, C waits. */
export function farmTier(priority: number): string {
  if (priority >= 75) return 'S';
  if (priority >= 60) return 'A';
  if (priority >= 45) return 'B';
  return 'C';
}

/** The ranked board: every board protocol scored by the kept model, strongest first. */
export function buildBoard(snapshot: Snapshot, evidence: PeerEvidence, model: ModelConstants = MODEL, validation?: ValidationStat): BoardRow[] {
  const keptValue = validation === undefined ? undefined : new Set(validation.kept_value_terms);
  const keptOdds = validation === undefined ? undefined : new Set(validation.kept_odds_terms);
  const watchlist = new Set(snapshot.watchlist);
  const shippedFit: CurveFit = { a: evidence.curve.a, b: evidence.curve.b, offsets: evidence.sectorOffsets, resid_p25: evidence.curve.resid_p25, resid_p75: evidence.curve.resid_p75, global: evidence.global_multiple };
  const lowBand = Math.pow(10, evidence.curve.resid_p25);
  const highBand = Math.pow(10, evidence.curve.resid_p75);
  const scored = snapshot.protocols
    .filter((p) => isBoardProtocol(p))
    .map((p) => {
      const sector = sectorOf(p.category);
      const multiple = curveMultiple(shippedFit, p.tvl_usd, sector, model);
      const cat = {
        multiple,
        basis: `size curve + ${sector} offset x${Math.pow(10, evidence.sectorOffsets.get(sector) ?? 0).toFixed(2)}`,
        peers_n: evidence.categoryPeers.get(p.category ?? 'Other') ?? 0,
      };
      const factors = recordMultipliers(p, snapshot.as_of, model, keptValue);
      const implied = impliedValue(p.tvl_usd, multiple, factors.growth, factors.maturity, factors.chain, factors.size);
      const low = impliedValue(p.tvl_usd, round4(Math.min(model.multiple_cap, Math.max(model.multiple_floor, multiple * lowBand))), factors.growth, factors.maturity, factors.chain, factors.size);
      const high = impliedValue(p.tvl_usd, round4(Math.min(model.multiple_cap, Math.max(model.multiple_floor, multiple * highBand))), factors.growth, factors.maturity, factors.chain, factors.size);
      return { p, cat, factors, implied, low: Math.min(low, implied), high: Math.max(high, implied) };
    });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const bases = oddsBaseRates(snapshot);
  const withOdds = scored.map((s) => {
    const odds = launchOdds(s.p, s.factors.age, bases.byCategory.get(s.p.category ?? 'Other') ?? bases.global, keptOdds);
    return { ...s, odds, ev: Math.round(s.implied * odds) };
  });
  const evOrder = [...withOdds].sort((a, b) => b.ev - a.ev || (a.p.slug < b.p.slug ? -1 : 1));
  const evPctBySlug = new Map(evOrder.map((s, i) => [s.p.slug, withOdds.length <= 1 ? 1 : (withOdds.length - 1 - i) / (withOdds.length - 1)]));
  return withOdds.map((s, i) => {
    const rank = i + 1;
    const difficulty = difficultyFor(s.p, s.factors.age);
    const priority = farmPriority(rank, withOdds.length, evPctBySlug.get(s.p.slug) ?? 0, s.p, s.factors.maturity, difficulty);
    const onWatchlist = watchlist.has(s.p.slug);
    const capital = capitalFor(s.p.tvl_usd);
    const hold = holdDaysFor(s.factors.age, s.p.change_7d);
    const verdict = farmVerdict(s.p, s.ev, capital, hold);
    return {
      rank,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      sector: sectorOf(s.p.category),
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token',
      watchlist: onWatchlist,
      above_floor_off_watchlist: !onWatchlist && s.p.tvl_usd >= snapshot.floor_usd,
      age_days: s.factors.age,
      implied_value_usd: s.implied,
      implied_low_usd: s.low,
      implied_high_usd: s.high,
      launch_odds: s.odds,
      expected_value_usd: s.ev,
      model: {
        peer_multiple: s.cat.multiple,
        multiple_basis: s.cat.basis,
        peers_n: s.cat.peers_n,
        growth_multiplier: s.factors.growth,
        maturity_multiplier: s.factors.maturity,
        chain_multiplier: s.factors.chain,
        size_multiplier: s.factors.size,
        age_days: s.factors.age,
      },
      farm_priority: priority,
      farm_tier: farmTier(priority),
      farm_difficulty: difficulty,
      farm_capital_usd: capital,
      farm_hold_days: hold,
      farm_verdict: verdict.verdict,
      farm_reward_usd: verdict.reward,
      farm_gas_usd: verdict.gas,
      farm_carry_usd: verdict.carry,
      farm_net_usd: verdict.net,
      farm_hours: verdict.hours,
      farm_net_per_hour_usd: verdict.netPerHour,
      confidence: confidenceFor(s.cat.peers_n, s.factors.age, s.p.change_7d, s.p.tvl_usd),
      farm_steps: farmSteps(s.p, s.factors.age, onWatchlist).map(stepText),
    };
  });
}

/** The excluded audit: counts by reason and the largest named examples of each. */
export function buildAudit(snapshot: Snapshot): { counts: Record<ExclusionReason, number>; examples: ExcludedRow[] } {
  const counts: Record<ExclusionReason, number> = { 'live-token': 0, exchange: 0, 'wrapped-category': 0, 'wrapped-name': 0, 'versioned-pool': 0 };
  const byReason = new Map<ExclusionReason, SnapshotProtocol[]>();
  for (const p of snapshot.protocols) {
    const reason = exclusionReason(p);
    if (reason === null) continue;
    counts[reason] += 1;
    if (!byReason.has(reason)) byReason.set(reason, []);
    byReason.get(reason)!.push(p);
  }
  const examples: ExcludedRow[] = [];
  for (const reason of ['live-token', 'exchange', 'wrapped-category', 'wrapped-name', 'versioned-pool'] as ExclusionReason[]) {
    const largest = [...(byReason.get(reason) ?? [])]
      .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
      .slice(0, 8);
    for (const p of largest) examples.push({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, reason });
  }
  return { counts, examples };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const evidence = peerEvidence(snapshot, model);
  const validation = validationReport(snapshot, evidence, model);
  const board = buildBoard(snapshot, evidence, model, validation);
  const audit = buildAudit(snapshot);
  const impliedValues = board.map((r) => r.implied_value_usd);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    global_multiple: evidence.global_multiple,
    curve: evidence.curve,
    protocols_total: snapshot.protocols.length,
    board_size: board.length,
    watchlist_size: snapshot.watchlist.length,
    early_size: board.filter((r) => !r.watchlist).length,
    above_floor_off_watchlist: board.filter((r) => r.above_floor_off_watchlist).length,
    live_total: audit.counts['live-token'],
    peers_n: evidence.peers.length,
    median_implied_usd: median(impliedValues),
    total_implied_usd: impliedValues.reduce((a, b) => a + b, 0),
    sectors: evidence.sectors,
    categories: evidence.categories,
    rows: board,
    peers: evidence.peers,
    excluded_counts: audit.counts,
    excluded_examples: audit.examples,
    lanes: [
      { name: 'Watchlist', n: board.filter((r) => r.watchlist).length, tvl_usd: board.filter((r) => r.watchlist).reduce((a, r) => a + r.tvl_usd, 0), note: 'House watchlist protocols, ranked on the board.' },
      { name: 'Early board', n: board.filter((r) => !r.watchlist).length, tvl_usd: board.filter((r) => !r.watchlist).reduce((a, r) => a + r.tvl_usd, 0), note: 'Pre-token protocols below the watchlist floor, ranked with the board.' },
      { name: 'Live-token comps', n: audit.counts['live-token'], tvl_usd: snapshot.protocols.filter((p) => exclusionReason(p) === 'live-token').reduce((a, p) => a + p.tvl_usd, 0), note: 'Already launched; the priced peers the value model is fitted on.' },
      { name: 'Set aside', n: audit.counts.exchange + audit.counts['wrapped-category'] + audit.counts['wrapped-name'] + audit.counts['versioned-pool'], tvl_usd: snapshot.protocols.filter((p) => { const r = exclusionReason(p); return r !== null && r !== 'live-token'; }).reduce((a, p) => a + p.tvl_usd, 0), note: 'Wrapped, versioned or exchange-named records; named with reasons in the audit.' },
    ],
    validation,
    sensitivity: [0.025, 0.05, 0.1].map((alloc) => {
      const counts = { alloc, farm: 0, thin: 0, skip: 0 };
      for (const r of board) {
        const net = Math.round((r.farm_reward_usd * (alloc / VERDICT.farmer_allocation_share) - r.farm_gas_usd - r.farm_carry_usd) * 100) / 100;
        if (net >= VERDICT.farm_net_floor_usd && net / r.farm_hours >= VERDICT.farm_hour_floor_usd) counts.farm += 1;
        else if (net > 0) counts.thin += 1;
        else counts.skip += 1;
      }
      return counts;
    }),
    integrity: {
      accounted: board.length + audit.counts['live-token'] + audit.counts.exchange + audit.counts['wrapped-category'] + audit.counts['wrapped-name'] + audit.counts['versioned-pool'],
      total: snapshot.protocols.length,
      watchlist_covered: board.filter((r) => r.watchlist).length,
      watchlist_total: snapshot.watchlist.length,
      board_n: board.length,
      split_xerr: Math.round(Math.pow(10, validation.value_split.median_log10_error) * 100) / 100,
      walk_xerr: Math.round(Math.pow(10, validation.value_walk.median_log10_error) * 100) / 100,
      loco_xerr: Math.round(Math.pow(10, validation.value_loco.median_log10_error) * 100) / 100,
      terms_kept: validation.kept_value_terms.length + validation.kept_odds_terms.length,
      terms_total: VALUE_TERMS.length + ODDS_TERMS.length,
      placebo_failed: !validation.value_placebo.kept && !validation.odds_placebo.kept,
    },
    odds_global_base: Math.round(oddsBaseRates(snapshot).global * 1000) / 1000,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board has ${board.length} rows`;
  const slugs = new Set(board.map((r) => r.slug));
  if (slugs.size !== board.length) return 'the board repeats a slug';
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  const invented = board.filter((r) => !known.has(r.slug));
  if (invented.length > 0) return `the board invents ${invented.length} slugs: ${invented.slice(0, 5).map((r) => r.slug).join(', ')}`;
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} has a farm step of ${s.trim().length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
