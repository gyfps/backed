// The arithmetic behind every sentence on the page. Pure functions, tested in insight.test.ts.

import type { History, Lst, Rates, Snapshot } from './data';

const DAY = 86_400;

/** Annualized growth between two SOL-per-token readings `days` apart. */
export const annualize = (from: number, to: number, days: number) =>
  from > 0 && to > 0 && days > 0 ? Math.pow(to / from, 365 / days) - 1 : null;

/**
 * Yield holders actually got over the last `days`, read off the CoinGecko LST/SOL price ratio.
 * Uses the reading nearest to `days` ago (within 20% of the window), annualized.
 */
export function realized(series: [number, number][] | undefined, days: number): number | null {
  if (!series || series.length < 2) return null;
  const [tEnd, rEnd] = series[series.length - 1];
  const want = tEnd - days * DAY;
  let best: [number, number] | null = null;
  for (const p of series) if (!best || Math.abs(p[0] - want) < Math.abs(best[0] - want)) best = p;
  if (!best || Math.abs(best[0] - want) > days * DAY * 0.2) return null;
  return annualize(best[1], rEnd, (tEnd - best[0]) / DAY);
}

/** Yield measured on chain across the epochs the data job has recorded (needs ≥ 3 epochs). */
export function chainYield(points: [number, number, number][] | undefined, epochsPerYear: number) {
  if (!points || points.length < 2) return null;
  const a = points[0], b = points[points.length - 1];
  const epochs = b[0] - a[0];
  if (epochs < 3 || !(a[1] > 0)) return null;
  return { apy: Math.pow(b[1] / a[1], epochsPerYear / epochs) - 1, epochs };
}

/**
 * The yield the page ranks by: the longest on-chain window available, else the last epoch, else
 * (for Marinade, whose state keeps no previous-epoch figure) a year of CoinGecko's token/SOL price.
 */
export function bestYield(l: Lst, rates: Rates, epochsPerYear: number, h?: History) {
  const c = chainYield(rates.series[l.mint], epochsPerYear);
  if (c) return { apy: c.apy, label: `last ${c.epochs} epochs` };
  // A pool that skipped its epoch update shows no growth at all: that is missing data, not a 0% yield.
  if (l.epochApy != null && l.epochApy > 0.001) return { apy: l.epochApy, label: 'last epoch' };
  // Daily prices are noisy over weeks, so take the longest window there is.
  for (const [days, label] of [[365, 'last year, from price'], [90, 'last 90 days, from price']] as const) {
    const m = realized(h?.ratio[l.mint], days);
    if (m != null) return { apy: m, label };
  }
  return null;
}

export const STALE_BPS = 300; // a CoinGecko price more than 3% away from the backing is not a market view

export interface StaleGroup { lsts: Lst[]; impliedSolUsd: number; gapBps: number }
export interface Mispriced {
  lsts: Lst[];               // every token CoinGecko prices away from its backing while Jupiter does not
  groups: StaleGroup[];      // the same, grouped by the SOL price their quotes imply, biggest first
  reportedMc: number; backedMc: number; overstatedUsd: number;
}

/**
 * Tokens CoinGecko prices more than 3% from their backing while a sale on Jupiter returns close to
 * it: the market agrees with the chain, so the CoinGecko quote is the outlier. Tokens whose quotes
 * imply the same SOL price (within 2%) were most likely converted at the same old SOL rate.
 */
export function mispriced(s: Snapshot): Mispriced | null {
  const off = s.lsts.filter((l) => l.cg && l.cg.usd > 0 && Math.abs(l.cg.gapBps) > STALE_BPS
    && (l.exit?.['10']?.bps ?? Infinity) < STALE_BPS);
  if (!off.length) return null;
  const groups: StaleGroup[] = [];
  for (const l of [...off].sort((a, b) => b.tvlSol - a.tvlSol)) {
    const g = groups.find((g) => Math.abs(l.cg!.impliedSolUsd / g.impliedSolUsd - 1) < 0.02);
    if (g) g.lsts.push(l); else groups.push({ lsts: [l], impliedSolUsd: l.cg!.impliedSolUsd, gapBps: 0 });
  }
  for (const g of groups) {
    g.impliedSolUsd = g.lsts.reduce((a, l) => a + l.cg!.impliedSolUsd, 0) / g.lsts.length;
    g.gapBps = g.lsts.reduce((a, l) => a + l.cg!.gapBps, 0) / g.lsts.length;
  }
  groups.sort((a, b) => b.lsts.length - a.lsts.length || b.lsts[0].tvlSol - a.lsts[0].tvlSol);
  const reportedMc = off.reduce((a, l) => a + (l.cg!.mc || l.cg!.usd * l.supply), 0);
  const backedMc = off.reduce((a, l) => a + l.supply * l.backing * s.sol.usd, 0);
  return { lsts: off, groups, overstatedUsd: reportedMc - backedMc, reportedMc, backedMc };
}

/** A token's rank among CoinGecko-listed LSTs: by CoinGecko market cap, and by the SOL behind it. */
export function ranks(s: Snapshot, l: Lst) {
  const listed = s.lsts.filter((x) => x.cg && x.cg.usd > 0);
  const byMc = [...listed].sort((a, b) => (b.cg!.mc || 0) - (a.cg!.mc || 0)).indexOf(l) + 1;
  const byBacking = [...listed].sort((a, b) => b.tvlSol - a.tvlSol).indexOf(l) + 1;
  return { byMc, byBacking };
}

/** Remaining time in the current epoch, in hours: how long a stake-account exit waits. */
export const epochHoursLeft = (s: Snapshot) => ((s.epoch.slotsInEpoch - s.epoch.slotIndex) * s.epoch.slotSec) / 3600;

