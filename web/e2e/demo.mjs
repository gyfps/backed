// Records the demo video against the built site with live data. Frames come from Chrome's
// screencast; captions are rendered into their own band below the page and assembled by
// e2e/assemble.sh. The stand-in wallet is a real mainnet address (read-only) and signs nothing.
//
//   npx vite preview --port 4173 &  node e2e/demo.mjs && sh e2e/assemble.sh

import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const SITE = process.env.URL || 'http://localhost:4173/';
const OWNER = process.env.DEMO_OWNER || '';
const out = 'e2e/demo';
await mkdir(`${out}/frames`, { recursive: true });

const W = 1280, H = 600; // frames come out at 1920×900; the caption band adds 180 px below
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1.5 });
if (OWNER) {
  await ctx.addInitScript((owner) => {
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
  }, OWNER);
}

const page = await ctx.newPage();
const log = [];
page.on('pageerror', (e) => log.push(`[pageerror] ${e.message}`));

const cdp = await ctx.newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', async ({ data, sessionId }) => {
  const i = frames.length;
  frames.push(Date.now() / 1000);
  writeFile(`${out}/frames/${String(i).padStart(5, '0')}.jpg`, Buffer.from(data, 'base64'));
  await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});

const OVERLAY = `
  .demo-ring{outline:3px solid #2445b5 !important;outline-offset:6px;border-radius:2px}
  #demo-card{position:fixed;inset:0;z-index:100000;background:#fff;display:flex;flex-direction:column;justify-content:center;padding:0 110px;color:#19212b}
  #demo-card .m{font:600 44px/1 'Newsreader',serif;letter-spacing:-.02em;padding-bottom:22px;border-bottom:2px solid #19212b;margin-bottom:44px}
  #demo-card h1{font:500 56px/1.06 'Newsreader',serif;letter-spacing:-.02em;margin:0 0 26px;max-width:15em}
  #demo-card p{font:400 23px/1.4 'Source Sans 3',sans-serif;color:#4b5562;margin:0}
`;
const captions = [];
const cap = async (html) => { captions.push([Date.now() / 1000, html ?? null]); };
const ring = (sel) => page.evaluate((s) => {
  document.querySelectorAll('.demo-ring').forEach((e) => e.classList.remove('demo-ring'));
  if (s) document.querySelector(s)?.classList.add('demo-ring');
}, sel);
const card = (html) => page.evaluate((h) => {
  let el = document.getElementById('demo-card');
  if (!h) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'demo-card'; document.body.appendChild(el); }
  el.innerHTML = h;
}, html);
const wait = (ms) => page.waitForTimeout(ms);
const scrollTo = (sel, block = 'start') => page.evaluate(([s, b]) => document.querySelector(s)?.scrollIntoView({ behavior: 'smooth', block: b }), [sel, block]);
const scrollBy = (y) => page.evaluate((dy) => window.scrollBy({ top: dy, behavior: 'smooth' }), y);
const text = (sel) => page.locator(sel).first().innerText().catch(() => '');

await page.goto(SITE);
await page.locator('.findings p').first().waitFor({ timeout: 60_000 });
await page.evaluate(() => document.fonts.ready);
await page.addStyleTag({ content: OVERLAY });
const h1 = await text('h1');
const stale = await page.locator('.backing-chart .row.off').count();
await card(`<div class="m">backed</div><h1>What every Solana liquid staking token is backed by, really pays, and costs to leave.</h1><p>Solana mainnet, CoinGecko and Jupiter, read every hour</p>`);
await wait(1500);

await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
const t0 = Date.now();
const mark = (name) => log.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${name}`);

mark('title');
await cap('Built for the CoinGecko × Superteam <b>Long Tail</b> hackathon: Analytics, Data &amp; Media');
await wait(4500); await card(null);

mark('idea');
await cap('An LST is a claim on a stake pool. Its real value is an <b>account on Solana</b>: SOL under management ÷ tokens. Not a price chart.');
await wait(7000);
await cap(`Every hour Backed reads that account for <b>every LST</b>, and sets it against CoinGecko's price and a real sale on Jupiter.`);
await wait(6500);

