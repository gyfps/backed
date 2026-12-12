import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { epochApy, parseLstList, parseSplPool } from '../../../scripts/stake.mjs';

// Real pool accounts read from mainnet on 12 Dec 2026, epoch 1112.
const pool = (name: string) => new Uint8Array(Buffer.from(readFileSync(new URL(`./fixtures/${name}-pool.b64`, import.meta.url), 'utf8'), 'base64'));

describe('SPL stake pool accounts', () => {
  it('reads Jito: backing, last epoch, fees', () => {
    const p = parseSplPool(pool('jito'));
    expect(p.rate).toBeCloseTo(1.316346, 6);
    expect(p.lastRate).toBeCloseTo(1.316159, 6);
    expect(p.lastUpdateEpoch).toBe(1112);
    expect(p.fees?.epoch).toBe(0.04);
    expect(p.fees?.solWithdrawal).toBe(0.001);
  });
  it('reads a Sanctum single-validator pool the same way', () => {
    const p = parseSplPool(pool('dsol'));
    expect(p.rate).toBeCloseTo(1.229404, 6);
    expect(p.fees?.epoch).toBe(0.025);
  });
  it('turns one epoch of growth into an annual yield', () => {
    const p = parseSplPool(pool('jito'));
    expect(epochApy(p.rate, p.lastRate, 340.7)).toBeCloseTo(0.0498, 3);
    expect(epochApy(1, 1.01, 340)).toBeNull(); // a falling rate is a loss event, not a yield
  });
  it('refuses accounts that are not stake pools', () => {
    expect(() => parseSplPool(new Uint8Array(611))).toThrow(/not a stake pool/);
  });
});

describe('Sanctum LST list', () => {
  it('reads entries and their pool tables', () => {
    const l = parseLstList(`[[sanctum_lst_list]]
mint = "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn"
name = "Jito Staked SOL"
symbol = "JitoSOL"
decimals = 9
[sanctum_lst_list.pool]
program = "Spl"
pool = "Jito4APyf642JPZPx3hGc6WWJ8zPKtRbRs4P815Awbb"
[[sanctum_lst_list]]
mint = "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So"
symbol = "mSOL"
name = "Marinade staked SOL"
decimals = 9
[sanctum_lst_list.pool]
program = "Marinade"`);
    expect(l).toHaveLength(2);
    expect(l[0]).toMatchObject({ symbol: 'JitoSOL', decimals: 9, pool: { program: 'Spl', pool: 'Jito4APyf642JPZPx3hGc6WWJ8zPKtRbRs4P815Awbb' } });
    expect(l[1].pool.program).toBe('Marinade');
  });
});
