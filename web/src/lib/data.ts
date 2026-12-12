// The hourly snapshot the data job commits (scripts/lst.mjs, scripts/history.mjs), and its loader.

export interface Fees { epoch: number; nextEpoch: number | null; stakeDeposit: number; stakeWithdrawal: number; solDeposit: number; solWithdrawal: number }
export interface Cg {
  id: string; usd: number; mc: number | null; vol: number | null; ch24: number | null; updated: string; image?: string;
  sol: number;            // CoinGecko price in SOL
  gapBps: number;         // that price against the on-chain backing, in basis points
  impliedSolUsd: number;  // the SOL price at which CoinGecko's USD price would be right
}
export interface Pool { address: string; name: string; dex?: string; liq: number | null; vol24: number | null }
export interface Quote { bps: number; router?: string }
export interface Lst {
  mint: string; symbol: string; name: string; logo?: string; decimals: number;
  program: string; pool: string; validator: string | null;
  backing: number; lastBacking: number | null; epochApy: number | null; updatedEpoch: number;
  supply: number; tvlSol: number; fees: Fees | null;
  cg: Cg | null;
  pools?: Pool[];
  exit?: Record<string, Quote | null>;
  entry?: Quote | null;
}
export interface Snapshot {
  updated: string;
  epoch: { epoch: number; slotIndex: number; slotsInEpoch: number; slotSec: number; epochsPerYear: number };
  network: { inflation: number; totalSupply: number; activeStake: number; validators: number; commissionMedian: number | null; nativeApy: number };
  sol: { usd: number; ch24: number | null; image?: string };
  count: { listed: number; read: number };
  lsts: Lst[];
  small: { symbol: string; tvlSol: number }[];
}
export interface History { updated: string; ratio: Record<string, [number, number][]> }
export interface Rates { updated: string; series: Record<string, [number, number, number][]> }

// Served from the repository, so the page always shows the latest committed hour without a redeploy.
const RAW = 'https://raw.githubusercontent.com/gyfps/backed/main/data';

async function getJson<T>(name: string): Promise<T> {
  const local = import.meta.env.DEV || new URLSearchParams(location.search).has('local');
  const url = local ? `./data/${name}` : `${RAW}/${name}?t=${Math.floor(Date.now() / 300_000)}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  return r.json() as Promise<T>;
}

export const loadSnapshot = () => getJson<Snapshot>('lsts.json');
export const loadHistory = () => getJson<History>('history.json').catch(() => ({ updated: '', ratio: {} }) as History);
export const loadRates = () => getJson<Rates>('rates.json').catch(() => ({ updated: '', series: {} }) as Rates);