mark('headline');
await ring('.hero h1');
await cap(stale ? `This hour's lead finding, written by the page from the data: <b>${h1.replace(/\.$/, '')}</b>.` : 'The headline and findings are written from each new snapshot.');
await wait(7000);
await ring(null); await scrollTo('.findings', 'center'); await wait(900);
await ring('.findings p:nth-child(1)');
await cap('Those tokens sell on Jupiter <b>at their backing</b>, but CoinGecko quotes them far above it. Divide each quote by the backing: the same old SOL price, every time.');
await wait(9000);
await ring('.findings p:nth-child(2)');
await cap('Yield, measured on chain: the growth of each pool\'s backing over the last epoch, <b>after fees</b>, against what issuance alone pays.');
await wait(7000);
await ring('.findings p:nth-child(3)');
await cap('And the <b>cost of leaving</b>: what a sale on Jupiter returns, against withdrawing through the pool and waiting for the epoch.');
await wait(7000);

mark('chart');
await ring(null); await scrollTo('#backing'); await wait(1000);
await cap('One scale, three truths per token. <b>Blue</b>: backing on chain. <b>Green ring</b>: CoinGecko. <b>Tick</b>: a 100 SOL sale on Jupiter.');
await wait(7500);
await scrollBy(260); await wait(800);
await cap('Agreement looks like a dot in a ring. A <b>red line</b> is CoinGecko disagreeing with the chain.');
await wait(6500);

mark('yield');
await scrollTo('#yield'); await wait(1000);
await cap('What they pay, ranked. Dashed: issuance alone. Solid: after the median validator commission. Right of it: <b>MEV tips</b> or a smaller cut.');
await wait(8000);

mark('table');
await scrollTo('#table'); await wait(1000);
await cap('Every token, sortable: pool size, backing, yield, fee, CoinGecko vs chain, and what <b>100 SOL worth</b> sells for.');
await wait(4500);
await page.getByRole('button', { name: 'CoinGecko vs chain' }).click(); await wait(2500);
await page.getByRole('button', { name: 'Pool size' }).click(); await wait(800);

mark('detail');
const row = page.locator('.league tbody tr', { hasText: 'dSOL' }).first();
await (await row.count() ? row : page.locator('.league tbody tr').first()).click();
await page.locator('.detail').waitFor(); await wait(900);
await cap('Each token opens into a note you can <b>copy and share</b>, written from the numbers.');
await wait(6500);
await page.getByRole('button', { name: 'Read pool account' }).click();
await cap("Don't trust the snapshot: <b>Read pool account</b> fetches it from a public Solana RPC and parses the bytes in your browser.");
await page.getByText(/at slot/).waitFor({ timeout: 30_000 }).catch(() => {});
await ring('.tool'); await wait(6500); await ring(null);
await page.locator('.tool .result', { hasText: 'Jupiter returns' }).waitFor({ timeout: 60_000 }).catch(() => {});
const amt = page.getByLabel('SOL of backing to sell');
await amt.click(); await amt.fill(''); await amt.pressSequentially('5000', { delay: 140 });
await cap('Price an exit of any size, <b>live from Jupiter</b>, against the backing.');
await page.locator('.tool .result', { hasText: 'Jupiter returns' }).waitFor({ timeout: 60_000 }).catch(() => {});
await wait(5500);
await page.getByRole('button', { name: 'Close' }).click(); await wait(500);
const jito = page.locator('.league tbody tr', { hasText: 'JitoSOL' }).first();
if (await jito.count()) {
  await jito.click(); await page.locator('.detail').waitFor(); await wait(400);
  if (await page.locator('.detail-chart').count()) {
    await scrollTo('.detail-chart', 'center'); await wait(1000);
    const off = (await text('.detail-chart .small')).match(/on (\d+) of (\d+) days/);
    await ring('.detail-chart');
    await cap(off
      ? `CoinGecko's own history, checked against the chain: JitoSOL's daily price was <b>more than 3% off on ${off[1]} of ${off[2]} days</b>.`
      : "CoinGecko's own history, checked day by day against the chain.");
    await wait(7500);
    await cap('Those days are left out before any yield is computed. The <b>backing only rises</b>; a price that dives is the feed, not the token.');
    await wait(6500); await ring(null);
  }
}
await page.getByRole('button', { name: 'Close' }).click(); await wait(500);

