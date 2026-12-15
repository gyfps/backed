<h1><img src="docs/logo.svg" alt="backed" height="56"></h1>

**What every Solana liquid staking token is backed by, really pays, and costs to leave.**

Live: **https://gyfps.github.io/backed/** · Demo video (2:33): https://x.com/edklwdjagio/status/2131788476349616166 · Track: CoinGecko × Superteam Long Tail, Analytics, Data & Media

A liquid staking token (JitoSOL, mSOL, JupSOL, dSOL and 60 more) is a claim on a stake pool. Its true value is not on a
price chart: it sits in an account on Solana, as SOL under management divided by tokens in circulation. Every hour
Backed reads those accounts for every LST in Sanctum's list, sets them against CoinGecko's price and against what a sale
on Jupiter actually returns, and writes up what it finds.

![Findings](docs/1-findings.png)

## What it found (12 December 2026)

- **CoinGecko prices dfdvSOL, dSOL and bonkSOL as if SOL still cost $104.86.** All three sell on Jupiter within 0.3%
  of their backing, but CoinGecko quotes them 81% higher; divide each USD price by its on-chain backing and you get the
  same old SOL price, three times. Their listed market caps total about $528M; the SOL behind them is worth about $255M.
  dSOL ranks 3rd among liquid staked SOL by CoinGecko market cap and 6th by the SOL behind it. hyloSOL is off the same
  way, at SOL = $50.99.
- **Half the pools over 50,000 SOL paid 4.91% to 5.45% a year last epoch, after fees.** New issuance alone pays 5.42%
  before validator commission (median 5%) and the pool's cut (0% to 20% of rewards). Over the last year, CoinGecko's
  prices say holders made from 4.51% (hSOL) to 6.15% (PSOL) in SOL.
- **CoinGecko's price history needs the same care.** Checked day by day against the backing traced back through the
  year, JitoSOL's daily CoinGecko price was more than 3% off on 152 of the last 365 days (for weeks in June it sat at
  exactly 1 SOL); across the 14 most-held tokens, 13% of days. Those days are left out of every yield on the page.
- **Leaving costs 0.05% in PSOL and 0.65% in BNSOL**, the second-largest pool, for 100 SOL worth sold on Jupiter;
  withdrawing through the pool costs its fee (0.1% for JitoSOL) and waits for the epoch to end.
- **JitoSOL, BNSOL and JupSOL hold 52%** of the 45.4M liquid-staked SOL; 178 more tokens hold under 1,000 SOL each.

The page rewrites these sentences from each new snapshot, so the numbers above will have moved by the time you read this.

## For judges: 60 seconds

1. Open https://gyfps.github.io/backed/. The headline and the four findings are generated from the latest snapshot.
2. **What one token is backed by**: blue dot = on-chain backing, green ring = CoinGecko price in SOL, black tick = what
   selling 100 SOL worth on Jupiter returns. Where they agree you see a dot inside a ring; where CoinGecko is stale you
   see a red line.
3. Click any row. The detail panel has a paragraph you can copy and share, a year of CoinGecko price history,
   **Read pool account** (fetches and parses the pool account in your browser, so you do not have to trust the snapshot)
   and a live Jupiter exit quote for any size.
4. **Your staking, at its backing**: connect a wallet or paste any address. Holdings are valued at their backing; if a
   better-paying, liquid pool exists, it shows the swap cost against the yield gain and the break-even in days, and a
   connected wallet can make the switch in one signature through Jupiter Ultra.

![Backing chart](docs/2-backing.png)

## How it meets the judging criteria

| Criterion | In Backed |
|---|---|
| Usefulness | Answers what a holder of any of 64 liquid staking tokens actually owns, earns and would get on the way out, and finds where the market's numbers are wrong (CoinGecko pricing three LSTs as if SOL still cost about $105, 152 stale days in a year of JitoSOL history). A wallet's stake is valued at its backing, with the switch to a better pool priced and one signature away. |
| CoinGecko data at work | CoinGecko's price for every LST, set against the backing read on chain and a real Jupiter exit; a year of CoinGecko history checked day by day against the backing traced back through the year, with the bad days named and left out of every yield. |
| Execution | Live page; the data job reads every pool every hour in GitHub Actions and the findings are rewritten from each snapshot; any pool account can be re-read and parsed in the browser instead of trusting the snapshot. |
| Solana integration | The backing is Solana state: stake pool accounts (SPL stake pool, Sanctum, Marinade) parsed directly, epochs from the chain, exits quoted and swaps signed through Jupiter. |
| Design and demo | One chart shows backing, CoinGecko price and exit price for every token at once; findings written as sentences that can be copied and shared; 2:33 demo linked above. |

## How CoinGecko's API is used

