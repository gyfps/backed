import { useEffect, useMemo, useState } from 'react';
import { loadHistory, loadRates, loadSnapshot, type History, type Lst, type Rates, type Snapshot } from './lib/data';
import { bestYield, cleanHistory, STRAY, epochHoursLeft, mispriced, ranks, realized, share, STALE_BPS, withdrawBps } from './lib/insight';
import { ago, usdShort } from './lib/format';
import { BackingChart, YieldRows } from './ui/BackingChart';
import { Detail } from './ui/Detail';
import { WalletPanel } from './ui/Wallet';
import { Logo } from './ui/Logo';

type SortKey = 'tvl' | 'yield' | 'year' | 'gap' | 'exit' | 'fee';

const pc = (x: number | null | undefined, d = 2) => (x == null || !isFinite(x) ? '—' : `${(x * 100).toFixed(d)}%`);
const solFmt = (x: number) =>
  x >= 1e6 ? `${(x / 1e6).toFixed(2)}M` : x >= 1e4 ? `${Math.round(x / 1e3)}k` : x >= 1e3 ? `${(x / 1e3).toFixed(1)}k` : x.toFixed(0);

export default function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [rawHist, setHist] = useState<History>({ updated: '', ratio: {} });
  const [rates, setRates] = useState<Rates>({ updated: '', series: {} });
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<string | null>(() => new URLSearchParams(location.hash.slice(1)).get('t'));
  const [sort, setSort] = useState<SortKey>('tvl');
  const [all, setAll] = useState(false);

  useEffect(() => {
    loadSnapshot().then(setSnap).catch((e) => setErr(String(e.message ?? e)));
    loadHistory().then(setHist);
    loadRates().then(setRates);
  }, []);
  useEffect(() => {
    const on = () => setOpen(new URLSearchParams(location.hash.slice(1)).get('t'));
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);

  // A shared link (#t=JitoSOL) opens that token's detail once the snapshot is in.
  const [linked] = useState(open);
  useEffect(() => {
    if (!snap || !linked) return;
    const l = snap.lsts.find((x) => x.symbol === linked);
    if (l) requestAnimationFrame(() => document.getElementById(`row-${l.mint}`)?.scrollIntoView({ block: 'start' }));
  }, [snap, linked]);

  const pick = (l: Lst | null) => {
    history.replaceState(null, '', l ? `#t=${encodeURIComponent(l.symbol)}` : location.pathname + location.search);
    setOpen(l?.symbol ?? null);
    if (l) requestAnimationFrame(() => document.getElementById(`row-${l.mint}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };

  // CoinGecko days that stray from the backing are set aside before any yield is read from them.
  const { hist, quality } = useMemo(() => (snap ? cleanHistory(snap, rawHist, rates) : { hist: rawHist, quality: {} }), [snap, rawHist, rates]);

  const view = useMemo(() => {
    if (!snap) return null;
    const epy = snap.epoch.epochsPerYear;
    const rows = snap.lsts.map((l) => ({ l, y: bestYield(l, rates, epy, hist), year: realized(hist.ratio[l.mint], 365) }));
    const withYield = rows.filter((r) => r.y && r.l.tvlSol > 50_000) as { l: Lst; y: { apy: number; label: string }; year: number | null }[];
    const apys = withYield.map((r) => r.y.apy).sort((a, b) => a - b);
    const q = (f: number) => apys[Math.min(apys.length - 1, Math.floor(f * apys.length))];
    const spike = [...withYield].sort((a, b) => b.y.apy - a.y.apy)[0];
    const exits = snap.lsts.filter((l) => l.tvlSol > 300_000 && l.exit?.['100']).map((l) => ({ l, bps: l.exit!['100']!.bps })).sort((a, b) => a.bps - b.bps);
    const qs = Object.entries(quality).map(([mint, q]) => ({ l: snap.lsts.find((x) => x.mint === mint)!, ...q })).filter((x) => x.l && x.days > 300);
    const strayed = { off: qs.reduce((a, x) => a + x.off, 0), days: qs.reduce((a, x) => a + x.days, 0), tokens: qs.length,
      top: qs.filter((x) => x.off > 0).sort((a, b) => b.l.tvlSol - a.l.tvlSol)[0] };
    return { rows, withYield, apys, q, spike, exits, strayed, mis: mispriced(snap), sh: share(snap), hours: epochHoursLeft(snap) };
  }, [snap, hist, rates, quality]);

  if (err) return <main className="page"><Masthead /><p className="lede">The snapshot did not load ({err}). Reload in a minute.</p></main>;
  if (!snap || !view) return <main className="page"><Masthead /><p className="lede muted">Reading the latest snapshot…</p></main>;

  const { rows, withYield, apys, q, spike, exits, strayed, mis, sh, hours } = view;
  const years = rows.filter((r) => r.year != null && r.l.tvlSol > 300_000).sort((a, b) => a.year! - b.year!) as { l: Lst; year: number }[];
  const base = snap.network.nativeApy;
  const top = snap.lsts[0];
  const chartRows = snap.lsts.filter((l) => l.tvlSol >= 20_000).slice(0, 24);

  const sorted = [...rows].sort((a, b) => {
    const k = (r: typeof a): number => {
      switch (sort) {
        case 'yield': return -(r.y?.apy ?? -1);
        case 'year': return -(r.year ?? -1);
        case 'gap': return -Math.abs(r.l.cg?.gapBps ?? 0);
        case 'exit': return r.l.exit?.['100']?.bps ?? 1e9;
        case 'fee': return r.l.fees?.epoch ?? 1;
        default: return -r.l.tvlSol;
      }
    };
    return k(a) - k(b);
  });
  const shown = all ? sorted : sorted.filter((r, i) => i < 20 || r.l.symbol === open);
  const th = (key: SortKey, label: string, cls = 'num') => (
    <th className={cls} aria-sort={sort === key ? 'descending' : undefined}>
      <button className={sort === key ? 'sort on' : 'sort'} onClick={() => setSort(key)}>{label}</button>
    </th>
  );

  return (
    <main className="page">
      <Masthead updated={snap.updated} epoch={snap.epoch.epoch} hours={hours} />

      <header className="hero">
        {mis ? (
          <h1>
            CoinGecko prices {words(mis.groups[0].lsts.length)} Solana staking {mis.groups[0].lsts.length === 1 ? 'token' : 'tokens'} as
            if SOL {mis.groups[0].impliedSolUsd > snap.sol.usd ? 'still cost' : 'cost'} ${mis.groups[0].impliedSolUsd.toFixed(0)}.
          </h1>
        ) : (
          <h1>{words(snap.lsts.length, true)} Solana staking tokens, and what each one is really worth.</h1>
        )}
        <p className="lede">
          Liquid staking tokens hold {solFmt(sh.total)} SOL, {pc(sh.top3Share, 0)} of it in {list(snap.lsts.slice(0, 3).map((l) => l.symbol))}.
          Each one is a claim on a stake pool, so its true
          value sits in an account on chain, not on a price chart. Every hour this page reads those accounts for{' '}
          {snap.lsts.length} tokens and sets them against CoinGecko's price and what a sale on Jupiter actually returns.
        </p>
      </header>

      <section className="findings" aria-label="This hour's findings">
        {mis && (() => {
          const g = mis.groups[0];
          const rest = mis.groups.slice(1);
          const worst = [...mis.lsts].sort((a, b) => (b.cg!.mc || 0) - (a.cg!.mc || 0))[0];
          const rk = ranks(snap, worst);
          const maxSale = Math.max(...g.lsts.map((l) => l.exit?.['10']?.bps ?? 0));
          return (
            <p>
              <strong>{list(g.lsts.map((l) => l.symbol))}</strong> sell on Jupiter within {pc(maxSale / 1e4, 1)} of their backing,
              yet CoinGecko quotes {g.lsts.length === 1 ? 'it' : 'them'} {pc(Math.abs(g.gapBps) / 1e4, 0)} {g.gapBps > 0 ? 'higher' : 'lower'}.
              The USD prices only add up at SOL = ${g.impliedSolUsd.toFixed(2)}, against ${snap.sol.usd.toFixed(2)} today.
              {rest.length > 0 && <> {list(rest.map((r) => list(r.lsts.map((l) => l.symbol))))} {rest.length === 1 && rest[0].lsts.length === 1 ? 'is' : 'are'} off the same way, at
              SOL = {list(rest.map((r) => `$${r.impliedSolUsd.toFixed(2)}`))}.</>}{' '}
              Their listed market caps total {usdShort(mis.reportedMc)}; the SOL behind them is worth {usdShort(mis.backedMc)}.
              {rk.byMc > 0 && rk.byMc < rk.byBacking && <> {worst.symbol} ranks {ordinal(rk.byMc)} among liquid staked SOL by CoinGecko market cap and {ordinal(rk.byBacking)} by the SOL behind it.</>}
            </p>
          );
        })()}
        {apys.length > 3 && (
          <p>
            Half the pools over 50,000 SOL paid <strong>{pc(q(0.25))} to {pc(q(0.75))}</strong> a year last epoch, after fees.
            Issuance alone pays {pc(base)} before validator commission (median {snap.network.commissionMedian ?? '—'}%) and the pool's
            cut, which runs from {pc(Math.min(...withYield.filter((r) => r.l.fees).map((r) => r.l.fees!.epoch)), 0)} to{' '}
            {pc(Math.max(...withYield.filter((r) => r.l.fees).map((r) => r.l.fees!.epoch)), 0)} of rewards; MEV tips win some of it back.
            {spike && spike.y.apy > q(0.75) * 1.4 && <> {spike.l.symbol} paid {pc(spike.y.apy)}, a one-epoch spike.</>}
            {years.length > 2 && <> Over the last year, CoinGecko's prices say holders made from {pc(years[0].year)} ({years[0].l.symbol})
              to {pc(years[years.length - 1].year)} ({years[years.length - 1].l.symbol}) in SOL.</>}
          </p>
        )}
        {exits.length > 1 && (
          <p>
            Selling 100 SOL worth of {exits[0].l.symbol} back to SOL costs <strong>{pc(Math.max(0, exits[0].bps) / 1e4)}</strong>.
            For {exits[exits.length - 1].l.symbol}, the {largest(snap.lsts.indexOf(exits[exits.length - 1].l) + 1)} pool, it costs{' '}
            <strong>{pc(exits[exits.length - 1].bps / 1e4)}</strong>. Withdrawing through the pool instead costs its fee
            ({pc((withdrawBps(top) ?? 0) / 1e4, 1)} for {top.symbol}) and waits {hours < 1 ? 'under an hour' : `about ${Math.round(hours)} hours`} for this epoch to end.
          </p>
        )}
        {strayed.tokens > 2 && strayed.top && (
          <p>
            CoinGecko's price history needs the same care. Checked day by day against the backing, the daily price of{' '}
            {strayed.top.l.symbol}, the {largest(snap.lsts.indexOf(strayed.top.l) + 1)} token, was more than {STRAY * 100}% off on{' '}
            <strong>{strayed.top.off} of the last {strayed.top.days} days</strong>; across the {strayed.tokens} most-held tokens,{' '}
            {pc(strayed.off / strayed.days, 0)} of days. Those days are left out of every yield on this page.
          </p>
        )}
      </section>

      <section className="block" id="backing">
        <h2>What one token is backed by</h2>
        <p className="say">
          SOL per token, on one scale. <Key c="chain" /> on-chain backing, read from the pool account. <Key c="gecko" /> CoinGecko's
          USD price divided by SOL's. <Key c="sale" /> what selling 100 SOL worth on Jupiter returns. A red line means
          CoinGecko disagrees with the chain by more than {STALE_BPS / 100}%. Select a row for its detail.
        </p>
        <div className="scroll-x"><BackingChart lsts={chartRows} onPick={pick} /></div>
      </section>

      {withYield.length > 2 && (
        <section className="block" id="yield">
          <h2>What they pay</h2>
          <p className="say">
            Annual yield of each pool holding over 300,000 SOL, from the growth of its backing between epochs, after the pool's fee.
            The dashed line is what new issuance pays a staker; the solid line is the same after the median validator commission.
            Pools right of it are adding MEV tips or charging less; pools left of it are keeping more.
          </p>
          <div className="scroll-x">
            <YieldRows items={withYield.filter((r) => r.l.tvlSol > 300_000).map((r) => ({ l: r.l, apy: r.y.apy, label: r.y.label }))}
              base={base} commission={snap.network.commissionMedian ?? 5} onPick={pick} />
          </div>
        </section>
      )}

      <section className="block" id="table">
        <h2>Every token</h2>
        <div className="scroll-x">
          <table className="league">
            <thead>
              <tr>
                <th className="left">Token</th>
                {th('tvl', 'Pool size')}
                <th className="num">Backing</th>
                {th('yield', 'Yield')}
                {th('year', '1-year')}
                {th('fee', 'Fee')}
                {th('gap', 'CoinGecko vs chain')}
                {th('exit', 'Sell 100 SOL')}
              </tr>
            </thead>
            <tbody>
              {shown.map(({ l, y, year }) => {
                const isOpen = open === l.symbol;
                const off = mis?.lsts.includes(l);
                const ex = l.exit?.['100'];
                return (
                  <FragmentRow key={l.mint}>
                    <tr id={`row-${l.mint}`} className={isOpen ? 'open' : ''} onClick={() => pick(isOpen ? null : l)}>
                      <td className="left">
                        <button className="tok" aria-expanded={isOpen}>
                          {l.cg?.image || l.logo ? <img src={l.cg?.image || l.logo} alt="" width={22} height={22} loading="lazy"
                            onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} /> : <span className="blank" />}
                          <span><b>{l.symbol}</b><small>{l.name}</small></span>
                        </button>
                      </td>
                      <td className="num">{solFmt(l.tvlSol)} SOL</td>
                      <td className="num">{l.backing.toFixed(4)}</td>
                      <td className="num" title={y?.label}>{pc(y?.apy)}</td>
                      <td className="num">{pc(year)}</td>
                      <td className="num">{l.fees ? pc(l.fees.epoch, 1) : '—'}</td>
                      <td className={`num${off ? ' bad' : ''}`}>{l.cg ? signed(l.cg.gapBps) : <span className="muted">not listed</span>}</td>
                      <td className="num">{ex ? (100 * (1 - ex.bps / 1e4)).toFixed(2) : <span className="muted">no route</span>}</td>
                    </tr>
                    {isOpen && (
                      <tr className="detail-row"><td colSpan={8}><Detail l={l} snap={snap} hist={hist} raw={rawHist} quality={quality[l.mint]} rates={rates} onClose={() => pick(null)} /></td></tr>
                    )}
                  </FragmentRow>
                );
              })}
            </tbody>
          </table>
        </div>
        {!all && sorted.length > 20 && <button className="more" onClick={() => setAll(true)}>Show all {sorted.length} tokens</button>}
        <p className="fine">
          Yield: growth of the backing over the last epoch (or over every epoch recorded, once there are three), annualized at{' '}
          {snap.epoch.epochsPerYear.toFixed(0)} epochs a year. 1-year: change of CoinGecko's token/SOL price over 365 days, shown only
          where that price agrees with the chain. Fee: the pool's cut of staking rewards. Sell 100 SOL: SOL received on Jupiter for
          tokens backed by 100 SOL.
        </p>
      </section>

      <WalletPanel snap={snap} rates={rates} hist={hist} />

      <section className="block method" id="method">
        <h2>How it is measured</h2>
        <p>
          <b>Backing.</b> Each token's pool account is read from Solana mainnet every hour: total lamports under management divided
          by tokens in circulation (SPL stake pools, Sanctum's single- and multi-validator pools), or the mSOL price field in
          Marinade's state account. Pool addresses come from Sanctum's public LST list. Any reader can recheck a figure from the
          detail panel, which reads the account again in the browser.
        </p>
        <p>
          <b>Yield.</b> Stake pools record their totals at the start of the previous epoch, so one read gives the growth over a full
          epoch; an epoch lasts about {(365.25 * 24 / snap.epoch.epochsPerYear).toFixed(0)} hours at the current slot time. The issuance
          line is the inflation rate times total supply over staked supply ({solFmt(snap.network.activeStake)} SOL across{' '}
          {snap.network.validators.toLocaleString('en-US')} validators).
        </p>
        <p>
          <b>Price check.</b> CoinGecko's USD price for the token divided by its USD price for SOL, against the backing. When the two
          disagree by a constant factor across several tokens, the factor is an old SOL price, which is what the implied SOL figure shows.
        </p>
        <p>
          <b>Exit.</b> Jupiter Ultra quotes for selling tokens worth 10, 100 and 1,000 SOL of backing into SOL, taken with the snapshot.
          The detail panel requests a fresh quote for any amount.
        </p>
      </section>

      <footer className="foot">
        <p>
          Data provided by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko</a> (prices, market caps,
          price history; on-chain pools via <a href="https://www.geckoterminal.com" target="_blank" rel="noreferrer">GeckoTerminal</a>),
          Solana mainnet (stake pool accounts), <a href="https://jup.ag" target="_blank" rel="noreferrer">Jupiter</a> (quotes and swaps)
          and the <a href="https://github.com/igneous-labs/sanctum-lst-list" target="_blank" rel="noreferrer">Sanctum LST list</a>.
        </p>
        <p>
          <a href="https://github.com/gyfps/backed" target="_blank" rel="noreferrer">Source on GitHub</a>. Not investment advice.
          Snapshot {ago(snap.updated)}, SOL ${snap.sol.usd.toFixed(2)}.
        </p>
      </footer>
    </main>
  );
}

function FragmentRow({ children }: { children: React.ReactNode }) { return <>{children}</>; }

function Masthead({ updated, epoch, hours }: { updated?: string; epoch?: number; hours?: number }) {
  return (
    <div className="masthead">
      <a className="wordmark" href="./" aria-label="Backed, home"><Logo height={30} /></a>
      {updated && (
        <p className="stamp">
          <span>Updated {ago(updated)}</span>
          <span>Epoch {epoch}{hours != null && `, ends in ${hours < 1 ? '<1' : Math.round(hours)} h`}</span>
        </p>
      )}
    </div>
  );
}

const Key = ({ c }: { c: 'chain' | 'gecko' | 'sale' }) => (
  <svg className="key" width="14" height="14" viewBox="0 0 14 14" aria-hidden>
    {c === 'sale' ? <line x1="7" x2="7" y1="1" y2="13" className="sale" /> : <circle cx="7" cy="7" r="5" className={c} />}
  </svg>
);

const signed = (bps: number) => `${bps > 0 ? '+' : bps < 0 ? '−' : ''}${Math.abs(bps / 100).toFixed(Math.abs(bps) >= 100 ? 0 : 2)}%`;
const largest = (n: number) => (n === 1 ? 'largest' : `${ordinal(n)}-largest`);
const list = (xs: string[]) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;
const words = (n: number, cap = false) => {
  const w = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] ?? String(n);
  return cap ? w[0].toUpperCase() + w.slice(1) : w;
};
