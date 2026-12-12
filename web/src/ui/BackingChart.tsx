// One row per token: what backs it on chain, what CoinGecko says it is worth, what a sale fetches.
// All three in SOL per token, on one axis, so a disagreement is a visible gap.

import type { Lst } from '../lib/data';
import { STALE_BPS } from '../lib/insight';

export function BackingChart({ lsts, onPick }: { lsts: Lst[]; onPick: (l: Lst) => void }) {
  const rows = lsts;
  const vals = rows.flatMap((l) => [l.backing, l.cg?.sol ?? l.backing]);
  const lo = Math.floor(Math.min(1, ...vals) * 10) / 10;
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
        const g = l.cg;
        const off = g && Math.abs(g.gapBps) > STALE_BPS;
        const sale = l.exit?.['100'];
        const saleV = sale ? l.backing * (1 - sale.bps / 1e4) : null;
        return (
          <g key={l.mint} className={`row${off ? ' off' : ''}`} onClick={() => onPick(l)} tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && onPick(l)} role="button" aria-label={`${l.symbol} details`}>
            <rect x={0} y={y - rowH / 2} width={W} height={rowH} className="hit" />
            <text x={L - 12} y={y + 4} textAnchor="end" className="sym">{l.symbol}</text>
            {g && <line x1={x(l.backing)} x2={x(g.sol)} y1={y} y2={y} className={off ? 'gap off' : 'gap'} />}
            {saleV != null && <line x1={x(saleV)} x2={x(saleV)} y1={y - 7} y2={y + 7} className="sale" />}
            <circle cx={x(l.backing)} cy={y} r={5} className="chain" />
            {g && <circle cx={x(g.sol)} cy={y} r={5.5} className="gecko" />}
            {off && <text x={x(g!.sol) + 12} y={y + 4} className="gap-label">{`${g!.gapBps > 0 ? '+' : '−'}${Math.abs(g!.gapBps / 100).toFixed(0)}%`}</text>}
          </g>
        );
      })}
    </svg>
  );
}

/** Yield of each token as a dot on one scale, with the issuance-only yield as a reference line. */
export function YieldStrip({ items, base }: { items: { l: Lst; apy: number }[]; base: number }) {
  const W = 760, H = 96, L = 12, R = 12;
  const v = items.map((i) => i.apy).concat(base);
  const lo = Math.floor(Math.min(...v) * 200) / 200, hi = Math.ceil(Math.max(...v) * 200) / 200;
  const x = (a: number) => L + ((a - lo) / (hi - lo || 1)) * (W - L - R);
  const ticks: number[] = [];
  for (let t = lo; t <= hi + 1e-9; t += 0.0025) ticks.push(t);
  const sorted = [...items].sort((a, b) => a.apy - b.apy);
  const labels = new Set([sorted[0]?.l.mint, sorted.at(-1)?.l.mint, ...items.slice(0, 3).map((i) => i.l.mint)]);
  return (
    <svg className="yield-strip" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Annual yield of each token against the issuance-only yield">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={34} y2={64} stroke="var(--line)" />
          <text x={x(t)} y={82} textAnchor="middle" className="tick">{(t * 100).toFixed(2)}%</text>
        </g>
      ))}
      <line x1={x(base)} x2={x(base)} y1={20} y2={70} className="base" />
      <text x={x(base)} y={14} textAnchor="middle" className="base-label">issuance alone</text>
      {items.map((i) => (
        <circle key={i.l.mint} cx={x(i.apy)} cy={49} r={labels.has(i.l.mint) ? 6 : 4.5} className={labels.has(i.l.mint) ? 'chain' : 'chain faint'}>
          <title>{`${i.l.symbol}: ${(i.apy * 100).toFixed(2)}%`}</title>
        </circle>
      ))}
      {[...labels].map((m) => {
        const i = items.find((it) => it.l.mint === m);
        if (!i) return null;
        return <text key={m} x={x(i.apy)} y={36} textAnchor="middle" className="dot-label">{i.l.symbol}</text>;
      })}
    </svg>
  );
}
