// A wallet's liquid staking, valued at its backing: what it holds, what it earns, and whether moving
// to a better-paying pool pays back its swap cost. Any address can be looked at; a connected wallet
// can make the switch in one signature through Jupiter Ultra.

import { useEffect, useMemo, useState } from 'react';
import type { Wallet as StdWallet } from '@wallet-standard/base';
import type { History, Lst, Rates, Snapshot } from '../lib/data';
import { bestYield, comparable, realized, switchMath, type Switch } from '../lib/insight';
import { execute, holdings, order, type Holdings, type Order } from '../lib/jupiter';
import { bytesToB64, b64ToBytes, connect, disconnect, onWallets, signAll, type Connected } from '../lib/wallet';

const pc = (x: number | null | undefined, d = 2) => (x == null || !isFinite(x) ? '—' : `${(x * 100).toFixed(d)}%`);
const sol = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: x >= 100 ? 1 : 4 });
const isAddress = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);

export function WalletPanel({ snap, rates, hist }: { snap: Snapshot; rates: Rates; hist: History }) {
  const [wallets, setWallets] = useState<StdWallet[]>([]);
  const [conn, setConn] = useState<Connected | null>(null);
  const [addr, setAddr] = useState(() => new URLSearchParams(location.search).get('address') ?? '');
  const [got, setGot] = useState<{ owner: string; h?: Holdings; err?: string } | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => onWallets(setWallets), []);

  const owner = conn?.address ?? (isAddress(addr.trim()) ? addr.trim() : '');
  useEffect(() => {
    if (!owner) return;
    let live = true;
    holdings(owner).then((h) => live && setGot({ owner, h })).catch((e) => live && setGot({ owner, err: e.message }));
    return () => { live = false; };
  }, [owner]);
  const h = owner && got?.owner === owner ? got.h ?? null : null;
  const busy = !!owner && got?.owner !== owner;
  const loadErr = owner && got?.owner === owner ? got.err : '';

  const epy = snap.epoch.epochsPerYear;
  const held = useMemo(() => {
    if (!h) return [];
    return snap.lsts
      .filter((l) => h.tokens[l.mint]?.ui * l.backing >= 0.001)
      .map((l) => {
        const amount = h.tokens[l.mint].ui;
        const y = bestYield(l, rates, epy, hist);
        return { l, amount, raw: h.tokens[l.mint].raw, sol: amount * l.backing, apy: y?.apy ?? null };
      })
      .sort((a, b) => b.sol - a.sol);
  }, [h, snap, rates, epy, hist]);

  // The switch target: the best-paying pool that is large and cheap to trade in and out of, ranked
  // on a year of realized yield where there is one (one lucky epoch is not a reason to move).
  const target = useMemo(() => {
    const ok = snap.lsts
      .filter((l) => l.tvlSol > 300_000 && (l.exit?.['100']?.bps ?? 1e9) < 30)
      .map((l) => ({ l, apy: realized(hist.ratio[l.mint], 365) ?? bestYield(l, rates, epy, hist)?.apy ?? null }))
      .filter((x) => x.apy != null) as { l: Lst; apy: number }[];
    const med = [...ok].sort((a, b) => a.apy - b.apy)[ok.length >> 1]?.apy ?? 0;
    return ok.filter((x) => x.apy < med * 1.35).sort((a, b) => b.apy - a.apy)[0] ?? null;
  }, [snap, rates, epy, hist]);
  const switchFrom = target ? held
    .filter((x) => x.l.mint !== target.l.mint && x.sol >= 0.5)
    .map((x) => ({ x, c: comparable(x.l, target.l, rates, epy, hist) }))
    .find((v) => v.c && v.c.b - v.c.a > 0.0015) as { x: (typeof held)[number]; c: NonNullable<ReturnType<typeof comparable>> } | undefined : undefined;

  const total = held.reduce((a, x) => a + x.sol, 0);
  const earn = held.reduce((a, x) => a + x.sol * (x.apy ?? 0), 0);

  return (
    <section className="block" id="wallet">
      <h2>Your staking, at its backing</h2>
      <p className="say">
        Connect a wallet or paste any Solana address. Tokens are valued at what backs them, not at a quoted price.
      </p>
      <div className="wallet-bar">
        {conn ? (
          <button className="ghost" onClick={() => { disconnect(conn); setConn(null); }}>Disconnect {conn.address.slice(0, 4)}…{conn.address.slice(-4)}</button>
        ) : wallets.length ? (
          wallets.map((w) => (
            <button key={w.name} onClick={async () => { try { setConn(await connect(w)); } catch (e) { setErr((e as Error).message); } }}>
              <img src={w.icon} alt="" width={18} height={18} /> Connect {w.name}
            </button>
          ))
        ) : (
          <span className="small muted">No Solana wallet found in this browser.</span>
        )}
        {!conn && (
          <input className="addr" placeholder="or paste an address" value={addr} spellCheck={false}
            onChange={(e) => setAddr(e.target.value)} aria-label="Solana address" />
        )}
      </div>
      {busy && <p className="small muted">Reading holdings…</p>}
      {(err || loadErr) && <p className="small bad">{err || loadErr}</p>}
      {h && !busy && (
        held.length ? (
          <>
            <table className="league holdings">
              <thead><tr><th className="left">Token</th><th className="num">Amount</th><th className="num">Backed by</th><th className="num">Yield</th><th className="num">Per year</th></tr></thead>
              <tbody>
                {held.map((x) => (
                  <tr key={x.l.mint}>
                    <td className="left"><b>{x.l.symbol}</b></td>
                    <td className="num">{sol(x.amount)}</td>
                    <td className="num">{sol(x.sol)} SOL</td>
                    <td className="num">{pc(x.apy)}</td>
                    <td className="num">{x.apy != null ? `${sol(x.sol * x.apy)} SOL` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="say">
              {sol(total)} SOL of liquid staking, earning about <b>{sol(earn)} SOL a year</b> at current yields
              {held.some((x) => x.apy == null) && ' (tokens without a measured yield are left out)'}.
              {h.sol > 0.05 && <> Another {sol(h.sol)} SOL sits unstaked and earns nothing.</>}
            </p>
            {target && switchFrom && (
              <SwitchBox key={switchFrom.x.l.mint} from={switchFrom.x.l} raw={switchFrom.x.raw} solValue={switchFrom.x.sol}
                apyFrom={switchFrom.c.a} to={target.l} apyTo={switchFrom.c.b} basis={switchFrom.c.label} conn={conn} />
            )}
          </>
        ) : (
          <p className="say">
            No liquid staking tokens in this wallet{h.sol > 0.05 && <>; {sol(h.sol)} SOL sits unstaked</>}.
            {target && <> The best-paying large pool right now is {target.l.symbol} at {pc(target.apy)}.</>}
          </p>
        )
      )}
    </section>
  );
}

function SwitchBox({ from, raw, solValue, apyFrom, to, apyTo, basis, conn }: {
  from: Lst; raw: bigint; solValue: number; apyFrom: number; to: Lst; apyTo: number; basis: string; conn: Connected | null;
}) {
  const [o, setO] = useState<Order | null>(null);
  const [m, setM] = useState<Switch | null>(null);
  const [state, setState] = useState<'idle' | 'quoting' | 'signing' | 'done' | 'error'>('quoting');
  const key = `${from.mint}:${to.mint}:${raw}:${conn?.address ?? ''}`;
  const [seen, setSeen] = useState(key);
  if (seen !== key) { setSeen(key); setState('quoting'); setM(null); setO(null); }
  const [msg, setMsg] = useState('');

  useEffect(() => {
    let live = true;
    order(from.mint, to.mint, raw, conn?.address).then((q) => {
      if (!live) return;
      const outSol = (Number(q.outAmount) / 10 ** to.decimals) * to.backing;
      setO(q);
      setM(switchMath(from, to, solValue, apyFrom, apyTo, (1 - outSol / solValue) * 1e4));
      setState('idle');
    }).catch((e) => { if (live) { setMsg(e.message); setState('error'); } });
    return () => { live = false; };
  }, [from, to, raw, conn, solValue, apyFrom, apyTo]);

  const go = async () => {
    if (!conn || !o?.transaction) return;
    setState('signing');
    try {
      const [signed] = await signAll(conn, [b64ToBytes(o.transaction)]);
      const r = await execute(bytesToB64(signed), o.requestId);
      if (r.status !== 'Success') throw new Error(r.error || 'The swap did not land');
      setMsg(r.signature ?? ''); setState('done');
    } catch (e) { setMsg((e as Error).message); setState('error'); }
  };

  return (
    <div className="switch">
      <h3>Move {from.symbol} to {to.symbol}?</h3>
      {m ? (
        <p>
          {to.symbol} paid {pc(apyTo)} against {pc(apyFrom)} for {from.symbol} {basis}: {sol(m.gainSolYear)} SOL more a year on {sol(solValue)} SOL.
          Swapping now costs {pc(Math.max(0, m.costBps) / 1e4)} of backing
          {m.breakEvenDays != null && <>, which the higher yield repays in <b>{m.breakEvenDays < 1 ? 'under a day' : `${Math.ceil(m.breakEvenDays)} days`}</b></>}.
          Past yield is a reading, not a promise.
        </p>
      ) : state === 'error' ? <p className="bad">{msg}</p> : <p className="muted">Asking Jupiter for a quote…</p>}
      {conn && m && state !== 'done' && (
        <button onClick={go} disabled={state === 'signing'}>{state === 'signing' ? 'Waiting for the wallet…' : `Swap to ${to.symbol}`}</button>
      )}
      {state === 'done' && <p>Done. <a href={`https://solscan.io/tx/${msg}`} target="_blank" rel="noreferrer">View the transaction</a></p>}
    </div>
  );
}
