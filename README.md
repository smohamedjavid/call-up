# Call-Up

<!-- LEAD: fill these two lines before submitting
Live site: (link)
Video, 3 minutes: (link)
-->

![Now serving: the median Solana token waited 3.1 days between its first pool and its CoinGecko listing](docs/home.png)

| What goes with a short wait | What changes at the listing |
|---|---|
| ![Launchpad first pools were tracked sooner](docs/short-wait.png) | ![Volume is already falling when the listing arrives](docs/listing-effect.png) |

**Solana tokens waited a median of 3.1 days between their first pool and their CoinGecko listing (n = 63 tokens, listed 20 Nov to 14 Dec 2026).**

Entry for the CoinGecko x Superteam Long Tail hackathon, Analytics track. Data by CoinGecko API.

A Solana token starts trading the minute its first pool exists. It reaches CoinGecko's main site only when it is listed. Call-Up measures the gap from CoinGecko's own data, and turns it into a look-up that shows where any token stands and a founder check that sets an unlisted token against tokens on the day they were listed.

## The finding

The sample is the 63 Solana tokens among CoinGecko's 200 newest listings. Listing times are exact, to the second.

- **Median wait 3.1 days.** The middle half waited 1.1 to 13 days. One in ten waited about 20 hours or less, one in ten about 38 days or more, the longest 315 days. 11 of 63 waited under a day, 40 under a week, 8 over 30 days.
- **Left out of the 63:** 8 tokens with 200 or more pools, whose first pool cannot be pinned down (counted at their shortest possible wait, the median would be at least 3.3 days), and 1 that also exists on other chains.
- **None of the 63 was listed before its first known pool.**
- **One clear difference, in a longer and rougher sample.** Of 771 older tokens with approximate dates, first pools on launchpads were tracked sooner: a median of about 2.5 days against 5.4. It is not adjusted for anything. In the exact cohort, exchange, launchpad, early volume and liquidity showed no clear difference.
- **No pop at the listing.** The median token's volume was already falling into the listing: the day after it was 0.48 of the listing day, and 20 of 28 tokens with three full days either side traded less after than before. This is what happened around listings, not what listing did.
- **The waiting room.** 163 tokens that trade heavily and had no coin id were saved on 14 Dec 2026. Collapsing look-alikes and leaving out drained or implausible rows leaves 26 rows. The scorecard checks the saved list against later listings; its numbers are on the page and in `public/data/scorecard.json`.

