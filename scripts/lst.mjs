// Hourly snapshot of every Solana liquid staking token: what backs it (read from its stake pool
// account on mainnet), what CoinGecko says it is worth, what a sale actually fetches on Jupiter.
// Writes data/lsts.json and appends one point per epoch to data/rates.json.

import { CG, GT, JUP, get, rpc, readJson, writeJson, round, median, sleep } from './lib.mjs';
import { parseSplPool, parseMarinade, parseLstList, epochApy, MARINADE_STATE } from './stake.mjs';

const LIST = 'https://raw.githubusercontent.com/igneous-labs/sanctum-lst-list/master/sanctum-lst-list.toml';
const SOL = 'So11111111111111111111111111111111111111112';
const MIN_TVL_SOL = 1000;          // smaller pools are listed in the count, not in the table
const EXIT_SIZES = [10, 100, 1000]; // SOL worth of the token sold back to SOL
const b64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));

// 1. The list of LSTs and where their pools live.
const list = parseLstList(await (await fetch(LIST)).text());
console.log(`${list.length} LSTs in the Sanctum list`);

// 2. The network: epoch length in real time, inflation, how much SOL is staked.
const epoch = await rpc('getEpochInfo', []);
const perf = await rpc('getRecentPerformanceSamples', [60]);
const slotSec = perf.reduce((a, p) => a + p.samplePeriodSecs, 0) / perf.reduce((a, p) => a + p.numSlots, 0);
const epochsPerYear = (365.25 * 86400) / (epoch.slotsInEpoch * slotSec);
const inflation = await rpc('getInflationRate', []);
const votes = await rpc('getVoteAccounts', [{ keepUnstakedDelinquents: false }]);
const activeStake = [...votes.current, ...votes.delinquent].reduce((a, v) => a + v.activatedStake, 0) / 1e9;
const validators = votes.current.length;
const commissionMedian = median(votes.current.filter((v) => v.activatedStake > 1e9 * 1e3).map((v) => v.commission));

// 3. Every pool account, in batches.
const readable = list.filter((l) => l.pool?.pool || l.pool?.program === 'Marinade');
const addrs = readable.map((l) => (l.pool.program === 'Marinade' ? MARINADE_STATE : l.pool.pool));
const mints = readable.map((l) => l.mint);
const accounts = [], mintInfo = [];
for (let i = 0; i < addrs.length; i += 100) {
  accounts.push(...(await rpc('getMultipleAccounts', [addrs.slice(i, i + 100), { encoding: 'base64' }])).value);
  mintInfo.push(...(await rpc('getMultipleAccounts', [mints.slice(i, i + 100), { encoding: 'jsonParsed' }])).value);
}
const lsts = [];
readable.forEach((l, i) => {
  const acc = accounts[i];
  if (!acc) return;
  let p;
  try { p = l.pool.program === 'Marinade' ? parseMarinade(b64(acc.data[0])) : parseSplPool(b64(acc.data[0])); }
  catch (e) { console.warn(`  ${l.symbol}: ${e.message}`); return; }
  const tokSupply = Number(mintInfo[i]?.data?.parsed?.info?.supply ?? 0) / 10 ** l.decimals;
  if (!p.rate || !tokSupply) return;
  lsts.push({
    mint: l.mint, symbol: l.symbol, name: l.name, logo: l.logo_uri, decimals: l.decimals,
    program: l.pool.program, pool: l.pool.program === 'Marinade' ? MARINADE_STATE : l.pool.pool,
    validator: l.pool.vote_account ?? null,
    backing: round(p.rate, 10), lastBacking: round(p.lastRate, 10),
    epochApy: round(epochApy(p.rate, p.lastRate, epochsPerYear), 6),
    updatedEpoch: p.lastUpdateEpoch ?? epoch.epoch,
    supply: round(tokSupply, 8), tvlSol: round(tokSupply * p.rate, 8),
    fees: p.fees ? Object.fromEntries(Object.entries(p.fees).map(([k, v]) => [k, round(v, 6)])) : null,
  });
});
lsts.sort((a, b) => b.tvlSol - a.tvlSol);
const big = lsts.filter((l) => l.tvlSol >= MIN_TVL_SOL);
console.log(`${lsts.length} pools read, ${big.length} with ≥ ${MIN_TVL_SOL} SOL`);

