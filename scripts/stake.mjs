// Reading Solana liquid staking pools straight from their accounts. Pure functions, no network:
// the web tests run them on real account bytes (web/src/lib/stake.test.ts).

/**
 * An SPL stake pool account (the SPL program, Sanctum's single- and multi-validator forks share
 * the layout). Borsh, so fields after the first Option are found by walking the struct in order.
 * Returns SOL per pool token now and at the end of the previous epoch, and the pool's fees.
 */
export function parseSplPool(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 0;
  const u8 = () => bytes[o++];
  const u64 = () => { const v = dv.getBigUint64(o, true); o += 8; return Number(v); };
  const key = () => { o += 32; };
  const fee = () => { const d = u64(), n = u64(); return d ? n / d : 0; };
  const future = () => (u8() ? fee() : null); // FutureEpoch<Fee>: None, One(fee) or Two(fee)
  const optKey = () => { if (u8()) key(); };

  const accountType = u8();
  if (accountType !== 1) throw new Error(`not a stake pool account (type ${accountType})`);
  key(); key(); key();          // manager, staker, stake deposit authority
  u8();                         // withdraw bump seed
  key(); key(); key(); key(); key(); // validator list, reserve stake, pool mint, manager fee account, token program
  const totalLamports = u64();
  const poolTokenSupply = u64();
  const lastUpdateEpoch = u64();
  o += 8 + 8 + 32;              // lockup
  const epochFee = fee();
  const nextEpochFee = future();
  optKey(); optKey();           // preferred deposit / withdraw validators
  const stakeDepositFee = fee();
  const stakeWithdrawalFee = fee();
  future();                     // next stake withdrawal fee
  u8();                         // stake referral fee
  optKey();                     // sol deposit authority
  const solDepositFee = fee();
  u8();                         // sol referral fee
  optKey();                     // sol withdraw authority
  const solWithdrawalFee = fee();
  future();                     // next sol withdrawal fee
  const lastEpochPoolTokenSupply = u64();
  const lastEpochTotalLamports = u64();
  return {
    totalLamports, poolTokenSupply, lastUpdateEpoch,
    rate: poolTokenSupply ? totalLamports / poolTokenSupply : null,
    lastRate: lastEpochPoolTokenSupply ? lastEpochTotalLamports / lastEpochPoolTokenSupply : null,
    fees: { epoch: epochFee, nextEpoch: nextEpochFee, stakeDeposit: stakeDepositFee, stakeWithdrawal: stakeWithdrawalFee, solDeposit: solDepositFee, solWithdrawal: solWithdrawalFee },
  };
}

/** Marinade's state account keeps the SOL value of one mSOL as a 32.32 fixed-point number. */
export const MARINADE_STATE = '8szGkuLTAux9XMgZ2vtY39jVSowEcpBfFfD8hXSEqdGC';
export const MARINADE_PRICE_OFFSET = 512;
export function parseMarinade(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { rate: Number(dv.getBigUint64(MARINADE_PRICE_OFFSET, true)) / 2 ** 32 };
}

/** The Sanctum LST list is a flat TOML file; this reads just what we need. */
export function parseLstList(toml) {
  const out = [];
  let cur = null, inPool = false;
  for (const raw of toml.split('\n')) {
    const line = raw.trim();
    if (line === '[[sanctum_lst_list]]') { cur = { pool: {} }; out.push(cur); inPool = false; continue; }
    if (line === '[sanctum_lst_list.pool]') { inPool = true; continue; }
    const m = line.match(/^([a-z_]+)\s*=\s*(?:"([^"]*)"|(\d+))/);
    if (!m || !cur) continue;
    const v = m[2] ?? Number(m[3]);
    if (inPool) cur.pool[m[1]] = v; else cur[m[1]] = v;
  }
  return out;
}

/** Annual yield from one epoch's growth in SOL per token. */
export const epochApy = (rate, lastRate, epochsPerYear) =>
  rate && lastRate && rate >= lastRate ? Math.pow(rate / lastRate, epochsPerYear) - 1 : null;