| Endpoint | What for |
| --- | --- |
| `/coins/list?include_platform=true` | Map each LST mint to its CoinGecko id (several old listings can share a mint; the most traded wins) |
| `/coins/markets?ids=…` | USD price, market cap, volume, 24 h change and image for every listed LST and for SOL; SOL's total supply for the issuance yield |
| `/coins/{id}/market_chart?days=365` | A year of daily prices for each LST and for SOL, turned into a token/SOL ratio and checked day by day against the backing traced back through the year: days more than 3% off are counted (a data-quality figure per token) and dropped; the rest gives the yield holders actually got (90-day and 1-year figures, detail chart) |
| GeckoTerminal `/networks/solana/tokens/multi/{mints}?include=top_pools` (CoinGecko's on-chain API) | Where each token trades and how deep its pools are |

CoinGecko is also what the main finding is about: dividing its USD price by its SOL price and by the on-chain backing
gives the SOL price its quote implies. When several tokens imply the same stale SOL price, the feed, not the market, is
out of date. The page only calls a quote stale when Jupiter's sale price agrees with the chain.

The data job runs on the keyless public API; set `COINGECKO_API_KEY` (Demo or Pro, detected automatically) for higher limits.

## How Solana is used

- **Stake pool accounts, read and parsed directly.** `scripts/stake.mjs` decodes SPL stake pool accounts (also Sanctum's
  single- and multi-validator pools) byte by byte: total lamports, pool token supply, the same two figures as of the
  previous epoch, epoch fee and withdrawal fees. Marinade's state account gives mSOL's price. The parser is tested on
  real mainnet account bytes (`web/src/lib/stake.test.ts`).
- **Yield from the chain itself**: one read gives the growth of the backing over the last full epoch; the job stores a
  reading per epoch (`data/rates.json`), and the page switches to the multi-epoch figure once three epochs are recorded.
- **Network context**: epoch progress and real slot time (`getEpochInfo`, `getRecentPerformanceSamples`), inflation
  (`getInflationRate`) and stake across validators (`getVoteAccounts`) for the issuance-only yield.
- **In the browser**: "Read pool account" fetches the account from a public RPC and parses it with the same code.
- **Jupiter Ultra**: exit and entry quotes for every token at three sizes, live quotes in the page, wallet holdings,
  and a one-signature swap between LSTs for a connected Wallet Standard wallet (Phantom, Solflare, Backpack…).

![Token detail](docs/3-detail.png)

![Wallet](docs/4-wallet.png)

## How the numbers are made

| Figure | Definition |
| --- | --- |
| Backing | Pool lamports ÷ pool token supply, read from the pool account (mSOL: Marinade's `msol_price` / 2³²) |
| Yield | (backing ÷ previous-epoch backing) ^ epochs per year − 1, after the pool's fee; epochs per year from the measured slot time |
| 1-year, 90 days | Change of CoinGecko's token/SOL price ratio, annualized, after dropping days more than 3% from the traced-back backing |
| Days off | Days on which CoinGecko's token/SOL ratio was more than 3% from today's backing ÷ (1 + yield)^(years back) |
| CoinGecko vs chain | (CoinGecko USD price ÷ SOL USD price) ÷ backing − 1 |
| Implied SOL price | CoinGecko USD price ÷ backing |
| Sell 100 SOL | SOL Jupiter returns for tokens backed by 100 SOL |
| Issuance yield | inflation rate × total supply ÷ active stake |
| Break-even | swap cost ÷ (yield difference × amount), in days |

Pools under 1,000 SOL are counted but not tabled. A pool that skipped its epoch update shows no growth; that is treated
as missing data, not a 0% yield.

## Run it

```sh
git clone https://github.com/gyfps/backed && cd backed
cp .env.example .env          # optional: COINGECKO_API_KEY, SOLANA_RPC_URL
node scripts/lst.mjs          # snapshot → data/lsts.json, data/rates.json (Node 22, no dependencies)
node scripts/history.mjs      # a year of CoinGecko prices → data/history.json

cd web && npm ci
npm test                      # parser on real account bytes, yield and price-check arithmetic
npm run dev                   # http://localhost:5173 (reads ../data through ?local, or the committed data)
```

`.github/workflows/data.yml` runs the snapshot every hour (and lines up its own next run, since GitHub's schedule lags on
new repositories); `web.yml` deploys the page to GitHub Pages; `e2e.yml` builds, tests and drives the live page in
Chromium (chart, table, detail, on-chain read, Jupiter quote, wallet, phone layout) and publishes screenshots to the
`e2e` branch. The page reads the data files straight from this repository, so every hour shows up without a redeploy.

```
scripts/
  stake.mjs      stake pool and Marinade account parsers, Sanctum list reader
  lst.mjs        hourly snapshot: pools, network, CoinGecko, GeckoTerminal, Jupiter
  history.mjs    daily: a year of CoinGecko LST/SOL ratios
web/src/
  lib/insight.ts every number a sentence uses (tested)
  lib/chain.ts   in-browser pool read
  ui/            backing and yield charts, token detail, wallet
```

## Attribution

Prices, market caps and price history: **[CoinGecko](https://www.coingecko.com/en/api)**. Pools:
[GeckoTerminal](https://www.geckoterminal.com). Stake pool accounts: Solana mainnet. Quotes and swaps:
[Jupiter](https://jup.ag). Pool addresses: [Sanctum LST list](https://github.com/igneous-labs/sanctum-lst-list).

Built for the CoinGecko × Superteam Long Tail hackathon, from 12 December 2026. MIT licensed. Not investment advice.
