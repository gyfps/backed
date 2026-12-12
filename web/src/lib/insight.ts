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

/** The yield the page ranks by: the longest on-chain window available, else the last epoch. */
export function bestYield(l: Lst, rates: Rates, epochsPerYear: number) {
  const c = chainYield(rates.series[l.mint], epochsPerYear);
  if (c) return { apy: c.apy, label: `last ${c.epochs} epochs` };
  return l.epochApy == null ? null : { apy: l.epochApy, label: 'last epoch' };
}

export const STALE_BPS = 300; // a CoinGecko price more than 3% away from the backing is not a market view

export interface Mispriced { lsts: Lst[]; impliedSolUsd: number; overstatedUsd: number; reportedMc: number; backedMc: number }

/** Tokens CoinGecko prices far from their backing, and what that does to their market caps. */
export function mispriced(s: Snapshot): Mispriced | null {
  const off = s.lsts.filter((l) => l.cg && Math.abs(l.cg.gapBps) > STALE_BPS);
  if (!off.length) return null;
  const implied = off.map((l) => l.cg!.impliedSolUsd).sort((a, b) => a - b)[off.length >> 1];
  const reportedMc = off.reduce((a, l) => a + (l.cg!.mc ?? l.cg!.usd * l.supply), 0);
  const backedMc = off.reduce((a, l) => a + l.supply * l.backing * s.sol.usd, 0);
  return { lsts: off, impliedSolUsd: implied, overstatedUsd: reportedMc - backedMc, reportedMc, backedMc };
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
  const y = bestYield(l, r, s.epoch.epochsPerYear);
  if (y) out.push(`Over the ${y.label} it earned ${p(y.apy)} a year${l.fees ? ` after a ${p(l.fees.epoch, 1)} fee` : ''}, against ${p(s.network.nativeApy)} from issuance alone.`);
  const yr = realized(h.ratio[l.mint], 365);
  if (yr != null) out.push(`Holders made ${p(yr)} in SOL over the last year.`);
  if (l.cg) {
    out.push(Math.abs(l.cg.gapBps) > STALE_BPS
      ? `CoinGecko's price is ${p(Math.abs(l.cg.gapBps) / 1e4, 0)} ${l.cg.gapBps > 0 ? 'above' : 'below'} that backing: it matches SOL at $${l.cg.impliedSolUsd.toFixed(2)}, not $${s.sol.usd.toFixed(2)}.`
      : `CoinGecko's price agrees with the backing within ${p(Math.abs(l.cg.gapBps) / 1e4)}.`);
  } else out.push('CoinGecko does not list it.');
  const ex = l.exit?.['100'];
  if (ex) out.push(`Selling 100 SOL worth on Jupiter returns ${(100 * (1 - ex.bps / 1e4)).toFixed(2)} SOL.`);
  return out.join(' ');
}
