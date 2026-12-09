# CHICKEN MAN — Risk Desk

**A working, local-first, multi-platform position-sizing web app.** Built to make the stop an input, not a number invented from the account balance. Initial version contains no backend or external dependencies and makes **no live order submissions**.

## Launch

- **Local:** Open a terminal in this directory and run `python3 -m http.server 8000 --directory public`, then visit `http://localhost:8000`. Native browser ES modules require a local web server; don't double-click `index.html` under `file://`.
- **Test:** `npm test` (Node 20+; no packages required).
- **Netlify:** Connect this folder's GitHub repository. `netlify.toml` runs tests and publishes `public/`. No secrets or build packages are needed.
- **Profile storage:** Browser `localStorage` only. Data remains on that device/browser. Clearing site data removes profiles. Do **not** enter API secrets.

## Key rules (why these are correct)

**Price invalidation comes first.** Structural stop or validated volatility-based stop is chosen from the chart. A platform's drawdown allowance sets **dollar risk**, which sets the permissible order quantity. Widening/tightening the stop solely to force the desired size corrupts strategy validity. If minimum tradable quantity makes a reasonable risk budget impossible, skip the trade.

```text
RAW_HEADROOM = current_equity - CURRENT_FAILURE_FLOOR
USABLE_HEADROOM = max(0, RAW_HEADROOM - user_reserve)
MODE_BUDGET = USABLE_HEADROOM × selected_mode_percent
RISK_BUDGET = min(MODE_BUDGET, remaining_daily_loss_allowance_if_specified)
STOP_PRICE = structural_price, snapped OUTWARD to legal price tick
STOP_DISTANCE = abs(entry - STOP_PRICE)
POINT_VALUE_USD = point_value_in_quote_currency × (USD per quote_currency_unit)
LOSS_PER_NATIVE_UNIT = STOP_DISTANCE × POINT_VALUE_USD
                    + (slippage_ticks + spread_ticks) × tick_size × POINT_VALUE_USD
                    + round_trip_fee_per_native_unit_USD
QUANTITY = floor_to_exchange_quantity_increment(RISK_BUDGET / LOSS_PER_NATIVE_UNIT)
QUANTITY = min(QUANTITY, account_max_quantity_if_specified)
if QUANTITY < broker_minimum_quantity: NO TRADE
```

Conservative slippage stress is shown separately. Models may miss gaps, stop rejections, funding, conversion gaps, non-linear contracts, partial fills, liquidation, fees and real drawdown mechanics. It does **not** calculate broker margin eligibility, liquidation price, trailing floor movements, or correlated portfolio exposure. Don't use for live execution until the relevant checks and venue specs are confirmed.

## Sample workflow

1. Select profile `Vest Instant — example`, or create a new account for every separate platform/account.
2. Enter **CURRENT** equity, **CURRENT** failure floor, optional reserve, daily remaining loss limit and native quantity cap. Example $500 equity and $490 floor means only $10 raw buffer; the $500 is **not** the risk budget.
3. Choose **Very Safe** (2%), **Normal** (5%), or **Risk the Biscuit** (15%, 30%, or 60%). Each preset has an editable percentage of **usable drawdown**.
4. Select instrument. Enter a real entry and the correct long/short *technical* invalidation stop, or its validated points/ticks/pips equivalent.
5. Review the applied tick and order rules. Use the account’s quote currency conversion, fees and spread for any values the public contract feed does not supply.
6. Review modeled native order size, dollar loss, expected reward, stress slippage and post-stop buffer. Only select trade if platform rules, margin and live risk gates also allow it. App is not an execution signal.

### Account-first position size

On the home **Dollar Risk & Size** card, load a saved account snapshot or enter current limits manually. Low, Medium and High use 2%, 5% and 15% of remaining drawdown after the selected reserve and risk already committed. Remaining daily loss room is entered net of existing exposure; the lower of the tier, any custom percentage or dollar cap, and that daily room controls the setup. A profit goal only feeds projections. A personal account needs an explicit remaining loss allowance, not an assumed percentage of its balance. Vest sizes in the exact product’s native fractional increment; futures size in whole contracts. An exposed minimum order is a diagnostic, not an allowed size. When available margin and leverage are entered for a perpetual, the estimate rounds the smaller of the risk- and margin-limited quantities down; it includes the entered fee cushion but is not a broker margin or liquidation check.

