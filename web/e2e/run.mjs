// End-to-end run against the built site with live data: the committed snapshot, Jupiter quotes,
// a fresh pool-account read from a public Solana RPC, and a real wallet's holdings.
// A stand-in wallet registers through the Wallet Standard and connects as a real mainnet address.
// Screenshots (and the social card) go to e2e/out.
//
//   npx vite preview --port 4173 &  node e2e/run.mjs

import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const URL = process.env.URL || 'http://localhost:4173/';
const OWNER = process.env.DEMO_OWNER || '';
const out = 'e2e/out';
await mkdir(out, { recursive: true });

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2 });
if (OWNER) await ctx.addInitScript(standInWallet, OWNER);
const page = await ctx.newPage();
const log = [];
page.on('console', (m) => m.type() !== 'log' && log.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => log.push(`[pageerror] ${e.message}`));

let fail = false;
const step = async (name, fn) => {
  const t = Date.now();
  try { await fn(); log.push(`ok   ${name} (${Date.now() - t} ms)`); }
  catch (e) { fail = true; log.push(`FAIL ${name}: ${e.message}`); await page.screenshot({ path: `${out}/FAIL-${name}.png` }).catch(() => {}); }
};
const shot = (n, opts = {}) => page.screenshot({ path: `${out}/${n}.png`, ...opts });

{
  const og = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await og.goto(new globalThis.URL('./og.html', import.meta.url).href);
  await og.evaluate(() => document.fonts.ready);
  await og.waitForTimeout(500);
  await og.screenshot({ path: `${out}/og.png` });
  await og.close();
}

await step('loads the snapshot and writes the findings', async () => {
  await page.goto(URL);
  await page.locator('.findings p').first().waitFor({ timeout: 60_000 });
  await page.evaluate(() => document.fonts.ready);
  const h1 = await page.locator('h1').innerText();
  if (!/Solana staking tokens/.test(h1)) throw new Error(`headline: ${h1}`);
  await shot('1-findings');
});

await step('draws the backing chart', async () => {
  const rows = await page.locator('.backing-chart .row').count();
  if (rows < 10) throw new Error(`only ${rows} rows`);
  await page.locator('#backing').scrollIntoViewIfNeeded();
  await page.locator('#backing').screenshot({ path: `${out}/2-backing.png` });
});

await step('sorts the table by yield', async () => {
  await page.getByRole('button', { name: 'Yield', exact: true }).click();
  await page.locator('#table').scrollIntoViewIfNeeded();
});

await step('opens a token, rereads its pool on chain and prices an exit', async () => {
  await page.getByRole('button', { name: 'Pool size' }).click();
  await page.locator('.league tbody tr').first().click();
  await page.locator('.detail').waitFor();
  await page.getByRole('button', { name: 'Read pool account' }).click();
  await page.getByText(/at slot/).waitFor({ timeout: 30_000 });
  await page.locator('.tool .result', { hasText: 'Jupiter returns' }).waitFor({ timeout: 60_000 });
  await page.locator('.detail-chart, .detail').first().waitFor();
  await page.locator('.detail').scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.locator('#table').screenshot({ path: `${out}/3-detail.png` });
});

if (OWNER) {
  await step('values a real wallet at its backing', async () => {
    await page.getByRole('button', { name: /Connect Demo wallet/ }).click();
    await page.locator('#wallet table').waitFor({ timeout: 60_000 });
    await page.getByText(/Asking Jupiter for a quote/).waitFor({ state: 'detached', timeout: 60_000 }).catch(() => {});
    await page.locator('#wallet').scrollIntoViewIfNeeded();
    await page.locator('#wallet').screenshot({ path: `${out}/4-wallet.png` });
  });
}

await step('works on a phone', async () => {
  const m = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await m.goto(URL);
  await m.locator('.findings p').first().waitFor({ timeout: 60_000 });
  await m.evaluate(() => document.fonts.ready);
  await m.screenshot({ path: `${out}/5-phone.png` });
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (overflow > 1) throw new Error(`page scrolls sideways by ${overflow}px`);
  await m.close();
});

await writeFile(`${out}/log.txt`, log.join('\n') + '\n');
console.log(log.join('\n'));
await browser.close();
process.exit(fail ? 1 : 0);

function standInWallet(owner) {
  // Minimal Wallet Standard wallet: connects as `owner`, signs nothing.
  const account = { address: owner, publicKey: new Uint8Array(32), chains: ['solana:mainnet'], features: ['solana:signTransaction'] };
  const wallet = {
    version: '1.0.0', name: 'Demo wallet', chains: ['solana:mainnet'], accounts: [account],
    icon: 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" rx="2" fill="#5B6B82"/></svg>'),
    features: {
      'standard:connect': { version: '1.0.0', connect: async () => ({ accounts: [account] }) },
      'standard:events': { version: '1.0.0', on: () => () => {} },
      'solana:signTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy', 0], signTransaction: async () => { throw new Error('Demo wallet: declined'); } },
    },
  };
  const register = (cb) => cb.register(wallet);
  try { window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: register })); } catch { /* */ }
  window.addEventListener('wallet-standard:app-ready', (e) => register(e.detail));
}