/** Cost of leaving through the pool itself: its SOL withdrawal fee, in bps. */
export const withdrawBps = (l: Lst) => (l.fees ? Math.max(l.fees.solWithdrawal, l.fees.stakeWithdrawal) * 1e4 : null);

export const share = (s: Snapshot) => {
  const total = s.lsts.reduce((a, l) => a + l.tvlSol, 0);
  const top3 = s.lsts.slice(0, 3).reduce((a, l) => a + l.tvlSol, 0);
  return { total, top3Share: total ? top3 / total : 0 };
};

export interface Switch { from: Lst; to: Lst; sol: number; gainSolYear: number; costBps: number; breakEvenDays: number | null }

/**
 * Moving `sol` worth of `from` into `to`: what the yield difference earns in a year, against what
 * the swap costs now. Break-even is how long the better yield takes to pay the swap back.
 */
export function switchMath(from: Lst, to: Lst, sol: number, apyFrom: number, apyTo: number, costBps: number): Switch {
  const gainSolYear = sol * (apyTo - apyFrom);
  const costSol = (sol * costBps) / 1e4;
  const breakEvenDays = gainSolYear > 0 ? Math.max(0, (costSol / gainSolYear) * 365) : null;
  return { from, to, sol, gainSolYear, costBps, breakEvenDays };
}

const p = (x: number, d = 2) => `${(x * 100).toFixed(d)}%`;
const fmtSol = (x: number) => x >= 100 ? Math.round(x).toLocaleString('en-US') : x.toLocaleString('en-US', { maximumFractionDigits: 4 });

/** A short, self-contained paragraph about one token, written from the snapshot. */
export function note(l: Lst, s: Snapshot, h: History, r: Rates): string {
  const out = [`1 ${l.symbol} is backed by ${l.backing.toFixed(4)} SOL on chain (${fmtSol(l.tvlSol)} SOL in the pool).`];
  const y = bestYield(l, r, s.epoch.epochsPerYear, h);
  if (y) out.push(`Over the ${y.label} it earned ${p(y.apy)} a year${l.fees ? `, after the pool's ${p(l.fees.epoch, 1)} cut of rewards` : ''}.`);
  const yr = realized(h.ratio[l.mint], 365);
  if (yr != null) out.push(`Holders made ${p(yr)} in SOL over the last year.`);
  if (l.cg) {
    out.push(l.cg.usd > 0 && Math.abs(l.cg.gapBps) > STALE_BPS
      ? `CoinGecko's price is ${p(Math.abs(l.cg.gapBps) / 1e4, 0)} ${l.cg.gapBps > 0 ? 'above' : 'below'} that backing: it matches SOL at $${l.cg.impliedSolUsd.toFixed(2)}, not $${s.sol.usd.toFixed(2)}.`
      : `CoinGecko's price agrees with the backing within ${p(Math.abs(l.cg.gapBps) / 1e4)}.`);
  } else out.push('CoinGecko does not list it.');
  const ex = l.exit?.['100'];
  if (ex) out.push(`Selling 100 SOL worth on Jupiter returns ${(100 * (1 - ex.bps / 1e4)).toFixed(2)} SOL.`);
  return out.join(' ');
}

/**
 * The yield two pools are compared on before suggesting a switch: a year of realized yield when
 * both have one (it smooths out lucky epochs), otherwise the on-chain figure for both.
 */
export function comparable(a: Lst, b: Lst, rates: Rates, epochsPerYear: number, h: History) {
  const ya = realized(h.ratio[a.mint], 365), yb = realized(h.ratio[b.mint], 365);
  if (ya != null && yb != null) return { a: ya, b: yb, label: 'over the last year' };
  const ba = bestYield(a, rates, epochsPerYear, h), bb = bestYield(b, rates, epochsPerYear, h);
  return ba && bb ? { a: ba.apy, b: bb.apy, label: ba.label === bb.label ? `over the ${ba.label}` : 'on the latest figures' } : null;
}

const YEAR = 365.25 * DAY;
export const STRAY = 0.03; // a daily CoinGecko price more than 3% from SOL × backing

/** The backing at time `t`, traced back from today's reading at a constant yield. */
export const backcast = (backing: number, apy: number, tNow: number, t: number) => backing / Math.pow(1 + apy, (tNow - t) / YEAR);

export interface Quality { days: number; off: number; worst: number }

/**
 * CoinGecko's daily token/SOL price checked against the backing traced back through the year.
 * Days it strays by more than 3% are dropped before any yield is read off the series, and counted:
 * how often a token's CoinGecko price could not be taken at face value.
 */
export function cleanHistory(s: Snapshot, h: History, rates: Rates): { hist: History; quality: Record<string, Quality> } {
  const out: History = { updated: h.updated, ratio: {} };
  const quality: Record<string, Quality> = {};
  for (const l of s.lsts) {
    const series = h.ratio[l.mint];
    if (!series?.length) continue;
    const apy = bestYield(l, rates, s.epoch.epochsPerYear)?.apy ?? 0.055;
    const tNow = Date.parse(s.updated) / 1000;
    let off = 0, worst = 0;
    out.ratio[l.mint] = series.filter(([t, r]) => {
      const dev = r / backcast(l.backing, Math.min(apy, 0.08), tNow, t) - 1;
      if (Math.abs(dev) > Math.abs(worst)) worst = dev;
      if (Math.abs(dev) > STRAY) { off++; return false; }
      return true;
    });
    quality[l.mint] = { days: series.length, off, worst };
  }
  return { hist: out, quality };
}
