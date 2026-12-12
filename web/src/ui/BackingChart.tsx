// One row per token: what backs it on chain, what CoinGecko says it is worth, what a sale fetches.
// All three in SOL per token, on one axis, so a disagreement is a visible gap.

import type { Lst } from '../lib/data';
import { STALE_BPS } from '../lib/insight';

export function BackingChart({ lsts, onPick }: { lsts: Lst[]; onPick: (l: Lst) => void }) {
  const rows = lsts;
  const price = (l: Lst) => (l.cg && l.cg.usd > 0 ? l.cg : null);
  const vals = rows.flatMap((l) => [l.backing, price(l)?.sol ?? l.backing]);
  const lo = Math.floor(Math.min(...vals) * 10 - 0.5) / 10;
  const hi = Math.ceil(Math.max(...vals) * 10 + 0.5) / 10;
  const W = 760, L = 92, R = 70, rowH = 26, T = 30, H = T + rows.length * rowH + 8;
  const x = (v: number) => L + ((v - lo) / (hi - lo)) * (W - L - R);
  const ticks: number[] = [];
  for (let v = Math.ceil(lo * 5) / 5; v <= hi + 1e-9; v += 0.2) ticks.push(Math.round(v * 10) / 10);
  return (
    <svg className="backing-chart" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label="SOL per token: on-chain backing, CoinGecko price and Jupiter sale price for each liquid staking token">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1={T - 8} y2={H - 6} stroke="var(--line)" />
          <text x={x(v)} y={T - 14} textAnchor="middle" className="tick">{v.toFixed(1)}</text>
        </g>
      ))}
      <text x={W - R + 6} y={T - 14} className="tick" textAnchor="start">SOL</text>
      {rows.map((l, i) => {
        const y = T + i * rowH + rowH / 2;
        const g = price(l);
        const off = g && Math.abs(g.gapBps) > STALE_BPS;
        const right = g ? g.sol >= l.backing : true;
        const sale = l.exit?.['100'];
        const saleV = sale ? l.backing * (1 - sale.bps / 1e4) : null;
        return (
          <g key={l.mint} className={`row${off ? ' off' : ''}`} onClick={() => onPick(l)} tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && onPick(l)} role="button" aria-label={`${l.symbol} details`}>
            <rect x={0} y={y - rowH / 2} width={W} height={rowH} className="hit" />
            <text x={L - 12} y={y + 4} textAnchor="end" className="sym">{l.symbol}</text>
            {g && <line x1={x(l.backing)} x2={x(g.sol)} y1={y} y2={y} className={off ? 'gap off' : 'gap'} />}
            {saleV != null && <line x1={x(saleV)} x2={x(saleV)} y1={y - 7} y2={y + 7} className="sale" />}
            {g && <circle cx={x(g.sol)} cy={y} r={7.5} className="gecko" />}
            <circle cx={x(l.backing)} cy={y} r={4.2} className="chain" />
            {off && <text x={x(g!.sol) + (right ? 14 : -14)} y={y + 4} textAnchor={right ? 'start' : 'end'} className="gap-label">{`${g!.gapBps > 0 ? '+' : '−'}${Math.abs(g!.gapBps / 100).toFixed(0)}%`}</text>}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Yield of each pool, ranked, as dots on one scale. The dashed line is what issuance alone pays a
 * staker before validator commission; the solid one is the same after the median commission.
 */
export function YieldRows({ items, base, commission, onPick }: { items: { l: Lst; apy: number; label: string }[]; base: number; commission: number; onPick: (l: Lst) => void }) {
  const rows = [...items].sort((a, b) => b.apy - a.apy);
  const net = base * (1 - commission / 100);
  // One-epoch spikes (a lucky block or a tip windfall) would squash the rest of the scale: they are
  // drawn at the right edge with their value instead.
  const med = rows[rows.length >> 1]?.apy ?? base;
  const spike = (a: number) => a > med * 1.35;
  const v = rows.map((i) => i.apy).filter((a) => !spike(a)).concat(base, net);
  const step = 0.0025;
  const lo = Math.floor(Math.min(...v) / step) * step, hi = Math.ceil((Math.max(...v) + 0.0005) / step) * step;
  const W = 760, L = 92, R = 110, rowH = 24, T = 44, H = T + rows.length * rowH + 8;
  const x = (a: number) => L + ((a - lo) / (hi - lo || 1)) * (W - L - R);
  const ticks: number[] = [];
  for (let t = lo; t <= hi + 1e-9; t += step) ticks.push(Math.round(t * 1e4) / 1e4);
  return (
    <svg className="backing-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Annual yield of each pool against the issuance yield">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={T - 8} y2={H - 6} stroke="var(--line)" />
          <text x={x(t)} y={T - 14} textAnchor="middle" className="tick">{(t * 100).toFixed(2)}%</text>
        </g>
      ))}
      <line x1={x(base)} x2={x(base)} y1={T - 8} y2={H - 6} className="base" />
      <line x1={x(net)} x2={x(net)} y1={T - 8} y2={H - 6} className="base net" />
      <text x={x(base) + 5} y={H - 2} className="base-label">issuance</text>
      <text x={x(net) - 5} y={H - 2} textAnchor="end" className="base-label">after {commission}% commission</text>
      {rows.map((i, k) => {
        const y = T + k * rowH + rowH / 2;
        return (
          <g key={i.l.mint} className="row" onClick={() => onPick(i.l)} tabIndex={0} role="button"
            onKeyDown={(e) => e.key === 'Enter' && onPick(i.l)} aria-label={`${i.l.symbol} details`}>
            <rect x={0} y={y - rowH / 2} width={W} height={rowH} className="hit" />
            <text x={L - 12} y={y + 4} textAnchor="end" className="sym">{i.l.symbol}</text>
            <circle cx={x(Math.min(i.apy, hi))} cy={y} r={4.6} className="chain" />
            <text x={x(Math.min(i.apy, hi)) + 10} y={y + 4} className={spike(i.apy) ? 'val spike' : 'val'}>{(i.apy * 100).toFixed(2)}%{spike(i.apy) ? ', one epoch' : i.label.includes('price') ? ', past year' : ''}</text>
          </g>
        );
      })}
    </svg>
  );
}