Compound risk comparison uses the same Low/Medium/High defaults. Saved Compound sheets are planning snapshots; importing one cannot replace a smaller existing dollar cap. The Zone Planner can apply the same tier as an additional ceiling on manual or Compound-provided limits while preserving the common structural stop. Quick Size equity comparisons and Compound checkpoint scenarios remain illustrations, not account changes. ATR and bare price risk/reward do not size orders.

### Quick Size

Open **Quick Size** at the top of the Risk Calculator. Choose an account, instrument and risk mode, then read the row for the current account at your stop distance. The stop columns accept points, ticks, or pips when a pip size is available. An entry price is only required when the instrument has a minimum order value. Select any cell to see its modeled loss, costs, and limits.

Compare lower remaining drawdown or loss room expressed as a percentage of equity. Equity scenarios are capped by usable drawdown. The mode fraction and any saved daily cap then set each row’s risk budget. Use **Compare another account size** to enter hypothetical equity and drawdown without altering saved account rules. Verified sizes can be copied from non-hypothetical rows.

### Stops and targets from drawdown

- Under **Stop expressed as**, choose **From drawdown budget** when you know your planned quantity. Enter the quantity in the instrument's native units. The desk uses the selected mode's loss budget after any daily cap, deducts estimated costs, and rounds the stop toward entry. If that size cannot fit an adverse tick within budget, the result is **NO TRADE**.
- Under **Take-profit method**, choose **From drawdown budget** to target the selected budget times your chosen multiple in modeled net profit. A $25 budget at 2× targets at least $50 net after estimated costs. This works with a structural stop or a budget-based stop. **From stop distance** keeps the original price-distance calculation.
- The comparison table shows stop and target prices for each mode. A budget-based price is a modeled loss or profit level. Check market structure and the venue's liquidation rules separately.

### Trade Planner

Open **Trade Planner** for the Chicken Man execution windows, the broader 24-hour asset rotation, and exchange market hours. Each view shows the last completed session, the current window and what to prepare for next. Common setups include what to watch for and when to skip a play. The execution view follows the New York opening steps and midday pause on new entries. Times default to Eastern Time. Select a linked asset to open it in the Risk Calculator with the current sizing account.

Select **Browse playbooks** for the session guides, 12 momentum trades, desk procedures, swing trades, and scalps. The guides cover preparation, confirmation, invalidation, and management. Relevant session cards link to their guides. The Opening Drive describes what to observe at the U.S. cash open. The execution plan reviews new cash-open entries from 9:45 a.m. ET.

Use **Hedge Sizer** to model a partial offset for long or short equity exposure with ES, MES, NQ, or MNQ. It compares rising, flat, and falling benchmark scenarios after entered costs and can size toward an optional dollar protection target within the entered loss, position, margin, and coverage limits. Week-end and month-end dates use scheduled U.S. cash closes. Verify your futures contract’s last trading date, overnight permissions, and margin for the holding period.

Use **Stack Planner** for same-direction first entries and additions across Vest index perpetuals and CME futures. Include each account’s current position for the selected Nasdaq-100 or S&P 500 market. Enter current marked equity, equity excluding open P&L, and current failure floor separately. The planner uses the lower equity figure for sizing, counts open risk through the entered stop, and blocks additions if a listed position is on the opposite side. A shared total modeled loss cap allocates leftover capacity in account order. The tool uses one entered stop per account and leaves order execution and account-rule checks with the trader.

Use **Vest Accounts** to track your saved Vest profiles and assign a scalp, intraday, or swing role. The count excludes the demo and inactive profiles. Choose a session, record holding permissions, and enter the planned loss with costs to compare it with the account’s available room under the current Risk Desk mode. Role assignments are saved in this browser and linked to Risk Calculator and Stack Planner.

Use **Compound Calculator** to name and save multiple sheets in this browser. Each sheet can hold multiple Vest, prop, or personal accounts. Enter each account’s current equity, remaining drawdown, profit goal and desired risk as equity percentage, drawdown percentage, or dollars. Risk and profit checkpoints update as you type with no trade history required. The individual loss-streak test holds the starting dollar risk fixed across its streak; projected checkpoints assume retained gains and a fixed floor and reserve. Generate nine risk sheets without entering a percentage. The advanced Combined Vest goal still accepts trade history for a modeled timeline. Use **Use in Zone Planner** to carry the individual sheet’s per-account drawdown and idea caps to sizing in the same tab. The planner keeps tighter account limits and scales imported caps down if usable drawdown has fallen. Confirm balances and set the venue for manual accounts before sizing.
Use **Compound Calculator** to name and save multiple sheets in this browser. Each sheet can hold multiple Vest, prop, or personal accounts. Enter each account’s current equity, remaining drawdown, profit goal and desired risk as equity percentage, drawdown percentage, or dollars. Risk and profit checkpoints update as you type with no trade history required. The individual loss-streak test holds the starting dollar risk fixed across its streak; projected checkpoints assume retained gains and a fixed floor and reserve. Generate nine risk sheets from the current accounts without entering a percentage: three Low, three Normal and three High. These stress-test varying drawdown reserves over at least five losses, while the goal sets the profit checkpoints. The advanced Combined Vest goal still accepts trade history for a modeled timeline. Use the Zone Planner for actual entry-to-stop size and account limits.

