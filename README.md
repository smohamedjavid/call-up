# Call-Up

How long does a Solana token wait between its first pool and its CoinGecko listing?

A Solana token starts trading the minute its first pool exists. It appears on CoinGecko's main site only once it is listed. Nobody had measured the gap between the two. Call-Up does, from CoinGecko's own data, and turns it into two tools: a look-up that shows where any token stands, and a founder check that sets an unlisted token against tokens on the day they were listed.

Entry for the CoinGecko x Superteam Long Tail hackathon, Analytics track. Data by CoinGecko API.

## The finding

From the 63 Solana tokens among CoinGecko's 200 newest listings (listed 21 Nov to 14 Dec 2026, to the second):

- **The median wait is 3.1 days.** The middle half waited 1.1 to 13.3 days, one in ten waited under 20 hours and one in ten over 38 days. The longest waited 315 days. 11 of 63 waited under a day, 40 of 63 under a week, 8 over 30 days.
- 72 of the 200 are on Solana. 63 were used. 8 have more than 200 pools, so their first pool cannot be pinned down (counted at their shortest possible wait, the median would be at least 3.3 days). 1 also exists on other chains and was left out.
- **0 of the 63 were listed before their first known pool** in the exact cohort. In the approximate long view, 56 of 827 kept tokens were, and they are counted apart.
- **No clear difference** in wait by exchange of the first pool, launchpad or not, early volume or liquidity inside the exact cohort (shuffle test, 15% to 45% of shuffles gave a spread as large). In the older, approximate sample of 771 tokens there is a clear difference: first pools on pump.fun and PumpSwap waited a median of about 2 days, on Raydium and Meteora DBC about 8 days, and launchpad launches 2.5 days against 5.4 days for other first pools. It is approximate and not adjusted for anything.
- **The listing itself shows no pop** in the median token. Volume was already falling into the listing (the day before it was 1.8 times the listing day, the day after 0.5 times) and price drifted down slowly (0.88 the day after, 0.81 three days after). Of 28 tokens with three full days either side, 20 traded less volume in the three days after than in the three before. This is what happened around listings, not what listing did.
- Tokens that trade heavily and have no coin id today: 163 are in the waiting room, written on 14 Dec 2026 UTC. The scorecard has one run, so it says that plainly and scores nothing yet.

Nothing here describes CoinGecko's criteria, fees or review times. Those are CoinGecko's. See [CoinGecko's own listing guide](https://support.coingecko.com/hc/en-us/articles/7291312302617-How-to-list-new-cryptocurrencies-on-CoinGecko).

## Who it is for

- A founder waiting for a listing: see how long others waited, and where your token's age, liquidity, volume, pool count and public information stand against tokens on the day they were listed. A comparison, not a score or a promise.
- A trader or analyst: see what happens to volume and price around a listing, token by token, with the count behind every point.
- Anyone curious about how CoinGecko's coin list grows, with every table downloadable as CSV.

## Try it in 90 seconds

```
npm run dev          # http://localhost:8803, no install needed
```

1. The top of the page is the finding and every token as a ticket on a time axis. Hover or focus a ticket (arrow keys move between them) to see its name and wait.
2. Under "Look up a token" press an example chip, or paste any Solana token address, or type a name. A listed token shows its first pool, its listing time and where it sits among its cohort. An unlisted token shows how long it has traded and the founder check.
3. Press "Make share card" for a PNG ("Bitcoin Cat waited 2 days 21 hours"), "Copy link" for a URL that reopens the same token. Back and forward work.
4. Scroll: the longer view, what goes with a short wait, what changes at the listing, the waiting room (press a ticket to look it up), and the scorecard.
5. "Methods" says how every number is made and every limit.

Live look-ups of tokens outside the study need a CoinGecko key on the server (see below). Without one, everything in the study still works and a live look-up says so in plain words.

## How CoinGecko data drives it

| Endpoint | Used for |
| --- | --- |
| `/coins/list/new` | The exact listing time (`activated_at`) of the 200 newest coins: the exact cohort |
| `/coins/list?include_platform=true` | Joins coins to Solana mint addresses; flags coins on several chains |
| `/onchain/networks/solana/tokens/{address}` | Is it listed (`coingecko_coin_id`), liquidity, FDV, volume |
| `/onchain/networks/solana/tokens/{address}/info` | Website, socials, description, image: the public-information check |
| `/onchain/networks/solana/tokens/{address}/pools` | Every pool (all pages): the first pool, pool count, exchange |
| `/onchain/networks/solana/pools/{pool}/ohlcv/{day,hour}` | Volume before listing, early volume, the listing effect |
| `/onchain/networks/solana/tokens/multi/{addresses}` | Listed or not, for the waiting room and scorecard |
| `/onchain/networks/solana/trending_pools`, `/pools`, `/new_pools` | Where waiting-room tokens come from |
| `/onchain/search/pools` | Look-up by name |
| `/coins/{id}/market_chart/range` | First tracked day, for the approximate long view and older tokens |

The key is only ever sent from the server (the study and `api/cg.js`). It is not in the page, the data files or the repository.

## How Solana is used

- **Pools.** The subject is Solana tokens: their mint addresses, their pools (Raydium, PumpSwap, pump.fun, Meteora, Orca and others) and the moment each pool was created on Solana, read through GeckoTerminal's on-chain endpoints.
- **The chain itself.** For any token you look up, `api/mint.js` reads its mint account from a public Solana RPC (`getAccountInfo`, jsonParsed, that one method on that one address; set `SOLANA_RPC_URL` to use your own endpoint). The ticket and the founder check say in plain words whether the mint authority is revoked or still active, whether a freeze authority exists, the decimals, the supply and the token program (Token-2022 extensions are named). The study reads the same for the 63 cohort tokens and the 163 waiting-room tokens: all 226 have the mint authority revoked and no freeze authority, so the founder check shows that as the norm among tokens that trade heavily or were listed. The cohort numbers are read at the study date and a revoked authority cannot be restored, so some may have been active on the listing day.
- **Saved queue.** The waiting room is saved as dated files with a sha-256 fingerprint of the list, so a later run can show it was not edited. The page sends no transactions and holds no wallet; publishing that fingerprint on Solana is a small follow-up that has not been done.

## Run it

```
npm run dev                         # page and proxy on http://localhost:8803
npm test                            # 69 tests, node --test, no dependencies
export COINGECKO_API_KEY=...        # or put it in .env (see .env.example); needed for live look-ups
npm run study                       # rebuilds public/data/ from the API (cache in study/.cache)
npm run compare                     # rebuilds the group comparisons from the saved data, no key needed
npm run mints                       # re-reads mint and freeze authorities from the Solana RPC, no CoinGecko key
npm run spotcheck                   # re-derives ten tokens from the raw responses and compares
```

The page, the proxy, the study and the tests use Node built-ins only. `@fontsource` packages are dev dependencies used once to copy the four woff2 files in `public/fonts/` (Barlow 400 and 600, Barlow Condensed 600 and 800). `npm install` is only needed to refresh them.

Study options: `--refresh` ignores the cache, `--skip-long` keeps the saved long view. A cold run is about 4,000 calls and takes around 15 minutes; a cached rerun is a few hundred. Run it again on another day and the scorecard scores the earlier waiting room.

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
- The waiting room does not say why a token has no coin id. It is not a recommendation.
- The page was checked by running its code against a stand-in DOM and the real proxy, not in a browser. Layout and the share card canvas are unchecked.

Data by CoinGecko API.
