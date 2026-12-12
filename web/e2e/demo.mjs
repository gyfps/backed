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

const MARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-21 -1434 6258 1459"><g transform="scale(1,-1)"><path d="M386 728V286Q386 226 408.5 181.5Q431 137 474.5 112.5Q518 88 581 88Q652 88 702.5 126.0Q753 164 780.0 242.5Q807 321 807 440Q807 547 777.5 618.5Q748 690 693.5 725.5Q639 761 564 761Q521 761 478.5 754.0Q436 747 398 733Q392 730 386 728Z" fill="#2445b5"/><path d="M297 56 176 -18 106 -4 140 219V1186Q125 1203 102.5 1219.5Q80 1236 49.0 1253.5Q18 1271 -21 1288V1335L365 1434H402L386 1230V822Q397 828 409 834Q461 860 507.0 877.5Q553 895 594.5 904.0Q636 913 674 913Q803 913 890.5 860.0Q978 807 1022.5 711.0Q1067 615 1067 488Q1067 365 1027.5 269.5Q988 174 919.0 108.5Q850 43 760.5 9.0Q671 -25 572 -25Q514 -25 461.5 -14.0Q409 -3 358 22Q328 36 297 56Z M386 728V286Q386 226 408.5 181.5Q431 137 474.5 112.5Q518 88 581 88Q652 88 702.5 126.0Q753 164 780.0 242.5Q807 321 807 440Q807 547 777.5 618.5Q748 690 693.5 725.5Q639 761 564 761Q521 761 478.5 754.0Q436 747 398 733Q392 730 386 728Z M1712 549V648Q1712 718 1676.5 757.0Q1641 796 1559 796Q1525 796 1490 790Q1474 787 1460 783Q1458 768 1455 755Q1448 721 1439.5 698.0Q1431 675 1420 661Q1404 639 1375.5 628.0Q1347 617 1312 617Q1268 617 1244.5 634.5Q1221 652 1221 680Q1221 719 1257.0 759.0Q1293 799 1355.0 833.0Q1417 867 1495.5 888.0Q1574 909 1659 909Q1771 909 1836.5 875.5Q1902 842 1929.5 781.0Q1957 720 1957 636V193Q1957 165 1965.5 146.5Q1974 128 1990.0 119.0Q2006 110 2030 110Q2050 110 2074.0 116.5Q2098 123 2122 137V70Q2073 26 2016.0 1.5Q1959 -23 1909 -23Q1845 -23 1803.5 2.5Q1762 28 1742 77Q1725 117 1720 169Q1703 115 1673 76Q1635 26 1581.0 1.0Q1527 -24 1462 -24Q1348 -24 1278.0 35.0Q1208 94 1208 211Q1208 269 1231.5 317.0Q1255 365 1316.0 407.0Q1377 449 1487 487Q1578 518 1712 549Z M1712 456Q1650 442 1607 427Q1543 404 1509.0 379.0Q1475 354 1462.0 325.5Q1449 297 1449 263Q1449 197 1481.5 165.5Q1514 134 1569 134Q1609 134 1641.5 153.5Q1674 173 1693.0 205.0Q1712 237 1712 275Z M2717 913Q2817 913 2876.5 892.0Q2936 871 2962.5 838.5Q2989 806 2989 770Q2989 735 2973.0 708.0Q2957 681 2929.5 666.0Q2902 651 2869 651Q2840 651 2813.5 666.5Q2787 682 2762.0 705.0Q2737 728 2713.0 751.0Q2689 774 2664.5 789.5Q2640 805 2615 805Q2562 805 2517.5 776.0Q2473 747 2445.5 685.5Q2418 624 2418 526Q2418 404 2455.0 321.5Q2492 239 2561.5 197.0Q2631 155 2728 155Q2792 155 2849.5 173.5Q2907 192 2965 232L2991 176Q2928 107 2866.5 62.5Q2805 18 2742.5 -3.0Q2680 -24 2615 -24Q2485 -24 2388.0 33.0Q2291 90 2238.0 191.0Q2185 292 2185 422Q2185 525 2220.5 614.5Q2256 704 2323.5 771.0Q2391 838 2490.5 875.5Q2590 913 2717 913Z M3452 97 3581 50V0H3072V50L3207 99V1186Q3192 1203 3169.5 1219.5Q3147 1236 3116.0 1253.5Q3085 1271 3046 1288V1335L3433 1434H3469L3452 1230V549H3577L3842 795L3714 835V889H4133V835L3997 794L3738 569L4096 99L4210 49V0H3735V49L3815 87L3546 438H3452Z M4654 913Q4773 913 4855.0 864.0Q4937 815 4983.0 720.5Q5029 626 5039 490H4443Q4445 385 4483 311Q4522 233 4595.5 193.5Q4669 154 4770 154Q4815 154 4855.5 162.0Q4896 170 4935.0 187.0Q4974 204 5013 230L5039 175Q4980 113 4919.0 68.5Q4858 24 4792.0 0.0Q4726 -24 4653 -24Q4520 -24 4420.0 34.0Q4320 92 4264.5 195.0Q4209 298 4209 431Q4209 566 4261.5 675.5Q4314 785 4413.5 849.0Q4513 913 4654 913Z M4447 583 4795 597Q4789 654 4776 695Q4757 752 4722.0 780.5Q4687 809 4635 809Q4578 809 4534.5 778.0Q4491 747 4467 680Q4453 639 4447 583Z M5865 94Q5822 67 5789 48Q5738 19 5699.5 3.0Q5661 -13 5629.5 -18.5Q5598 -24 5565 -24Q5437 -24 5349.5 29.5Q5262 83 5218.0 179.0Q5174 275 5174 401Q5174 524 5215.0 619.0Q5256 714 5327.5 779.5Q5399 845 5490.5 879.0Q5582 913 5682 913Q5737 913 5787 905Q5820 900 5855 890V1203Q5841 1219 5818.5 1234.0Q5796 1249 5767.5 1263.5Q5739 1278 5707 1292V1338L6081 1434H6116L6101 1229V177Q6111 167 6127.0 155.5Q6143 144 6162.0 133.0Q6181 122 6200.0 113.5Q6219 105 6237 99V59L5921 -22H5889Z M5855 612Q5855 697 5808.5 750.0Q5762 803 5668 803Q5594 803 5541.0 765.0Q5488 727 5460.5 650.5Q5433 574 5433 458Q5433 347 5463.0 273.5Q5493 200 5547.5 164.0Q5602 128 5677 128Q5736 128 5795 145Q5825 154 5855 168Z" fill="#19212b"/></g></svg>';
const OVERLAY = `
  .demo-ring{outline:3px solid #2445b5 !important;outline-offset:6px;border-radius:2px}
  #demo-card{position:fixed;inset:0;z-index:100000;background:#fff;display:flex;flex-direction:column;justify-content:center;padding:0 110px;color:#19212b}
  #demo-card .m{line-height:0;padding-bottom:22px;border-bottom:2px solid #19212b;margin-bottom:44px} #demo-card .m svg{height:44px;width:auto}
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
await card(`<div class="m">${MARK}</div><h1>What every Solana liquid staking token is backed by, really pays, and costs to leave.</h1><p>Solana mainnet, CoinGecko and Jupiter, read every hour</p>`);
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
await card(`<div class="m">${MARK}</div><h1>gyfps.github.io/backed</h1><p>Data: CoinGecko API, Solana mainnet, Jupiter. Open source: github.com/gyfps/backed</p>`);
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