mark('wallet');
if (OWNER) {
  await scrollTo('#wallet'); await wait(900);
  await page.getByRole('button', { name: /Connect Demo wallet/ }).click();
  await cap('Connect any Solana wallet, or paste an address. Here: a <b>real mainnet wallet</b>, read only.');
  await page.locator('#wallet table').waitFor({ timeout: 60_000 }).catch(() => {});
  await wait(4500);
  await page.getByText(/Asking Jupiter for a quote/).waitFor({ state: 'detached', timeout: 60_000 }).catch(() => {});
  if (await page.locator('.switch').count()) {
    await ring('.switch');
    await cap('Holdings valued at their backing. If a better-paying pool is worth the swap, it says <b>how many days</b> the extra yield takes to pay it back. One signature through Jupiter.');
    await wait(9000); await ring(null);
  } else {
    await cap('Holdings valued at their backing, with what they earn a year at current yields.');
    await wait(6000);
  }
}

mark('method');
await scrollTo('#method'); await wait(900);
await cap('Every figure is defined on the page. Data job, parser and arithmetic are open source and <b>tested on real account bytes</b>.');
await wait(6000);

mark('end');
await cap('Prices, market caps and history from the <b>CoinGecko API</b> · stake pools read from <b>Solana mainnet</b> · quotes and swaps through <b>Jupiter</b>');
await card(`<div class="m">backed</div><h1>gyfps.github.io/backed</h1><p>Data: CoinGecko API, Solana mainnet, Jupiter. Open source: github.com/gyfps/backed</p>`);
await wait(5500);
mark('done');

const stop = Date.now() / 1000;
await cdp.send('Page.stopScreencast');
await wait(300);
const lines = [];
for (let i = 0; i < frames.length; i++) {
  const d = (i + 1 < frames.length ? frames[i + 1] : stop) - frames[i];
  lines.push(`file 'frames/${String(i).padStart(5, '0')}.jpg'`, `duration ${Math.max(d, 0.001).toFixed(4)}`);
}
lines.push(`file 'frames/${String(frames.length - 1).padStart(5, '0')}.jpg'`);
await writeFile(`${out}/frames.txt`, lines.join('\n'));

await mkdir(`${out}/caps`, { recursive: true });
const band = await browser.newPage({ viewport: { width: 1920, height: 180 }, deviceScaleFactor: 1 });
await band.setContent(`<html><head><link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;600&display=block" rel="stylesheet"><style>
  html,body{margin:0;width:1920px;height:180px;background:#19212b;overflow:hidden}
  div{height:180px;display:flex;align-items:center;justify-content:center;padding:0 150px;box-sizing:border-box}
  span{display:block;text-align:center;color:#fff;font:400 38px/1.3 'Source Sans 3',sans-serif;text-wrap:balance}
  b{color:#9db4ff;font-weight:600}
</style></head><body><div><span id="c"></span></div></body></html>`);
await band.evaluate(() => document.fonts.ready);
const t0c = frames[0] ?? stop;
const capLines = [];
const before = captions.filter(([t]) => t < t0c).at(-1);
const timeline = [[t0c, before ? before[1] : null], ...captions.filter(([t]) => t >= t0c), [stop, null]];
for (let i = 0; i < timeline.length - 1; i++) {
  const [t, html] = timeline[i];
  const d = timeline[i + 1][0] - t;
  if (d <= 0) continue;
  await band.evaluate((h) => { document.getElementById('c').innerHTML = h ?? ''; }, html);
  const f = `caps/${String(i).padStart(3, '0')}.png`;
  await band.screenshot({ path: `${out}/${f}` });
  capLines.push(`file '${f}'`, `duration ${d.toFixed(4)}`);
}
capLines.push(capLines.at(-2));
await writeFile(`${out}/caps.txt`, capLines.join('\n'));
await writeFile(`${out}/log.txt`, log.join('\n'));
console.log(log.join('\n'));
await ctx.close(); await browser.close();
