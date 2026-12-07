# Fundamental Trading SOP

**Fundamental Mode · Version 1.0**

Use the monthly, weekly, and daily highs and lows to map location and targets. Use 1H structure and Volume Profile to choose where to look for a trade. Confirm buyers or sellers at the planned zone, then size every entry against the same setup stop and account risk budget.

A setup covers **one instrument, one direction, one account, and one structural thesis**. Planned scale-ins are legs of that setup. Repeat the account risk check separately for each account used to trade the idea.

## 1. Generate the idea

### Map price and 1H structure

1. **Mark the monthly, weekly, and daily highs and lows.** Start with the last completed period at each timeframe. Label any current-period high or low as developing. Record the instrument, feed, and session or trading-date convention so the levels can be reproduced. Mark which levels price is approaching, has tested, or has swept. Use nearby opposing levels to judge room for the exit plan.
2. **Read the 1H swing structure.** Mark the relevant swing highs and lows and the last meaningful 1H close through a swing. Classify structure as bullish when higher highs and higher lows are intact, bearish when lower lows and lower highs are intact, or balanced/unclear when the swings overlap or conflict. Record the level whose failure would undermine the idea.
3. **Define the setup.** Choose long or short and state what price must do at the planned zone for the idea to work. Classify the idea as trend-aligned, counter-trend, or range-based against the recorded structure. A range idea requires a defined range, a direction and location, and an opposing target. If the structure, range, or thesis is unclear, keep the setup on **Wait**. If the account has separate allocations for trend and counter-trend, apply the allocation on the plan before sizing. A lower-timeframe trigger leaves that classification in place.

### Mark eligible Volume Profile zones

Use the profile covering the auction relevant to the idea. Record its type or anchor, range, session, point of control (POC), and the value-area boundaries or volume nodes used to draw the zones. Give every zone an exact low and high.

| Zone | Entry eligibility |
| --- | --- |
| **Bull** | Longs only. A marked profile area where the plan calls for buyers to defend or reclaim price. |
| **Bear** | Shorts only. A marked profile area where the plan calls for sellers to defend or reclaim price. |
| **POC** | Either direction after a setup is declared. Mark the price band around the POC and specify the hold, rejection, or reclaim that supports the chosen side. |

Use liquidity levels, order blocks (OBs), and fair value gaps (FVGs) to narrow the entry area **within** an eligible profile zone. Liquidity can give the zone a test to watch, such as a sweep and reclaim of a prior low, or give the trade a destination, such as a prior high. An OB or FVG can define the price band for a retest. Mark which role each level serves. When several references overlap, count the overlap once in the entry plan.

## 2. Plan and confirm entries

### Set the stop and map the legs

- **Name the structural invalidation level and why it matters.** Set one protective stop at that level or with the planned buffer beyond it. For a long, place it below the invalidation level when buffered and round down to a valid tick. For a short, place it above the level when buffered and round up. Record the structural level, buffer, and executable stop separately. Every leg must be on the valid side of the structural level, outside the stop buffer.
- **Choose the invalidation trigger before entry.** Keep the hard stop active whenever there is an open position. If the plan also uses an earlier structural failure rule, record its exact condition, such as a 1H close through the structural level. With a buffered stop and no earlier failure rule, the stop is the price-based invalidation trigger. If price probes through the structural level while the setup is still valid, pause new orders and cancel working adds until price returns to the valid side and the affected zone confirms again.
- **Plan each viable entry zone.** Record its price band, intended entry or worst permitted fill, entry order type, confirmation rule, expiry, and share of setup risk. Work outward from actual chart zones. Skip levels that lack a valid profile location or a usable entry band. Keep the original stop fixed when adding legs.

### Confirm from the zone

Use a **closed 30-, 45-, or 60-minute candle** on the timeframe chosen for that zone before the test. The candle must engage the planned area and show the recorded response. When the rule uses a sequence, such as a sweep followed by a reclaim, the sequence begins with a documented test of the zone. Choose the close criterion before price tests the area.