Use **Hedge Review** for an existing hedge. Enter your chart invalidation level and last completed close. Review alerts progress from proximity to a break and then confirmed follow-through. The risk check protects the higher of peak equity minus allowed giveback and the firm floor plus reserve. It models the smallest trim that fits the entered adverse move and exit costs. Each account keeps its own drawdown room. Review results use fresh manual inputs each time.

### Compare account risk

At the top of Compound Calculator, use the arrows or saved-account picker to switch accounts without changing an existing sheet. Choose an execution instrument and enter your typical stop and target in price points. Edit Low, Medium, and High as percentages of usable drawdown. The live chart and table show the modeled size in native units, loss at the stop, and net result at the target. The app honors saved drawdown, reserve, any applicable daily allowance, and quantity limits. Enter a reference price when the venue has a minimum order value; optional costs default to zero. The comparison is not a trade-history average or margin check. Your comparison settings are saved in this browser only; the existing saved profiles and Compound sheets keep their normal sync behavior.

### Automatic entry and exit levels

- Uncheck **Use manual stop-loss** or leave its input blank for an automatic stop. The default is a 1% adverse move from entry, adjusted to the instrument’s tick. Change the distance if you need a different scenario.
- Uncheck **Customize take-profit** or leave its multiple blank for a target based on three times the stop distance. Valid manual inputs still apply.
- Before you enter a price, the desk fetches the most recent public price for Vest NQ and ES perpetuals and supported Coinbase spot and Hyperliquid perpetual instruments. The source and available timestamp appear beside the entry. Older Vest or Coinbase trades are labeled as last known. **Refresh public price** reloads the quote. If a feed is unavailable, enter the price from your broker. Use **Copy SL** or **Copy TP** on the position ticket to copy the individual price as a plain number.

### Instrument presets

- **Account profiles:** Topstep, Apex Trader Funding, Take Profit Trader, TradeDay, Earn2Trade, and FTMO join the existing MFF and Vest examples. New profiles require your current equity, failure floor, and any applicable limits. Firm rules are entered manually.
- **Other assets:** Russell 2000 and Dow futures and micros, WTI crude, silver, natural gas, additional FX pairs, SPY and QQQ, Ether and Solana spot, and gold CFDs.
- **Linear crypto perps:** BTC, ETH, and SOL templates for Hyperliquid, Binance USDⓈ-M, and Bybit USDT. Enter the venue's tick, size increment, minimum order, and quote-to-USD conversion. Verify the contract units. Inverse products need a different payoff model.

