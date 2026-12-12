// Reading a stake pool account from the browser, so anyone can check a backing figure themselves.

import { parseMarinade, parseSplPool, MARINADE_STATE } from '../../../scripts/stake.mjs';

const RPCS = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'];

export interface Reading { rate: number; slot: number; account: string; endpoint: string }

export async function readBacking(account: string): Promise<Reading> {
  let last: unknown;
  for (const url of RPCS) {
    try {
      const r = await fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [account, { encoding: 'base64', commitment: 'confirmed' }] }),
      });
      const j = await r.json();
      const data = j?.result?.value?.data?.[0];
      if (!data) throw new Error(j?.error?.message ?? 'account not found');
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const p = account === MARINADE_STATE ? parseMarinade(bytes) : parseSplPool(bytes);
      if (!p.rate) throw new Error('empty pool');
      return { rate: p.rate, slot: j.result.context.slot, account, endpoint: new URL(url).host };
    } catch (e) { last = e; }
  }
  throw last instanceof Error ? last : new Error('RPC unavailable');
}