| Direction | Example of a valid close criterion |
| --- | --- |
| **Long** | Price tests a bull zone or long POC zone. A bullish candle closes above the top of the prior bearish candle’s body, or above the reclaim level specified before the test. |
| **Short** | Price tests a bear zone or short POC zone. A bearish candle closes below the bottom of the prior bullish candle’s body, or below the rejection or reclaim level specified before the test. |

Record the zone, timeframe, close time, candle prices, comparison level, and pass or fail. Update the record after the candle closes. A touch or an unfinished candle keeps the zone waiting. One zone’s confirmation covers only that zone. If it expires or the planned zone test fails before a fill, cancel that entry and record the event. The shared stop still governs any open legs while the setup remains valid.

After confirmation, use a lower-timeframe retest, structure shift, OB, or FVG to refine the entry. Record the timeframe, trigger, and actual entry price. Execute only within the preplanned entry band at a price that still fits the setup budget and leaves the targets in the correct order. If price leaves the band without a fill, wait for a valid retest within the plan’s expiry or mark the leg missed. Apply the same checks to each add.

## 3. Allocate one risk budget

### Start with usable account drawdown

1. **Record the current account limits.** Use the account’s current equity or loss-measurement basis, applicable hard or trailing floor, remaining daily loss allowance, other binding limits, and the time of the snapshot. Use the current floor for the specific account. Verify how the account counts realized and unrealized P&L, fees, and open or pending exposure.
2. **Find remaining room under each limit.** From that limit’s gross headroom, deduct the applicable safety reserve and other positions’ or pending orders’ incremental exposure that has yet to be counted. If the account already reports a net remaining limit, start there and deduct only what remains uncounted. Use the smallest remaining allowance, floored at zero.
3. **Set the setup cap at or below that allowance.** Apply the account’s configured risk mode, any trend or counter-trend allocation, and any per-setup dollar cap. Record the chosen dollar budget before the first order. Recheck account room before each add. A tighter limit can reduce or cancel unfilled legs. Treat unused room as unallocated unless it is explicitly assigned within the original cap and passes the checks again.

### Size each leg from its own entry to the shared stop

Allocate the setup budget across the viable entries in dollars or percentages. Equal-dollar allocations are acceptable, as are preplanned weights. The sum of the allocations must fit within the setup cap.

| Calculation | Operating rule |
| --- | --- |
| **Stop distance** | Use the absolute distance from the leg’s planned entry, or worst permitted fill, to the same executable setup stop. |
| **Estimated loss** | Convert the price move into account currency using the instrument’s payoff and native quantity. Include applicable fees, spread, and estimated slippage once. For a linear instrument, price loss per native unit equals distance × cash value per point per native unit. |
| **Order quantity** | Pick the largest permitted quantity whose estimated total loss fits the leg’s allocation. Round quantity down to the venue’s step and check minimum size, position limits, and margin. Use whole contracts for funded futures and the verified increments for perps or personal accounts. |
| **Setup and account checks** | Before placing orders, model all proposed legs filling together. Once orders are working or filled, use actual fills and the worst permitted prices for orders that can still fill. Count each quantity once. The combined loss to the protective stop must fit the setup cap, and the account’s own loss tests must pass with the resulting exposure. |

Use **Blocked** for new or additional entries when a required account limit or instrument conversion is unknown, the smallest legal quantity exceeds the allocation, or the setup would breach an account limit. Resize or cancel unfilled legs as needed. Keep filled risk protected. Keep the original stop and setup cap when sizing additional DCA legs.

**Worked example.** An illustrative account has $500 of floor headroom and $350 of daily loss room. Each limit has yet to account for $100 of other committed risk and a $50 reserve. Usable room is the smaller of $350 and $200, so the trader can select a $75 setup cap and assign $25 to each leg. The example uses a linear product with $1 per point per unit, whole units, and $0.50 in total modeled costs per unit. A 1H close below 95 invalidates the long thesis. The buffered hard stop is at 94.

