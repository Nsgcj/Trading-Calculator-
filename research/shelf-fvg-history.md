# Shelf versus full fair-value gap: first historical replay

**Research only.** This tests the effect of requiring a narrower zone. It is not a trade signal, test of the frozen CM SOP, or proof of edge.

## Sample and method

- [Coinbase Exchange BTC-USD spot candles](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles), one hour, setup confirmation dates April 1 through June 30, 2025 UTC. 2,184 sample hours plus 72 boundary/warm-up hours; 2,256 required distinct buckets, none missing. Reject missing or conflicting rows rather than filling them in. This is spot, not the user's perp venue or a futures contract.
- Frozen before downloading this sample: detect a three-candle gap only after the right candle closes. The middle candle must be at least 60% body and its body at least the preceding 24 bars' average high-low range. Proxy shelf: the envelope of the three completed bars before the middle candle, no wider than twice that preceding average. Positive-width shelf-gap intersection required for the narrow variant.
- Both variants use the same invalidation at the far shelf edge, same pre-trigger objective at twice the trigger-to-invalidation distance, and same expiration 24 hours after the pattern is known. A close on the expiry boundary is ineligible. Touch must occur before a separate candle closes strictly through the trigger. Where the order of relevant events within a candle cannot be resolved, score it as ambiguous, not confirmed. Neither variant infers a fill.
- No CM structure, session, account or news gate was applied. No profitability or execution comparison was attempted: no post-trigger trade marking, fill model, fees, funding, slippage or spread assumptions. Adjacent setups can overlap; counts are not independent trials.

| UTC month | Candidate gaps | Positive overlap | Full-gap confirmations | Shelf confirmations |
|---|---:|---:|---:|---:|
| April | 23 | 11 | 9 | 1 |
| May | 38 | 21 | 18 | 5 |
| June | 26 | 14 | 16 | 9 |
| Total | 87 | 46 | 43 | 15 |

The 15 shelf confirmations were a subset of the 43 full-gap confirmations; five confirmed later than the full-gap alternative. Of 28 full-gap confirmations not reproduced by the shelf rule, 20 had no positive overlap and eight had an overlap but did not confirm through that narrower zone. The full-gap and shelf variants returned 14 and nine ambiguous cases, respectively. Filtering harder does not establish that the remaining setups are better. Keep this research-only; rerun unchanged on a later sample and actual traded instruments before testing simulated execution separately.

## Reproduce

Run from the repository root. The downloader writes a local candle file in the current directory. It makes only public GET requests and does not need a login. Do not commit the raw market data or the generated event log.

    python3 research/fetch-shelf-fvg-candles.py
    node research/shelf-fvg-history.mjs coinbase-btcusd-hourly.json > /tmp/shelf-fvg-history.json
    node --test tests/shelf-fvg*.test.mjs