- **CME futures:** ES ($50/point), MES ($5/point), NQ ($20/point), MNQ ($2/point), GC ($100/$1 gold move), MGC ($10/$1 gold move), MCL ($100/$1 oil move). Standard exchange contract sizes, not prop firm position limits or fees. Consult [CME contract info](https://www.cmegroup.com/markets/equities/sp-500-and-nasdaq-100-futures.html) and product-specific specs.
- **Vest perpetuals:** NQ-PERP and ES-PERP load current order increments from Vest. The point value is 1 USDC per native unit per point. The $500 equity and $490 failure floor are example account values.
- **Forex:** EURUSD uses 100k base units per standard lot and a USD quote; USDJPY requires the **current JPY→USD rate** and broker min lot setting. Beware 3-/5-digit broker 'pipette' pricing, and different instrument conventions.
- **Crypto/Stocks/CFDs:** Configurable quote-unit multiplier, native unit step and min order. A USD-quoted crypto spot contract is NOT equal to a crypto perpetual or inverse contract.

Published contract data is refreshed for supported venues. Manually edited contract rules require confirmation. Account verification is a user self-attestation. Risk modes are mathematical scenarios.

### Personal, evaluation, and funded profiles

Use the **Account profile** dropdown to choose a personal broker, evaluation, sim-funded, or live-funded profile. Select **Create Simulated funded profile** or **Create Live funded profile** to start the next stage on the same contract platform. You can choose any stage when creating a profile. The new profile starts with blank equity and floor so it uses the new account’s rules, while the earlier profile retains its own settings. Profiles are stored in this browser.

### Contest accounts

Select **Use contest profile** for the Phidias 10K Drawdown Challenge Advent Edition 2026. It starts at $10,000 simulated equity with a fixed $0 floor. Sizing uses the selected contract’s contest cap and any lower remaining cap you enter. Update equity and enter the capacity remaining on your platform when holding other positions. Outside the published contest session, the ticket labels valid sizing **Plan only**. [Phidias Advent rules](https://member.phidiaspropfirm.com/advent/rules?_lang=en)

### Finding an instrument

The instrument dropdown shows the full catalog, grouped by platform and asset class. Instruments in the selected account's default platform group appear first. Selecting any instrument keeps your sizing account and its risk limits. When the instrument comes from another platform group, the result is marked for verification so you can check broker availability and contract units. Your saved custom instruments remain in the dropdown.

### Contract specifications and execution costs

- Selecting supported Vest, Binance USDⓈ-M, or Bybit USDT perpetuals loads published tick and quantity rules automatically. Binance and Bybit also supply a minimum order value. Successful lookups are reused for up to 24 hours. Use **Load exchange specification** to refresh on demand. If the endpoint is unavailable, the desk uses existing values and marks expired rules for verification. Quote-to-USD conversion remains an input.
- Enter total modeled slippage and any additional spread separately in ticks. Enter both sides of fees in USD per native unit. The ticket shows the estimated round-trip cost separately. Fee tiers, actual fills, funding, margin, liquidation, and prop account rules depend on the account and order.
- Hyperliquid uses price-dependent precision. The fixed-tick calculator displays those contracts as estimates. Generic FX, CFD and spot/share presets depend on broker settings. CME futures use published exchange ticks. When a position is too small to meet the venue’s quantity minimum, the ticket shows the risk of the minimum order alongside the selected budget.

### Published fees and daily limits

Account presets show applicable public fee schedules and daily loss references. The calculator can apply a published flat round-trip cost for supported TopstepX, My Funded Futures and Take Profit Trader combinations. Use the number only when the schedule matches your account and platform. Fee inputs are remembered per account and instrument. Percentage fees, funding, broker-specific charges and live execution still depend on the order.

A published daily cap is different from the allowance remaining after today’s P&L. The desk auto-fills the drawdown-based allowance from equity minus the current floor and reserve. Enter a separate remaining daily amount if your plan has one. The desk applies both constraints. Clear the field to return to the automatic value.

## Validation status

- `npm test` runs deterministic regression tests (structural stops, quantity step, round-down behavior, fees/slippage sizing, long/short, quote conversions, daily limits, hard floor, and minimum tradable quantity).
- Run separate browser and broker integration checks prior to any public production use.
- The app is a functional **MVP**, not an institutionally certified risk engine. Production-readiness requires complete broker rule adapters, instrument spec governance, official data feeds, audited decimal arithmetic, automated end-to-end tests, change management, auth/tenant separation (if accounts synced), and an external review of financial calculations.

## GitHub → Netlify

1. The source repository is [Nsgcj/Trading-Calculator-](https://github.com/Nsgcj/Trading-Calculator-). Clone it to work locally.
2. In Netlify, select **Add new project → Import an existing project → GitHub**, choose the repository, and set the production branch to `main`. Netlify reads the test command and `public/` publish directory from `netlify.toml`. No API keys are required.
3. Use feature branches and pull requests for changes. Check GitHub Actions and the Netlify Deploy Preview before merging to `main`.

## Remaining work before calling it market-grade

- Verified Vest/MFF rule packs and quote specifications with change dates and source links, current drawdown floor and payout-buffer calculators, MFF micro/max-position conversion.
- Hard broker eligibility validation; real-time symbol metadata, fees, quote currency FX conversion; margin/liquidation check; spread/slippage modeling by instrument.
- Rounding via exact decimal library to eliminate floating precision artifacts, and provider-specific piecewise/quanto/inverse derivatives math.
- Multi-account aggregated exposure caps, correlated-symbol stress (ES/NQ), overlapping position sizing, portfolio total heat and daily stop-out ledger.
- Optional read-only integrations and manually verified trade confirmations; NO order submission until separate review.
- Playwright end-to-end tests on desktop and mobile; WCAG testing, security review and 100+ official contract test vectors.

The **Codex enhancement brief** is in [`CODEX_HANDOFF.md`](./CODEX_HANDOFF.md).

## Guided Trading SOP

Open **SOP Guide** from the Risk Desk or visit `/guide/`. The guide walks through
account rules, idea generation, entry and targets, risk, and review. Fundamental
is the default and uses its own Volume Profile checklist. Chicken Man is a
separate v1.0 reference mode and requires the trader to verify the original
approved play and session rules. Drafts are stored separately in the current
browser. No account is connected and no order can be submitted. The guide's
linear USD risk check is not a margin, liquidation or broker sizing check.

The guide also has a **Setup Assistant**. Its browser-only intake recognizes
common labeled details and offers individual, unchecked suggestions. Applying
a suggestion cannot confirm account rules, contract specifications, or CM
gates. **Review my setup** runs the same Risk Desk checks on explicitly chosen
fields and can format that review for manual use in ChatGPT. The optional
calendar check pulls the official BLS release schedule without transmitting
trade inputs. The browser compares BLS releases to user-entered Eastern
windows and buffers. No BLS overlap is not calendar clearance: Fed, earnings,
and non-BLS events are not covered. No model API is enabled.

If the BLS feed cannot be fetched, the guide identifies any recent bundled
snapshot as such and stops using it after 24 hours; a fresh official .ics file
can be compared locally without uploading it to a server.

**Fundamental Zone Planner** (`/guide/zones/`) sizes a single idea across
multiple entries. Intraday entries share one explicitly buffered invalidation
stop and use midpoint or VWAP, opposing range edge (or a recorded alternative),
and an exact 75% / 12.5% / 12.5% split. Scalp rows require their own local
invalidation and target references. The planner sizes down to legal increments,
requires a cushion and can show optional trims without crediting unconfirmed
fills. Public Vest ES-PERP specs are separate from CME MES; do not use futures
chart prices on the perp without confirming the price basis.

The Fundamental Zone Planner’s **Quick Allocation** first asks separately for
the Daily/4H setup and trend. An aligned higher-timeframe setup can use its
own levels. A separate 30m/15m scalp has its own entry, invalidation and count
of distinct entry options. If it goes against the Daily/4H trend it uses the
smaller chosen countertrend cap. Conflicting higher trends remain WAIT.
The 5m and 1m charts refine execution rather than replace the setup map.
Current account inputs are required for dollars, and transferring a setup to
the detailed calculator never copies setup levels into local stops or targets.

Sizing views show partial results immediately. Zone Planner starts with current
headroom, account count and entry options. It labels a budget as an upper
estimate while applicable limits are missing and keeps individual size and
order checks separate. Guided SOP and Quick Size retain their current budget
and prompt for the next missing input rather than waiting on the full form.

**Zone Planner is the main SOP entry point.** It sizes one chart setup across
saved account profiles and the Vest roster. Daily/4H trend and 30m/15m
pullbacks are context for the same range. Each selected account gets its own
single-entry size and split allocations, with an intraday stop outside main
invalidation and any scalp stops inside the range. It retains the prior
advanced planner at `/guide/zones/advanced.html` and does not trade.

For the Fundamental one-setup planner, the **BOS return-to-origin** level is a
reference, not an order. Executable Level 1, Level 2, etc. are separate prices
within that range. Each row updates as typed; a cross-contract comparison
is labeled illustrative until its quote basis is confirmed. Optional previous
monthly, weekly, and daily highs/lows are chart references, not sizing inputs.
Quick account overrides are saved locally to the planner only and cannot raise
a saved account cap. A manual trade-dollar cap stays below available drawdown.

### Account sync and Trade Reviewer

Open **Trade Reviewer** to browse older and current Zone Planner ideas, distinguish logged entries from setup outcomes, update notes/outcomes, and reopen the same chart map. The reviewer works without signing in.

**Account & Sync** lets invited users use the same Risk Desk records on both devices. After sign-in, choose **Sync this browser** on each device. Bring records over from any browser where you already saved them; sync does not clear local storage or mix records from other sign-ins. If both devices changed the same field, export a backup before choosing between conflicting edits. Risk Desk editors may prompt you to return to **Account & Sync** to apply updates rather than replace the chart or account state while it is open. Private JSON backup export/import works without a hosted account.

Hosted sync is disabled until private PostgreSQL and invite-only Netlify Identity are configured; see [deployment steps](db/README.md). Deploy previews cannot read or write the production sync database. Run `npm ci && npm run build:client` before serving the application locally; Netlify and CI build the client bundle automatically.
