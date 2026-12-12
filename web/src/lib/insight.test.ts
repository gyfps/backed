import { describe, expect, it } from 'vitest';
import type { Lst, Snapshot } from './data';
import { annualize, chainYield, mispriced, realized, switchMath } from './insight';

const DAY = 86_400;
const lst = (o: Partial<Lst>): Lst => ({
  mint: 'm', symbol: 'x', name: 'x', decimals: 9, program: 'Spl', pool: 'p', validator: null,
  backing: 1.2, lastBacking: 1.1998, epochApy: 0.05, updatedEpoch: 1112, supply: 1000, tvlSol: 1200, fees: null, cg: null, ...o,
});

describe('yield arithmetic', () => {
  it('annualizes growth', () => {
    expect(annualize(1, 1.05, 365)).toBeCloseTo(0.05, 10);
    expect(annualize(1, 1.01, 73)).toBeCloseTo(1.01 ** 5 - 1, 10);
  });
  it('reads realized yield off a price-ratio series', () => {
    const s: [number, number][] = Array.from({ length: 366 }, (_, i) => [i * DAY, 1.2 * 1.06 ** (i / 365)]);
    expect(realized(s, 365)).toBeCloseTo(0.06, 6);
    expect(realized(s, 90)).toBeCloseTo(0.06, 4);
    expect(realized(s.slice(-30), 365)).toBeNull(); // not enough history
  });
  it('measures yield across recorded epochs, once there are three', () => {
    expect(chainYield([[1, 1.3, 0], [2, 1.3002, 0]], 340)).toBeNull();
    const c = chainYield([[1, 1.3, 0], [5, 1.3 * 1.0006, 0]], 340)!;
    expect(c.epochs).toBe(4);
    expect(c.apy).toBeCloseTo(1.0006 ** 85 - 1, 8);
  });
});

describe('price check', () => {
  it('finds the SOL price a stale CoinGecko quote implies, and the overstated market cap', () => {
    const sol = 57.8;
    const stale = (sym: string, backing: number) => lst({
      symbol: sym, backing, supply: 1e6, exit: { '10': { bps: 21 } },
      cg: { id: sym, usd: backing * 104.9, mc: backing * 104.9 * 1e6, vol: 0, ch24: 0, updated: '', sol: backing * 104.9 / sol,
        gapBps: (104.9 / sol - 1) * 1e4, impliedSolUsd: 104.9 },
    });
    const ok = lst({ symbol: 'ok', cg: { id: 'ok', usd: 1.2 * sol, mc: null, vol: 0, ch24: 0, updated: '', sol: 1.2, gapBps: 1, impliedSolUsd: sol } });
    const odd = stale('c', 1.25); odd.cg = { ...odd.cg!, usd: 1.25 * 51, mc: 1.25 * 51 * 1e6, impliedSolUsd: 51, gapBps: (51 / sol - 1) * 1e4 };
    const s = { sol: { usd: sol }, lsts: [stale('a', 1.22), stale('b', 1.11), odd, ok] } as unknown as Snapshot;
    const m = mispriced(s)!;
    expect(m.lsts.map((l) => l.symbol)).toEqual(['a', 'b', 'c']);
    expect(m.groups.map((g) => g.lsts.map((l) => l.symbol))).toEqual([['a', 'b'], ['c']]);
    expect(m.groups[0].impliedSolUsd).toBeCloseTo(104.9, 6);
    const thin = { ...s, lsts: s.lsts.map((l) => ({ ...l, exit: { '10': { bps: 900 } } })) } as Snapshot;
    expect(mispriced(thin)).toBeNull(); // when Jupiter agrees with CoinGecko, the market is the story, not the feed
    expect(m.overstatedUsd).toBeCloseTo((1.22 + 1.11) * 1e6 * (104.9 - sol) + 1.25 * 1e6 * (51 - sol), 0);
  });
});

describe('switching pools', () => {
  it('pays back the swap from the yield difference', () => {
    const m = switchMath(lst({}), lst({}), 100, 0.05, 0.06, 10); // 0.10% swap cost
    expect(m.gainSolYear).toBeCloseTo(1, 10);
    expect(m.breakEvenDays).toBeCloseTo(36.5, 6);
    expect(switchMath(lst({}), lst({}), 100, 0.06, 0.05, 10).breakEvenDays).toBeNull();
  });
});

describe('CoinGecko history check', () => {
  it('drops and counts days that stray from the traced-back backing', async () => {
    const { cleanHistory } = await import('./insight');
    const now = Date.UTC(2026, 11, 12) / 1000;
    const series: [number, number][] = Array.from({ length: 100 }, (_, i) => {
      const t = now - (99 - i) * DAY;
      const fair = 1.3 / 1.05 ** ((now - t) / (365.25 * DAY));
      return [t, i % 10 === 0 ? fair * 0.9 : fair]; // every tenth day 10% low
    });
    const l = lst({ mint: 'j', backing: 1.3, epochApy: 0.05 });
    const s = { updated: new Date(now * 1000).toISOString(), epoch: { epochsPerYear: 340 }, lsts: [l] } as unknown as Snapshot;
    const { hist, quality } = cleanHistory(s, { updated: '', ratio: { j: series } }, { updated: '', series: {} });
    expect(quality.j).toMatchObject({ days: 100, off: 10 });
    expect(quality.j.worst).toBeCloseTo(-0.1, 6);
    expect(hist.ratio.j).toHaveLength(90);
  });
});