// 4. CoinGecko: which of them it lists, and its prices.
const coins = await get(`${CG}/coins/list?include_platform=true`);
const byMint = {};
for (const c of coins) { const m = c.platforms?.solana; if (m) (byMint[m] ??= []).push(c.id); }
const ids = [...new Set(big.flatMap((l) => byMint[l.mint] ?? []))];
const markets = {};
for (let i = 0; i < ids.length; i += 250) {
  for (const m of await get(`${CG}/coins/markets?vs_currency=usd&ids=${ids.slice(i, i + 250).join(',')}&per_page=250`)) markets[m.id] = m;
}
const solM = (await get(`${CG}/coins/markets?vs_currency=usd&ids=solana`))[0];
const solUsd = solM.current_price;
// Every staker shares new issuance pro rata, so staking alone (before commission and MEV tips) earns
// inflation × total supply ÷ staked supply. Total supply comes from CoinGecko, stake from the chain.
const nativeApy = (inflation.validator * solM.total_supply) / activeStake;
console.log(`epoch ${epoch.epoch}, ${epochsPerYear.toFixed(1)} epochs/yr, ${(activeStake / 1e6).toFixed(1)}M SOL staked, issuance yield ${(nativeApy * 100).toFixed(2)}%`);
for (const l of big) {
  // Several ids can share a mint (old listings); the one with the most volume speaks for it.
  const m = (byMint[l.mint] ?? []).map((id) => markets[id]).filter(Boolean).sort((a, b) => (b.total_volume ?? 0) - (a.total_volume ?? 0))[0];
  if (!m || !(m.current_price > 0)) { l.cg = null; continue; }
  l.cg = {
    id: m.id, usd: m.current_price, mc: m.market_cap, vol: m.total_volume, ch24: m.price_change_percentage_24h,
    updated: m.last_updated, image: m.image,
    // What CoinGecko's price says one token is worth in SOL, against what backs it on chain.
    sol: round(m.current_price / solUsd, 8),
    gapBps: round((m.current_price / solUsd / l.backing - 1) * 1e4, 5),
    // The SOL price at which CoinGecko's number would be right: a stale conversion shows up here.
    impliedSolUsd: round(m.current_price / l.backing, 6),
  };
}
console.log(`${big.filter((l) => l.cg).length} of ${big.length} listed on CoinGecko`);

// 5. Pools on GeckoTerminal (CoinGecko's on-chain data): where each token trades and how deep.
const listed = big.filter((l) => l.cg);
for (let i = 0; i < listed.length; i += 30) {
  const chunk = listed.slice(i, i + 30);
  try {
    const j = await get(`${GT}/networks/solana/tokens/multi/${chunk.map((l) => l.mint).join(',')}?include=top_pools`);
    const pools = Object.fromEntries((j.included ?? []).map((p) => [p.id, p]));
    for (const t of j.data ?? []) {
      const l = chunk.find((x) => x.mint === t.attributes.address);
      if (!l) continue;
      const tops = (t.relationships?.top_pools?.data ?? []).map((r) => pools[r.id]).filter(Boolean);
      l.pools = tops.slice(0, 3).map((p) => ({ address: p.attributes.address, name: p.attributes.name, dex: p.relationships?.dex?.data?.id, liq: round(Number(p.attributes.reserve_in_usd), 6), vol24: round(Number(p.attributes.volume_usd?.h24), 6) }));
    }
  } catch (e) { console.warn('  pools', e.message); }
  if (GT.includes('geckoterminal')) await sleep(2500);
}

// 6. Jupiter: what selling it back to SOL actually fetches, at three sizes, against its backing.
async function quote(input, output, amount) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(`${JUP}/order?inputMint=${input}&outputMint=${output}&amount=${amount}`).catch(() => null);
    if (r?.ok) { const j = await r.json(); return j.outAmount ? { out: Number(j.outAmount), router: j.router, swapType: j.swapType } : null; }
    if (r && r.status !== 429 && r.status < 500) return null;
    await sleep(3000 * (i + 1));
  }
  return null;
}
for (const l of big) {
  l.exit = {};
  for (const sol of EXIT_SIZES) {
    if (sol * 2 > l.tvlSol) continue; // not a size this pool could ever take
    const raw = Math.floor((sol / l.backing) * 10 ** l.decimals);
    const q = await quote(l.mint, SOL, raw);
    await sleep(1100);
    // Discount: SOL received against SOL backing the tokens sold. Positive = you get less.
    l.exit[sol] = q ? { bps: round((1 - q.out / 1e9 / sol) * 1e4, 5), router: q.router } : null;
  }
  const q = await quote(SOL, l.mint, 100e9);
  await sleep(1100);
  l.entry = q ? { bps: round((1 - (q.out / 10 ** l.decimals) * l.backing / 100) * 1e4, 5), router: q.router } : null;
}

const now = new Date().toISOString();
await writeJson('data/lsts.json', {
  updated: now,
  epoch: { epoch: epoch.epoch, slotIndex: epoch.slotIndex, slotsInEpoch: epoch.slotsInEpoch, slotSec: round(slotSec, 6), epochsPerYear: round(epochsPerYear, 6) },
  network: { inflation: round(inflation.validator, 6), totalSupply: round(solM.total_supply, 9), activeStake: round(activeStake, 9), validators, commissionMedian, nativeApy: round(nativeApy, 6) },
  sol: { usd: solUsd, ch24: solM.price_change_percentage_24h, image: solM.image },
  count: { listed: list.length, read: lsts.length },
  lsts: big,
  small: lsts.filter((l) => l.tvlSol < MIN_TVL_SOL).map((l) => ({ symbol: l.symbol, tvlSol: round(l.tvlSol, 4) })),
});

// 7. One backing point per epoch per token, to measure yield over more than one epoch.
const R = await readJson('data/rates.json', { series: {} });
for (const l of big) {
  const s = (R.series[l.mint] ??= []);
  if (!s.length || s.at(-1)[0] < l.updatedEpoch) s.push([l.updatedEpoch, l.backing, Math.floor(Date.now() / 1000)]);
  R.series[l.mint] = s.slice(-400);
}
R.updated = now;
await writeJson('data/rates.json', R);
console.log('done');