Nothing here describes CoinGecko's criteria, fees or review times. Those are CoinGecko's. See [CoinGecko's own listing guide](https://support.coingecko.com/hc/en-us/articles/7291312302617-How-to-list-new-cryptocurrencies-on-CoinGecko).

A token with 200 or more pools (Bonk, dogwifhat) has no wait on the page. GeckoTerminal returns at most 200 pools, so its first pool cannot be pinned down, and Call-Up says that instead of guessing.

## Try it in 90 seconds

```
npm run dev          # http://localhost:8803, no install and no key needed
```

1. The top is the finding and every token as a ticket on a time axis. Hover or focus a ticket (arrow keys move between them).
2. Under "Look up a token" press an example (Drift is listed and well known, the others are a long-tail token and an unlisted one), or paste a Solana address, or type a name. The examples work without a key: they are saved look-ups, dated on the page.
3. "Make share card" saves a PNG, "Copy link" reopens the same token.
4. Scroll: the longer view, what goes with a short wait, what changes at the listing, the waiting room, the scorecard. "Methods" says how every number is made.

A look-up of a token outside the study needs a CoinGecko key on the server. Without one the page says so in plain words and everything saved still works.

## What is and is not on Solana

On Solana:

- The subject is Solana tokens: their mint addresses and their pools (Raydium, PumpSwap, pump.fun, Meteora, Orca and others), with the time each pool was created, read through GeckoTerminal's on-chain endpoints.
- For any token you look up, `api/mint.js` reads its mint account from a public Solana RPC (`getAccountInfo`, jsonParsed, one method on one address; set `SOLANA_RPC_URL` to use your own). The founder check starts with it: whether the mint authority is revoked or still active, whether a freeze authority exists, decimals, supply and token program. The study read the same for all 226 cohort and waiting-room tokens as they stood at the study date. All have the mint authority revoked and no freeze authority, so that is the norm among tokens that trade heavily or were listed.

Not on Solana:

- The page sends no transaction and holds no wallet.
- The saved waiting-room list has a sha-256 fingerprint in the repository. That fingerprint is not published on chain, and nothing is committed to a Solana program.
- Listing times and coin ids come from CoinGecko, not from the chain.

## CoinGecko endpoints used

| Endpoint | Used for |
| --- | --- |
| `/coins/list/new` | The exact listing time (`activated_at`) of the 200 newest coins: the exact cohort |
| `/coins/list?include_platform=true` | Joins coins to Solana mint addresses; flags coins on several chains |
| `/onchain/networks/solana/tokens/{address}` | Is it listed (`coingecko_coin_id`), liquidity, FDV, volume |
| `/onchain/networks/solana/tokens/{address}/info` | Website, socials, description, image: the public-information check |
| `/onchain/networks/solana/tokens/{address}/pools` | Every pool (all pages): the first pool, pool count, exchange |
| `/onchain/networks/solana/pools/{pool}/ohlcv/{day,hour}` | Volume before listing, early volume, the listing effect |
| `/onchain/networks/solana/tokens/multi/{addresses}` | Listed or not, for the waiting room and the scorecard |
| `/onchain/networks/solana/trending_pools`, `/pools`, `/new_pools` | Where waiting-room tokens come from |
| `/onchain/search/pools` | Look-up by name |
| `/coins/{id}/market_chart/range` | First tracked day, for the approximate long view and older tokens |

The key is only ever sent from the server (the study and `api/cg.js`). It is not in the page, the data files or the repository.

## Run it

```
npm run dev                         # page and proxy on http://localhost:8803
npm test                            # 104 tests, node --test, no dependencies
export COINGECKO_API_KEY=...        # or put it in .env (see .env.example); needed for live look-ups
npm run study                       # rebuilds public/data/ from the API (cache in study/.cache)
npm run score                       # scores saved waiting-room lists against later listings; rewrites only scorecard.json
npm run compare                     # rebuilds the group comparisons from the saved data, no key needed
npm run mints                       # re-reads mint and freeze authorities from the Solana RPC, no CoinGecko key
npm run spotcheck                   # re-derives ten tokens from the raw responses and compares
```

The page, the proxy, the study and the tests use Node built-ins only. `@fontsource` packages are dev dependencies used once to copy the four woff2 files in `public/fonts/` (Barlow 400 and 600, Barlow Condensed 600 and 800). `npm install` is only needed to refresh them.

Study options: `--refresh` ignores the cache, `--skip-long` keeps the saved long view. A cold run is about 4,000 calls and takes around 15 minutes; a cached rerun is a few hundred. Run it again on another day and the scorecard scores the earlier waiting room. A saved list in `public/data/waiting-room/` is never rewritten.

Deploy to Vercel as is: `public/` is served statically, `api/cg.js` is a serverless function (`export default async function handler(req, res)`), and `COINGECKO_API_KEY` is set as an environment variable. The proxy is GET only, allows seven exact path patterns (plus `api/mint.js` for the chain read) with checked parameters, caches in memory and with `Cache-Control: s-maxage`, limits each connection to 90 requests a minute, and turns upstream failures into short JSON errors.

## Checks

- The first point of a coin's CoinGecko chart is the start of the UTC listing day for 61 of the 63 exact tokens (the other two, the newest listings, are within minutes). That is why the long view is good to about a day.
- For all 63, GeckoTerminal's `coingecko_coin_id` equals the id the join found.
- Spot check (`npm run spotcheck`): Split, Lean Directory, Mint Desk, DexData.org, HUSS, Zolana, bopzop, Make Better Generation, Shiitake and Charlie Unicorn AI, from 0.6 to 315 days, re-derived from the raw pool responses. All ten match. It re-reads the same API, so it checks the arithmetic and the earliest-pool logic, not CoinGecko's data.

## Limits

- The exact cohort is the 200 newest listings, about 24 days. 63 tokens is a small sample, which is why counts and spread are shown everywhere.
- GeckoTerminal may not have a token's true first pool, and some tokens show only their post-launchpad pool, so a wait can be too short.
- Tokens can be listed before or without a Solana pool; those cannot be measured. Tokens with more than 200 pools cannot have their first pool established.
- Liquidity and pool counts for listed tokens are read at the study date, not on the day of listing. GeckoTerminal does not keep reserve history.
- The long view is approximate (about a day) and its early quarters lack pool coverage.
- The listing effect has no comparison group and is not causal. Group comparisons are not adjusted for anything.
- The waiting room does not say why a token has no coin id. It is not a recommendation. Look-alikes share one row, and tickets with liquidity under $100 or a 24-hour volume above 100 times their liquidity are left out (see Methods).
- The page was run in headless Chrome at 1280 and 390 px wide and its code is tested against a stand-in DOM. Other browsers are unchecked.
- Durations use one rule: whole hours under a day, days to one decimal under ten days, whole days after. A percentile is written "about 20 hours or less".

Data by CoinGecko API.