| Entry | Distance to 94 | Estimated loss per unit | Quantity | Estimated leg loss |
| --- | ---: | ---: | ---: | ---: |
| 100 | 6 points | $6.50 | 3 | $19.50 |
| 98 | 4 points | $4.50 | 5 | $22.50 |
| 96 | 2 points | $2.50 | 10 | $25.00 |
| **All legs filled** | | | **18** | **$67.00** |

The three legs share one $75 cap. The closer leg can carry more units because each unit has less distance to the shared stop. Rounding leaves $8 of the setup budget unused.

## 4. Manage exits and invalidation

Set the target range and exact target prices before the first order. Use the range midpoint or the chosen VWAP level for TP1. If using VWAP, record the anchor and whether the plan uses a fixed snapshot or a live VWAP trigger. Use the far range edge for TP2, the high for a long and the low for a short. Verify that targets are on the profitable side of eligible entries and that TP1 comes before TP2. Record the runner’s opposing liquidity target or time-based exit in advance.

| Event | Required action |
| --- | --- |
| **TP1 reached** | End the scale-in phase and cancel any remaining adds. Close 75% of the filled position under the planned exit schedule. After the planned TP1 reduction fills, move the remaining protective stop to break even using the quantity-weighted average entry of the remaining position. Apply a cost adjustment only if it is part of the plan and valid at the venue. Keep any existing tighter stop. |
| **TP2 reached** | Close half of the quantity remaining after TP1. The standard split closes another 12.5% of the original filled position. |
| **Runner** | Manage the remaining 12.5% under the recorded target or time exit, with the remaining quantity protected. |
| **Setup fails** | If the hard stop triggers or the declared structural failure occurs, cancel unfilled entries and reconcile fills and working exits. Close any residual exposure and confirm the position is flat with all setup orders cleared. Record the first failure event and any later fills or slippage. A new thesis starts a new setup. |

Use actual fills to update the exit quantities. If native order increments prevent the exact split, record the executable TP1, TP2, and runner sizes for the fill sizes the plan can produce. For example, a one-contract plan may take the full contract at TP1. Keep a valid protective stop on the filled quantity through partial exits and stop changes.

## 5. Record decisions in the app

Keep one setup record with linked entry and exit records. Save the plan before the first order. Timestamp material changes so the journal shows what was known when each decision was made.

| Record | Required fields |
| --- | --- |
| **Setup and map** | Setup ID, instrument, account, trading date and session, monthly/weekly/daily levels, 1H structure and reference swing, direction, alignment, thesis, profile settings and zone prices, and chart reference. |
| **Entry and confirmation** | Zone ID and type, liquidity/OB/FVG reference, planned entry band, expiry, confirmation timeframe and close condition, candle timestamp and prices, compared level, pass/fail, lower-timeframe trigger if used, and order/fill details. |
| **Risk and sizing** | Account snapshot and time, current limits, committed exposure, reserve, setup cap, per-leg allocations, native quantities and modeled loss, structural invalidation level, price buffer, hard-stop price, and stop status. |
| **Management and outcome** | Planned targets and quantities, actual fills, stop changes, canceled orders, and result. For failure, record the invalidation rule triggered, event time, level and observed price or candle close, actions taken, fill prices, and final net result. |

Use **Wait** while required price evidence is pending, **Ready** for a confirmed leg with passing risk checks, and **Blocked** when a required risk or execution check fails. Mark the setup **Open** after its first fill and **Managing** once TP1 ends the scale-in phase. Record structural or hard-stop failure as **Invalidated** and reconcile any remaining exposure. Use **Closed** after a planned exit is complete and all orders are reconciled. A missed or expired entry is recorded on its own leg. It can leave the rest of the setup intact.
