// A year of daily CoinGecko prices for the most-held LSTs, as SOL per token (LST price ÷ SOL price
// on the same day). Its slope is the yield holders actually got, as priced by the market.
// Refreshed once a day. Writes data/history.json.

import { CG, get, readJson, writeJson, round } from './lib.mjs';

const prev = await readJson('data/history.json', null);
if (prev && Date.now() - Date.parse(prev.updated) < 20 * 3600_000 && !process.env.FULL_HISTORY) {
  console.log('history is fresh'); process.exit(0);
}
const L = await readJson('data/lsts.json', null);
if (!L) throw new Error('run lst.mjs first');

// The 16 biggest listed tokens whose CoinGecko price agrees with their backing (within 3%):
// a stale or mis-converted price would make the slope meaningless.
const picks = L.lsts.filter((l) => l.cg && Math.abs(l.cg.gapBps) < 300).slice(0, 16);
const day = (ms) => Math.floor(ms / 86_400_000) * 86_400;
const t0 = Date.now();
const series = async (id) => {
  const j = await get(`${CG}/coins/${id}/market_chart?vs_currency=usd&days=365&interval=daily`, { tries: 3 });
  return new Map((j.prices ?? []).filter(([, p]) => p > 0).map(([t, p]) => [day(t), p]));
};
const sol = await series('solana');
// Keep yesterday's series for any token this run does not reach.
const out = { updated: new Date().toISOString(), ratio: { ...(prev?.ratio ?? {}) } };
for (const l of picks) {
  if (Date.now() - t0 > 12 * 60_000) { console.warn('  time budget spent; keeping the rest for tomorrow'); break; }
  try {
    const s = await series(l.cg.id);
    out.ratio[l.mint] = [...s].filter(([d]) => sol.has(d)).map(([d, p]) => [d, round(p / sol.get(d), 7)]).sort((a, b) => a[0] - b[0]);
    console.log(`  ${l.symbol}: ${out.ratio[l.mint].length} days`);
  } catch (e) { console.warn(`  ${l.symbol}: ${e.message}`); }
}
await writeJson('data/history.json', out);
