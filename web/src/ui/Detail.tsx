// One token, opened from the table or the chart: its numbers, a year of price history against its
// backing, a fresh read of its pool account, a live exit quote, and a paragraph to share.

import { useEffect, useState } from 'react';
import type { History, Lst, Rates, Snapshot } from '../lib/data';
import { backcast, bestYield, note, realized, STALE_BPS, STRAY, withdrawBps, type Quality } from '../lib/insight';
import { readBacking, type Reading } from '../lib/chain';
import { order, SOL } from '../lib/jupiter';
import { LineChart } from './Chart';

const pc = (x: number | null | undefined, d = 2) => (x == null || !isFinite(x) ? '—' : `${(x * 100).toFixed(d)}%`);
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function Detail({ l, snap, hist, raw, quality, rates, onClose }: { l: Lst; snap: Snapshot; hist: History; raw: History; quality?: Quality; rates: Rates; onClose: () => void }) {
  const [reading, setReading] = useState<Reading | null>(null);
  const [readErr, setReadErr] = useState('');
  const [reading_, setBusy] = useState(false);
  const [amt, setAmt] = useState('100');
  const [quote, setQuote] = useState<{ key: string; sol?: number; out?: number; route?: string; err?: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const y = bestYield(l, rates, snap.epoch.epochsPerYear, hist);
  const series = hist.ratio[l.mint];
  const text = note(l, snap, hist, rates);
  const off = l.cg && l.cg.usd > 0 && Math.abs(l.cg.gapBps) > STALE_BPS;

  const verify = async () => {
    setBusy(true); setReadErr('');
    try { setReading(await readBacking(l.pool)); } catch (e) { setReadErr((e as Error).message); }
    setBusy(false);
  };

  useEffect(() => {
    const sol = Number(amt);
    if (!(sol > 0)) return;
    const ac = new AbortController();
    const t = setTimeout(async () => {
      try {
        const raw = BigInt(Math.floor((sol / l.backing) * 10 ** l.decimals));
        const o = await order(l.mint, SOL, raw, undefined, ac.signal);
        setQuote({ key: `${l.mint}:${amt}`, sol, out: Number(o.outAmount) / 1e9, route: o.router ?? 'Jupiter' });
      } catch (e) { if (!ac.signal.aborted) setQuote({ key: `${l.mint}:${amt}`, err: (e as Error).message }); }
    }, 400);
    return () => { clearTimeout(t); ac.abort(); };
  }, [amt, l]);

  const cur = quote?.key === `${l.mint}:${amt}` ? quote : null;
  const q = cur?.out != null ? { sol: cur.sol!, out: cur.out, route: cur.route! } : null;
  const qErr = cur?.err ?? '';

  const share = async () => {
    const url = `${location.origin}${location.pathname}#t=${encodeURIComponent(l.symbol)}`;
    try { await navigator.clipboard.writeText(`${text}\n${url}`); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ }
  };

  const rawSeries = raw.ratio[l.mint];
  const tNow = Date.parse(snap.updated) / 1000;
  const traceApy = Math.min(bestYield(l, rates, snap.epoch.epochsPerYear)?.apy ?? 0.055, 0.08);
  const chart = rawSeries && rawSeries.length > 20 ? [
    { name: 'CoinGecko price in SOL', color: 'var(--gecko)', points: rawSeries.map(([t, v]) => ({ t, value: v })) },
    { name: 'Backing, traced back', color: 'var(--chain)', dash: true, points: [rawSeries[0][0], tNow].map((t) => ({ t, value: backcast(l.backing, traceApy, tNow, t) })) },
  ] : null;

  return (
    <div className="detail">
      <div className="detail-head">
        <h3>{l.name}</h3>
        <button className="ghost" onClick={(e) => { e.stopPropagation(); onClose(); }}>Close</button>
      </div>
      <p className="note">{text}</p>
      <div className="detail-grid" onClick={(e) => e.stopPropagation()}>
        <dl className="facts">
          <dt>Backing</dt><dd>{l.backing.toFixed(6)} SOL</dd>
          <dt>Previous epoch</dt><dd>{l.lastBacking ? `${l.lastBacking.toFixed(6)} SOL` : '—'}</dd>
          <dt>Yield</dt><dd>{y ? `${pc(y.apy)} (${y.label})` : '—'}</dd>
          <dt>Last 90 days</dt><dd>{realized(series, 90) != null ? `${pc(realized(series, 90))} a year, from price` : '—'}</dd>
          <dt>In circulation</dt><dd>{l.supply.toLocaleString('en-US', { maximumFractionDigits: 0 })} {l.symbol}</dd>
          <dt>Pool fee</dt><dd>{l.fees ? `${pc(l.fees.epoch, 1)} of rewards` : '—'}</dd>
          <dt>Withdrawal fee</dt><dd>{withdrawBps(l) != null ? pc(withdrawBps(l)! / 1e4, 2) : '—'}</dd>
          <dt>CoinGecko</dt>
          <dd>{l.cg ? <>
            ${l.cg.usd.toFixed(2)} = {l.cg.sol.toFixed(4)} SOL{' '}
            <span className={off ? 'bad' : ''}>({l.cg.gapBps > 0 ? '+' : ''}{(l.cg.gapBps / 100).toFixed(2)}%)</span>
            {off && <>, matches SOL at ${l.cg.impliedSolUsd.toFixed(2)}</>}
          </> : 'not listed'}</dd>
          <dt>Pool account</dt>
          <dd><a href={`https://solscan.io/account/${l.pool}`} target="_blank" rel="noreferrer">{short(l.pool)}</a> ({l.program})</dd>
          <dt>Mint</dt>
          <dd><a href={`https://solscan.io/token/${l.mint}`} target="_blank" rel="noreferrer">{short(l.mint)}</a></dd>
        </dl>
        <div className="side">
          <div className="tool">
            <h4>Check the backing yourself</h4>
            <p className="small">Reads the pool account from a public Solana RPC, in your browser.</p>
            <button onClick={verify} disabled={reading_}>{reading_ ? 'Reading…' : 'Read pool account'}</button>
            {reading && (
              <p className="small result">
                {reading.rate.toFixed(6)} SOL per {l.symbol} at slot {reading.slot.toLocaleString('en-US')} ({reading.endpoint}).
                {Math.abs(reading.rate / l.backing - 1) < 1e-4 ? ' Same as the snapshot.' : ` The snapshot had ${l.backing.toFixed(6)}.`}
              </p>
            )}
            {readErr && <p className="small bad">Could not read the account: {readErr}</p>}
          </div>
          <div className="tool">
            <h4>Price an exit now</h4>
            <label className="small">
              Tokens worth{' '}
              <input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ''))} aria-label="SOL of backing to sell" /> SOL
            </label>
            <p className="small result">
              {q ? <>Jupiter returns <b>{q.out.toFixed(4)} SOL</b>, {pc(1 - q.out / q.sol)} below backing ({q.route}).</>
                : qErr ? <span className="bad">{qErr === 'No route' ? 'Jupiter has no route for this size.' : qErr}</span>
                : Number(amt) > 0 ? 'Asking Jupiter…' : ''}
            </p>
          </div>
          <button className="share" onClick={share}>{copied ? 'Copied' : 'Copy this note with a link'}</button>
        </div>
      </div>
      {chart && (
        <div className="detail-chart" onClick={(e) => e.stopPropagation()}>
          <h4>CoinGecko's {l.symbol}/SOL price over the last year</h4>
          <LineChart series={chart} height={200} money={(v) => v.toFixed(3)} />
          <p className="small muted">
            Green: CoinGecko's daily {l.symbol} price divided by its SOL price. Dashed blue: today's backing traced back at {pc(traceApy)} a year.
            {quality && quality.off > 0
              ? ` CoinGecko strayed more than ${STRAY * 100}% from it on ${quality.off} of ${quality.days} days; those days are left out of the yields above.`
              : ' CoinGecko stayed within 3% of it every day.'}
          </p>
        </div>
      )}
      {l.pools && l.pools.length > 0 && (
        <p className="small muted pools" onClick={(e) => e.stopPropagation()}>
          Deepest pools on GeckoTerminal: {l.pools.map((p, i) => (
            <span key={p.address}>{i ? '; ' : ''}<a href={`https://www.geckoterminal.com/solana/pools/${p.address}`} target="_blank" rel="noreferrer">{p.name}</a> ${Math.round((p.liq ?? 0) / 1000).toLocaleString('en-US')}k</span>
          ))}
        </p>
      )}
    </div>
  );
}
