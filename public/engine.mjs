/** Chicken Man Risk Desk - pure, deterministic sizing engine. No trading API or auto execution. */
import { DEFAULT_CONTEST_ACCOUNT, PHIDIAS_ADVENT_2026, getContestInstrumentLimit, getContestStatus, getAdventSizingGate, ADVENT_PLAN_ONLY_MESSAGES } from './contests.mjs';

import { add, affordableQuantity, compare, decimal, decimalNumber, multiply, negate, snap } from './decimal-grid.mjs';

export const MAX_EXECUTION_RISK_FRACTION = 0.15;
export const ACCOUNT_VERIFICATION_MS = 30 * 60_000;
export const SPEC_VERIFICATION_MS = 24 * 60 * 60_000;
const snapshot = (record, keys) => JSON.stringify(keys.map(key => record?.[key] ?? null));
const accountKeys = ['id','platform','stage','equity','floor','reserve','committedRisk','dailyRemaining','noDailyLimit','maxQuantity'];
const specKeys = ['id','symbol','platform','unit','tickSize','pointValueQuote','quoteToUSD','quantityStep','minQuantity','minNotionalQuote'];
const costsKeys = ['slippageTicks','spreadTicks','feePerUnit'];
const classCapKeys = ['maxMiniQuantity','maxMicroQuantity'];
const hasCap = v => v !== null && v !== undefined && v !== '';
export const accountRiskSnapshot = a => snapshot(a,classCapKeys.some(key=>hasCap(a?.[key])) ? [...accountKeys,...classCapKeys] : accountKeys);
export const instrumentRiskSnapshot = s => snapshot(s,specKeys);
export const executionCostSnapshot = c => snapshot(c,costsKeys);
const freshBy = (at, until, now) => Number.isFinite(at) && at > 0 && at <= now && now < until;
export function verifiedAccountAt(a, now = Date.now()) {
  return a?.verified === true && Number.isFinite(a.committedRisk) && a.committedRisk >= 0
    && (a.noDailyLimit === true || (Number.isFinite(a.dailyRemaining) && a.dailyRemaining >= 0))
    && a.verification?.snapshot === accountRiskSnapshot(a)
    && freshBy(a.verification?.at, a.verification?.at + ACCOUNT_VERIFICATION_MS, now);
}
export function verifiedInstrumentAt(s, now = Date.now()) {
  if (!s?.verified || s.platform === 'hyperliquid') return false;
  const at = s.verification?.at;
  return s.verification?.snapshot === instrumentRiskSnapshot(s) && freshBy(at, at + SPEC_VERIFICATION_MS, now);
}
export const executionCopyAllowed = (result, {pending=false, now=Date.now()}={}) =>
  !pending && result?.status === 'CALCULATED' && result?.copyVerified === true
  && Number.isFinite(result.copyUntil) && now >= result.copyCheckedAt && now < result.copyUntil
  && Number.isFinite(result.quantity) && !result.planOnly;
export const RISK_TIERS = Object.freeze([
  Object.freeze({ key:'low', label:'Low', initial:2 }),
  Object.freeze({ key:'medium', label:'Medium', initial:5 }),
  Object.freeze({ key:'high', label:'High', initial:15 }),
]);

export const MODES = Object.freeze({
  safe: { label: 'Very Safe', fraction: RISK_TIERS[0].initial / 100, explanation: '2% of usable drawdown' },
  normal: { label: 'Normal', fraction: RISK_TIERS[1].initial / 100, explanation: '5% of usable drawdown' },
  lotteryLow: { label: 'Risk the Biscuit · Level 1', level: 1, fraction: RISK_TIERS[2].initial / 100, explanation: '15% of usable drawdown' },
  lotteryMid: { label: 'Risk the Biscuit · Level 2', level: 2, fraction: 0.30, explanation: '30% of usable drawdown' },
  lottery: { label: 'Risk the Biscuit · Level 3', level: 3, fraction: 0.60, explanation: '60% of usable drawdown' },
});

const PERPETUAL_VENUES = [
  { id: 'hyperliquid', name: 'Hyperliquid', quote: 'USDC', suffix: '' },
  { id: 'binance-linear', name: 'Binance USDⓈ-M', quote: 'USDT', suffix: 'USDT' },
  { id: 'bybit-linear', name: 'Bybit USDT', quote: 'USDT', suffix: 'USDT' },
];

export const ACCOUNT_STAGES = Object.freeze({
  personal: 'Personal',
  evaluation: 'Evaluation',
  'sim-funded': 'Simulated funded',
  'live-funded': 'Live funded',
  contest: 'Contest',
});

const customPerpetual = { id: 'perp-custom', name: 'Custom perpetual', quote: 'quote currency', suffix: '' };

function accountTemplate(id, name, platform, stage, sourceUrl) {
  return { id, name, platform, stage, sourceUrl, reserve: 0, dailyRemaining: null, maxQuantity: null, verified: false };
}

const mffStages = 'https://help.myfundedfutures.com/en/articles/10101257-understanding-live-funded-account-at-myfunded-futures';
const topstepStages = 'https://www.topstep.com/our-program';
const apexStages = 'https://apextraderfunding.com/help-center/getting-started/apex-live-prop-trading-program-faq/';
const takeProfitStages = 'https://try.takeprofittrader.com/TPT-FAQs-nf40-4-0725';
const tradeDayStages = 'https://www.tradeday.com/';
const earn2tradeStages = 'https://help.earn2trade.com/en/articles/3313030-what-is-the-livesim';
const ftmoStages = 'https://ftmo.com/en/how-it-works/';
const myFundedPerpStages = 'https://myfundedperpetuals.com/disclaimer';

/** Default broker profiles are EXAMPLES, not validated current firm rules. */
export const DEFAULT_ACCOUNTS = [
  { ...accountTemplate('vest', 'Vest Instant — example', 'vest', 'sim-funded', 'https://www.vestfunded.com/instant'), equity: 500, floor: 490 },
  { ...accountTemplate('mff', 'MFF Futures — example', 'futures', 'evaluation', mffStages), equity: 25000, floor: 24000 },
  { ...accountTemplate('custom', 'Personal account — example', 'custom', 'personal'), equity: 1000, floor: 900 },
  DEFAULT_CONTEST_ACCOUNT,
  accountTemplate('mff-evaluation', 'My Funded Futures — Evaluation', 'futures', 'evaluation', mffStages),
  accountTemplate('mff-sim', 'My Funded Futures — Sim Funded', 'futures', 'sim-funded', mffStages),
  accountTemplate('mff-live', 'My Funded Futures — Live Funded', 'futures', 'live-funded', mffStages),
  accountTemplate('topstep', 'Topstep — Trading Combine', 'futures', 'evaluation', topstepStages),
  accountTemplate('topstep-xfa', 'Topstep — Express Funded', 'futures', 'sim-funded', topstepStages),
  accountTemplate('topstep-live', 'Topstep — Live Funded', 'futures', 'live-funded', topstepStages),
  accountTemplate('apex', 'Apex Trader Funding — Evaluation', 'futures', 'evaluation', apexStages),
  accountTemplate('apex-pa', 'Apex Trader Funding — Performance Account', 'futures', 'sim-funded', apexStages),
  accountTemplate('apex-live', 'Apex Trader Funding — Live Prop Trading', 'futures', 'live-funded', apexStages),
  accountTemplate('take-profit-trader', 'Take Profit Trader — Test', 'futures', 'evaluation', takeProfitStages),
  accountTemplate('take-profit-trader-pro', 'Take Profit Trader — PRO', 'futures', 'sim-funded', takeProfitStages),
  accountTemplate('take-profit-trader-pro-plus', 'Take Profit Trader — PRO+', 'futures', 'live-funded', takeProfitStages),
  accountTemplate('tradeday', 'TradeDay — Evaluation', 'futures', 'evaluation', tradeDayStages),
  accountTemplate('tradeday-sim', 'TradeDay — Funded Sim', 'futures', 'sim-funded', tradeDayStages),
  accountTemplate('tradeday-live', 'TradeDay — Funded Live', 'futures', 'live-funded', tradeDayStages),
  accountTemplate('earn2trade', 'Earn2Trade — Evaluation', 'futures', 'evaluation', earn2tradeStages),
  accountTemplate('earn2trade-livesim', 'Earn2Trade — LiveSim', 'futures', 'sim-funded', earn2tradeStages),
  accountTemplate('earn2trade-live', 'Earn2Trade — Live', 'futures', 'live-funded', earn2tradeStages),
  accountTemplate('ftmo', 'FTMO — Challenge', 'custom', 'evaluation', ftmoStages),
  accountTemplate('ftmo-sim', 'FTMO — FTMO Account', 'custom', 'sim-funded', ftmoStages),
  accountTemplate('my-funded-perps-evaluation', 'MyFundedPerps — Evaluation', 'perp-custom', 'evaluation', myFundedPerpStages),
  accountTemplate('my-funded-perps-sim', 'MyFundedPerps — Simulated Funded', 'perp-custom', 'sim-funded', myFundedPerpStages),
  accountTemplate('ninjatrader', 'NinjaTrader — Futures', 'futures', 'personal'),
  accountTemplate('tradovate', 'Tradovate — Futures', 'futures', 'personal'),
  accountTemplate('ibkr-futures', 'Interactive Brokers — Futures', 'futures', 'personal'),
  accountTemplate('ibkr-equities', 'Interactive Brokers — Stocks & ETFs', 'custom', 'personal'),
  accountTemplate('schwab', 'Charles Schwab — Stocks & ETFs', 'custom', 'personal'),
  accountTemplate('fidelity', 'Fidelity — Stocks & ETFs', 'custom', 'personal'),
  accountTemplate('webull', 'Webull — Stocks & ETFs', 'custom', 'personal'),
  accountTemplate('oanda', 'OANDA — Forex', 'custom', 'personal'),
  accountTemplate('forex-com', 'FOREX.com — Forex', 'custom', 'personal'),
  accountTemplate('coinbase-spot', 'Coinbase — Crypto spot', 'custom', 'personal'),
  accountTemplate('kraken-spot', 'Kraken — Crypto spot', 'custom', 'personal'),
  ...PERPETUAL_VENUES.map(({ id, name }) => accountTemplate(id, `${name} — Perpetuals`, id, 'personal')),
  accountTemplate('personal-futures', 'Personal Futures', 'futures', 'personal'),
  accountTemplate('personal-perps', 'Personal Perpetuals', 'perp-custom', 'personal'),
  accountTemplate('prop-futures-evaluation', 'Custom Futures Prop — Evaluation', 'futures', 'evaluation'),
  accountTemplate('prop-futures-sim', 'Custom Futures Prop — Simulated Funded', 'futures', 'sim-funded'),
  accountTemplate('prop-futures-live', 'Custom Futures Prop — Live Funded', 'futures', 'live-funded'),
  accountTemplate('prop-perps-evaluation', 'Custom Perpetual Prop — Evaluation', 'perp-custom', 'evaluation'),
  accountTemplate('prop-perps-sim', 'Custom Perpetual Prop — Simulated Funded', 'perp-custom', 'sim-funded'),
  accountTemplate('prop-perps-live', 'Custom Perpetual Prop — Live Funded', 'perp-custom', 'live-funded'),
];

const venueInput = 'Enter the venue tick, quantity step, minimum size and current quote-to-USD rate';
const perpAssets = [
  { coin: 'BTC', name: 'Bitcoin' },
  { coin: 'ETH', name: 'Ether' },
  { coin: 'SOL', name: 'Solana' },
  { coin: 'XRP', name: 'XRP' },
  { coin: 'DOGE', name: 'Dogecoin' },
  { coin: 'ADA', name: 'Cardano' },
  { coin: 'LINK', name: 'Chainlink' },
  { coin: 'AVAX', name: 'Avalanche' },
  { coin: 'SUI', name: 'Sui' },
];

function linearPerpetuals({ id, name, quote, suffix }) {
  return perpAssets.map(({ coin, name: asset }) => ({
    id: `${id}-${coin.toLowerCase()}`, platform: id, symbol: `${coin}${suffix}`,
    name: `${asset} linear perpetual · ${name}`, asset: 'Crypto linear perpetual',
    tickSize: null, pointValueQuote: 1, quoteToUSD: null, quantityStep: null, minQuantity: null,
    unit: coin, pipSize: null, verified: false, reference: coin,
    source: `${venueInput} (${quote}→USD). Verify cash per point and order quantity in ${coin}.`,
  }));
}

const equitySource='https://www.cmegroup.com/markets/equities/sp-500-and-nasdaq-100-futures.html';
const goldSource='https://www.cmegroup.com/education/courses/event-contracts-underlying-markets/product-gold';
const oilSource='https://www.cmegroup.com/education/articles-and-reports/micro-wti-crude-oil-futures-faq';
const gasSource='https://www.cmegroup.com/articles/faqs/micro-henry-hub-natural-gas-futures-and-options-frequently-asked-questions.html';
const futuresSources={
  MNQ:equitySource,NQ:equitySource,MES:equitySource,ES:equitySource,M2K:equitySource,RTY:equitySource,MYM:equitySource,YM:equitySource,
  MGC:goldSource,GC:goldSource,MCL:oilSource,CL:oilSource,MNG:gasSource,NG:gasSource,
  SI:'https://www.cmegroup.com/trading/metals/files/fact-card-silver-futures-options.pdf',
  SIL:'https://www.cmegroup.com/content/dam/cmegroup/rulebook/COMEX/1a/121.pdf',
  '6E':'https://www.cmegroup.com/markets/fx/g10/euro-fx/specs',
  M6E:'https://www.cmegroup.com/markets/fx/g10/e-micro-euro/specs',
  MBT:'https://www.cmegroup.com/markets/cryptocurrencies/bitcoin/micro-bitcoin/specs',
  MET:'https://www.cmegroup.com/markets/cryptocurrencies/ether/micro-ether/specs',
};

function futuresTemplate(symbol, name, reference, tickSize, pointValueQuote) {
  return {
    id: `f-${symbol.toLowerCase()}`, platform: 'futures', symbol, name, asset: 'Futures',
    tickSize, pointValueQuote, quoteToUSD: 1, quantityStep: 1, minQuantity: 1,
    unit: 'contracts', pipSize: null, verified: true, reference,
    source: 'CME Group published outright specifications. Prop firm rules and fees are separate.', sourceUrl:futuresSources[symbol],
  };
}

function fxTemplate(symbol, quote, tickSize, pipSize) {
  return {
    id: `fx-${symbol.toLowerCase()}`, platform: 'custom', symbol,
    name: `${symbol.slice(0, 3)}/${quote} spot FX — standard lots`, asset: 'Spot FX',
    tickSize, pointValueQuote: 100000, quoteToUSD: quote === 'USD' ? 1 : null,
    quantityStep: 0.01, minQuantity: 0.01, unit: 'lots', pipSize, verified: false, reference: symbol,
    source: `Illustrative standard lot; verify broker units and ${quote}→USD conversion`,
  };
}

function shareTemplate(symbol, name, asset) {
  return {
    id: `c-${symbol.toLowerCase()}`, platform: 'custom', symbol, name, asset,
    tickSize: 0.01, pointValueQuote: 1, quoteToUSD: 1, quantityStep: 1, minQuantity: 1,
    unit: 'shares', pipSize: null, verified: false, reference: 'STOCK',
    source: 'Illustrative USD whole-share sizing; verify broker price and share increments',
  };
}

// pointValueQuote: monetary value in the instrument's quote currency of a 1.0 price move for one native quantity.
// quoteToUSD: units of USD per one quote-currency unit. FX crosses and non-USD quotes require a manual current rate.
export const DEFAULT_INSTRUMENTS = [
  { id:'vest-nq', platform:'vest', symbol:'NQ-PERP', name:'Vest Nasdaq perpetual (illustrative)', asset:'Index perpetual', tickSize:0.25, pointValueQuote:1, quoteToUSD:1, quantityStep:0.01, minQuantity:0.01, unit:'units', pipSize:null, verified:false, source:'Broker contract specification must be checked', reference:'NQ' },
  { id:'vest-es', platform:'vest', symbol:'ES-PERP', name:'Vest S&P perpetual (illustrative)', asset:'Index perpetual', tickSize:0.25, pointValueQuote:1, quoteToUSD:1, quantityStep:0.01, minQuantity:0.01, unit:'units', pipSize:null, verified:false, source:'Broker contract specification must be checked', reference:'ES' },
  futuresTemplate('MNQ', 'Micro E-mini Nasdaq-100', 'NQ', 0.25, 2),
  futuresTemplate('NQ', 'E-mini Nasdaq-100', 'NQ', 0.25, 20),
  futuresTemplate('MES', 'Micro E-mini S&P 500', 'ES', 0.25, 5),
  futuresTemplate('ES', 'E-mini S&P 500', 'ES', 0.25, 50),
  futuresTemplate('MGC', 'Micro Gold Futures', 'GC', 0.1, 10),
  futuresTemplate('GC', 'Gold Futures', 'GC', 0.1, 100),
  futuresTemplate('MCL', 'Micro WTI Crude Oil', 'CL', 0.01, 100),
  { id:'fx-eur', platform:'custom', symbol:'EURUSD', name:'EUR/USD spot FX — standard lots', asset:'Spot FX', tickSize:0.00001, pointValueQuote:100000, quoteToUSD:1, quantityStep:0.01, minQuantity:0.01, unit:'lots', pipSize:0.0001, verified:false, source:'Illustrative 100,000 EUR/lot — verify broker', reference:'EURUSD' },
  { id:'fx-jpy', platform:'custom', symbol:'USDJPY', name:'USD/JPY spot FX — standard lots', asset:'Spot FX', tickSize:0.001, pointValueQuote:100000, quoteToUSD:0, quantityStep:0.01, minQuantity:0.01, unit:'lots', pipSize:0.01, verified:false, source:'Quote JPY→USD conversion required; verify broker', reference:'USDJPY' },
  { id:'c-btc', platform:'custom', symbol:'BTCUSD', name:'Bitcoin spot — quantity in BTC', asset:'Crypto spot', tickSize:0.01, pointValueQuote:1, quoteToUSD:1, quantityStep:0.0001, minQuantity:0.0001, unit:'BTC', pipSize:null, verified:false, source:'Illustrative spot BTC; perpetual contract multipliers vary', reference:'BTC' },
  { id:'c-stock', platform:'custom', symbol:'STOCK', name:'U.S. stock — whole shares', asset:'Equity', tickSize:0.01, pointValueQuote:1, quoteToUSD:1, quantityStep:1, minQuantity:1, unit:'shares', pipSize:null, verified:false, source:'Generic whole share stock; fractional settings vary', reference:'STOCK' },
  { id:'c-cfd', platform:'custom', symbol:'CFD-CUSTOM', name:'Custom CFD / other derivative', asset:'CFD', tickSize:0.01, pointValueQuote:0, quoteToUSD:1, quantityStep:0.01, minQuantity:0.01, unit:'lots', pipSize:null, verified:false, source:'MUST input correct broker cash value per price point per lot', reference:'OTHER' },
  futuresTemplate('M2K', 'Micro E-mini Russell 2000', 'RTY', 0.1, 5),
  futuresTemplate('RTY', 'E-mini Russell 2000', 'RTY', 0.1, 50),
  futuresTemplate('MYM', 'Micro E-mini Dow', 'YM', 1, 0.5),
  futuresTemplate('YM', 'E-mini Dow', 'YM', 1, 5),
  futuresTemplate('CL', 'WTI Crude Oil', 'CL', 0.01, 1000),
  futuresTemplate('SI', 'Silver Futures', 'SI', 0.005, 5000),
  futuresTemplate('SIL', 'Micro Silver Futures', 'SI', 0.005, 1000),
  futuresTemplate('NG', 'Natural Gas Futures', 'NG', 0.001, 10000),
  futuresTemplate('MNG', 'Micro Henry Hub Natural Gas', 'NG', 0.001, 1000),
  futuresTemplate('6E', 'Euro FX Futures', 'EURUSD', 0.00005, 125000),
  futuresTemplate('M6E', 'Micro EUR/USD Futures', 'EURUSD', 0.0001, 12500),
  futuresTemplate('MBT', 'Micro Bitcoin Futures', 'BTC', 5, 0.1),
  futuresTemplate('MET', 'Micro Ether Futures', 'ETH', 0.5, 0.1),
  fxTemplate('GBPUSD', 'USD', 0.00001, 0.0001),
  fxTemplate('AUDUSD', 'USD', 0.00001, 0.0001),
  fxTemplate('USDCAD', 'CAD', 0.00001, 0.0001),
  fxTemplate('EURJPY', 'JPY', 0.001, 0.01),
  fxTemplate('NZDUSD', 'USD', 0.00001, 0.0001),
  fxTemplate('USDCHF', 'CHF', 0.00001, 0.0001),
  fxTemplate('EURGBP', 'GBP', 0.00001, 0.0001),
  fxTemplate('GBPJPY', 'JPY', 0.001, 0.01),
  fxTemplate('AUDJPY', 'JPY', 0.001, 0.01),
  fxTemplate('NZDJPY', 'JPY', 0.001, 0.01),
  fxTemplate('AUDNZD', 'NZD', 0.00001, 0.0001),
  fxTemplate('USDCNH', 'CNH', 0.00001, 0.0001),
  shareTemplate('SPY', 'SPDR S&P 500 ETF', 'ETF'),
  shareTemplate('QQQ', 'Invesco QQQ ETF', 'ETF'),
  shareTemplate('IWM', 'iShares Russell 2000 ETF', 'ETF'),
  shareTemplate('DIA', 'SPDR Dow Jones Industrial Average ETF', 'ETF'),
  shareTemplate('VOO', 'Vanguard S&P 500 ETF', 'ETF'),
  shareTemplate('VTI', 'Vanguard Total Stock Market ETF', 'ETF'),
  shareTemplate('GLD', 'SPDR Gold Shares', 'ETF'),
  shareTemplate('SLV', 'iShares Silver Trust', 'ETF'),
  shareTemplate('TLT', 'iShares 20+ Year Treasury Bond ETF', 'ETF'),
  shareTemplate('AAPL', 'Apple', 'Equity'),
  shareTemplate('MSFT', 'Microsoft', 'Equity'),
  shareTemplate('NVDA', 'NVIDIA', 'Equity'),
  shareTemplate('AMZN', 'Amazon', 'Equity'),
  shareTemplate('META', 'Meta Platforms', 'Equity'),
  shareTemplate('GOOGL', 'Alphabet Class A', 'Equity'),
  shareTemplate('TSLA', 'Tesla', 'Equity'),
  shareTemplate('AMD', 'Advanced Micro Devices', 'Equity'),
  ...perpAssets.filter(({ coin }) => coin !== 'BTC').map(({ coin, name }) => ({
    id: `c-${coin.toLowerCase()}`, platform: 'custom', symbol: `${coin}USD`,
    name: `${name} spot`, asset: 'Crypto spot', tickSize: null, pointValueQuote: 1,
    quoteToUSD: 1, quantityStep: null, minQuantity: null, unit: coin, pipSize: null,
    verified: false, reference: coin, source: 'Enter the venue tick, quantity step and minimum size',
  })),
  {
    id: 'c-xau', platform: 'custom', symbol: 'XAUUSD', name: 'Gold CFD', asset: 'CFD',
    tickSize: null, pointValueQuote: null, quoteToUSD: 1, quantityStep: null, minQuantity: null,
    unit: 'lots', pipSize: null, verified: false, reference: 'GC', source: 'Enter broker cash per point, tick, size step and minimum lot',
  },
  ...PERPETUAL_VENUES.flatMap(linearPerpetuals),
  ...linearPerpetuals(customPerpetual),
  { id:'vest-btc', platform:'vest', symbol:'BTC-PERP', name:'Bitcoin perpetual · Vest (USDC)', asset:'Crypto linear perpetual', tickSize:0.1, pointValueQuote:1, quoteToUSD:1, quantityStep:0.0001, minQuantity:0.0001, unit:'BTC', pipSize:null, verified:false, source:'Vest Exchange Info; confirm current specs and USDC conversion', reference:'BTC' },
];

const finitePositive = v => Number.isFinite(v) && v > 0;
const finiteNonnegative = v => Number.isFinite(v) && v >= 0;
export const isHyperliquidBTC = instrument => instrument?.id==='hyperliquid-btc'
  && instrument.platform==='hyperliquid' && instrument.symbol==='BTC' && instrument.unit==='BTC';

// Hyperliquid BTC metadata checked 2026-12-06: 5 quantity decimals,
// 1 allowed price decimal and up to 5 significant figures (integer exception).
// https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/tick-and-lot-size
export const hyperliquidBTCTick = price => price>=10000 ? 1 : 0.1;
export function resolveSizingSpec(instrument, referencePrice) {
  if (!isHyperliquidBTC(instrument)) return instrument;
  const fx=Number(instrument.quoteToUSD);
  return {...instrument,tickSize:hyperliquidBTCTick(referencePrice),pointValueQuote:1,
    quoteToUSD:Number.isFinite(fx)&&fx>0?fx:1,
    quantityStep:0.00001,minQuantity:0.00001,minNotionalQuote:10};
}
const numeric = v => typeof v === 'number' ? v : Number(v);
const miniSymbols = new Set(['NQ','ES','RTY','YM','GC','CL','SI','NG','6E']);
const microSymbols = new Set(['MNQ','MES','M2K','MYM','MGC','MCL','SIL','MNG','M6E','MBT','MET']);
export function futuresContractClass(instrument) {
  if (instrument?.platform !== 'futures' || instrument.unit !== 'contracts'
      || typeof instrument.symbol !== 'string'
      || instrument.id !== 'f-'+instrument.symbol.toLowerCase()) return null;
  return miniSymbols.has(instrument.symbol) ? 'mini' : microSymbols.has(instrument.symbol) ? 'micro' : null;
}
/** A generic native cap, when supplied, is always an additional (tighter) limit.
 * Class limits are per-class available capacity, not a mixed-product netting model. */
export function accountQuantityCap(account={}, instrument) {
  const generic = hasCap(account.maxQuantity) ? numeric(account.maxQuantity) : null;
  if (generic!==null && !finiteNonnegative(generic)) return {error:'Max account quantity cannot be negative or invalid.'};
  if (!classCapKeys.some(key=>hasCap(account[key]))) return {maxQuantity:generic};
  if (account.platform && account.platform!=='futures') return {error:'Mini and micro limits require a futures account.'};
  const cls=futuresContractClass(instrument);
  if (!cls || Number(instrument.quantityStep)!==1 || !Number.isSafeInteger(Number(instrument.minQuantity)) || Number(instrument.minQuantity)<1) {
    return {error:'Select a recognized whole-contract futures product for the mini/micro cap.'};
  }
  const parsed=classCapKeys.map(key=>hasCap(account[key]) && (typeof account[key]==='number' || typeof account[key]==='string' && account[key].trim()!=='') ? numeric(account[key]) : NaN);
  if (!parsed.every(v=>Number.isSafeInteger(v)&&v>=0)) return {error:'Enter both mini and micro limits as nonnegative whole contracts (0 blocks that class).'};
  return {maxQuantity:Math.min(generic??Infinity,parsed[cls==='mini'?0:1]), contractClass:cls};
}
const nearly = 1e-10;
function tickRound(v, tick, direction) {
  const ratio = v / tick;
  return (direction === 'down' ? Math.floor(ratio + nearly) : Math.ceil(ratio - nearly)) * tick;
}
export function roundQuantityDown(value, step) {
  if (!finitePositive(step) || !Number.isFinite(value)) return 0;
  const [coefficient, exponent='0'] = String(step).split('e');
  const precision = Math.max(0, (coefficient.split('.')[1]?.length ?? 0) - Number(exponent));
  const units = Math.floor((value / step) + nearly);
  return Math.max(0, Number((units * step).toFixed(Math.min(100, precision))));
}
function isAdventContest(account) {
  const id = PHIDIAS_ADVENT_2026.id;
  return account.contestId === id || account.id === id;
}

export function getAccountFloor(account) {
  return isAdventContest(account) ? PHIDIAS_ADVENT_2026.floor : account.floor;
}

export function getHeadroom(account) {
  const accountFloor = getAccountFloor(account);
  if ([account.equity,accountFloor].some(value=>value==null || (typeof value==='string' && !value.trim()))) return null;
  const equity = numeric(account.equity), floor = numeric(accountFloor), reserve = numeric(account.reserve ?? 0);
  const committed = numeric(account.committedRisk ?? 0);
  if (!Number.isFinite(equity) || !Number.isFinite(floor) || !finiteNonnegative(reserve) || !finiteNonnegative(committed)) return null;
  const rawDecimal = add(decimal(equity), negate(decimal(floor)));
  const raw = decimalNumber(rawDecimal);
  if (!Number.isFinite(raw)) return null;
  return {raw, usable: Math.max(0, decimalNumber(add(add(rawDecimal, negate(decimal(reserve))), negate(decimal(committed)))))};
}
export function getRiskBudget(account, riskFraction, usableDrawdownLimit) {
  const h = getHeadroom(account);
  if (!h || !finiteNonnegative(riskFraction) || riskFraction > 1) return null;
  if (usableDrawdownLimit !== undefined && !finiteNonnegative(usableDrawdownLimit)) return null;
  let budget = decimalNumber(multiply(decimal(Math.min(h.usable, usableDrawdownLimit ?? h.usable)), decimal(riskFraction)));
  if (!account.noDailyLimit && account.dailyRemaining !== null && account.dailyRemaining !== '' && account.dailyRemaining !== undefined) {
    const remaining = numeric(account.dailyRemaining);
    if (!finiteNonnegative(remaining)) return null;
    budget = Math.min(budget, remaining);
  }
  return Math.max(0, budget);
}
export function contractLookupCurrent(lookupAt, now = Date.now()) {
  return lookupAt == null || (Number.isFinite(lookupAt) && lookupAt > 0 && now - lookupAt >= 0 && now - lookupAt < 86400000);
}

export function resolveExitInputs({useStop,useTarget,stopMode,stopInput,plannedQuantity,assumedMovePercent,targetMode,rr}) {
  const automaticStop=!useStop || Number.isNaN(stopMode==='budget'?plannedQuantity:stopInput);
  const automaticTarget=!useTarget || Number.isNaN(rr);
  return {
    stopMode:automaticStop?'auto':stopMode,
    stopInput,plannedQuantity,assumedMovePercent:Number.isNaN(assumedMovePercent)?1:assumedMovePercent,
    targetMode:automaticTarget?'auto':targetMode,
    rr:automaticTarget?3:rr,
  };
}

/**
 * Budget stops use a fixed plannedQuantity. Other stop modes size from stopInput.
 * With targetMode 'budget', rr multiplies the selected dollar budget for the net profit goal.
 * Distance-only plans use a tick-aligned width without creating price levels.
 */
export function sizePosition(p) {
  const warnings=[], errors=[];
  const rawSpec=p.instrument||{};
  const autoBTC=isHyperliquidBTC(rawSpec);
  const priceReference=p.stopMode==='price'?numeric(p.stopInput):numeric(p.entry);
  const a=p.account||{}, s=resolveSizingSpec(rawSpec,priceReference);
  const atPrice=(price,fallback)=>autoBTC?hyperliquidBTCTick(price):fallback;
  const now=p.now===undefined?Date.now():new Date(p.now).getTime();
  const contest=isAdventContest(a);
  const contestId=PHIDIAS_ADVENT_2026.id;
  const contestLimit=contest?getContestInstrumentLimit(contestId,s):null;
  const session=contest?getContestStatus(contestId,now):null;
  const contestStatus=contest?session?.status??'unknown':undefined;
  const contestGate=contest?getAdventSizingGate(session,now,a.adventPlatform):null;
  const planOnly=contestGate!==null || p.paperOnly===true;
  const h=getHeadroom(a), riskFraction=numeric(p.riskFraction);
  if (p.paperOnly===true) warnings.push('Paper scenario only. Order quantities and plans cannot be copied.');
  const requestedBudget=getRiskBudget(a,riskFraction,p.usableDrawdownLimit);
  const executionBudget=getRiskBudget(a,MAX_EXECUTION_RISK_FRACTION);
  const accountBudget=requestedBudget===null || planOnly || p.enforceSetupCap!==true || executionBudget===null
    ? requestedBudget : Math.min(requestedBudget,executionBudget);
  if (accountBudget!==null && accountBudget < requestedBudget) warnings.push('Execution sizing is capped at 15% of usable drawdown, including costs.');
  const dollarCap=p.dollarCap===undefined?undefined:numeric(p.dollarCap);
  const budget=accountBudget===null || dollarCap===undefined ? accountBudget
    : finitePositive(dollarCap) ? Math.min(accountBudget,dollarCap) : null;
  const entry=numeric(p.entry), requested=numeric(p.stopInput), rr=numeric(p.rr);
  const budgetStop=p.stopMode==='budget', budgetTarget=p.targetMode==='budget';
  const distanceOnly=p.distanceOnly===true;
  const plannedQuantity=numeric(p.plannedQuantity);
  const noStop=p.stopMode==='none', noTarget=p.targetMode==='none';
  const autoStop=p.stopMode==='auto', autoTarget=p.targetMode==='auto';
  const assumedMovePercent=numeric(p.assumedMovePercent);
  const tick=numeric(s.tickSize), pointQuote=numeric(s.pointValueQuote), fx=numeric(s.quoteToUSD), step=numeric(s.quantityStep), minQ=numeric(s.minQuantity);
  const minNotional=numeric(s.minNotionalQuote ?? 0);
  const slip=numeric(p.slippageTicks ?? 0), spread=numeric(p.spreadTicks ?? 0), fees=numeric(p.feePerUnit ?? 0), stressExtra=numeric(p.stressExtraTicks ?? 2);
  const differentPlatform=Boolean(a.platform && s.platform && a.platform!==s.platform);
  if (contest && (a.platform!==DEFAULT_CONTEST_ACCOUNT.platform || !contestLimit)) {
    errors.push('Select a supported CME, CBOT, NYMEX or COMEX futures contract for this contest.');
  } else if (contest && (!Number.isInteger(step) || !Number.isInteger(minQ))) {
    errors.push('Contest futures must use whole-contract sizes and increments.');
  }
  if (!h) errors.push('Enter valid account equity, failure floor and safety reserve.');
  else if (h.raw <= 0) errors.push('Account equity is at/below the failure floor. No trade.');
  else if (h.usable <= 0) errors.push('No usable drawdown remains after the safety reserve and existing risk.');
  if (dollarCap !== undefined && !finitePositive(dollarCap)) errors.push('Enter a positive dollar risk amount.');
  else if (budget === null) errors.push('Risk fraction or daily-loss allowance is invalid.');
  else if (budget <= 0) errors.push('Risk allowance is zero. No trade.');
  if (!distanceOnly && !finitePositive(entry)) errors.push('Entry price must be positive.');
  if (distanceOnly && finitePositive(minNotional) && !finitePositive(entry)) errors.push('Enter a positive reference price to check the venue’s minimum order value.');
  if (distanceOnly && (!['points','ticks','pips'].includes(p.stopMode) || !noTarget)) errors.push('Distance-only sizing requires points, ticks, or pips and no take-profit target.');
  if (!noStop && !autoStop && !budgetStop && !finitePositive(requested)) errors.push('Stop must be a positive number.');
  if ((noStop || autoStop) && (!finitePositive(assumedMovePercent) || assumedMovePercent>=100)) errors.push('Enter an assumed adverse move greater than 0% and below 100%.');
  if (budgetStop && !finitePositive(plannedQuantity)) errors.push('Enter your planned position quantity in native units.');
  if (!finitePositive(tick) || !finitePositive(pointQuote) || !finitePositive(fx)) errors.push('Instrument tick size, point value and quote→USD rate must all be positive.');
  if (!finitePositive(step) || !finitePositive(minQ) || minQ < step - nearly) errors.push('Instrument quantity step/minimum are invalid.');
  if (!noTarget && !finitePositive(rr)) errors.push('Reward multiple must be positive.');
  if (![slip,spread,fees,stressExtra].every(finiteNonnegative)) errors.push('Trading costs and stress ticks cannot be negative.');
  if (!['long','short'].includes(p.side)) errors.push('Choose long or short.');
  if (!['price','points','ticks','pips','budget','none','auto'].includes(p.stopMode)) errors.push('Invalid stop unit.');
  if (p.targetMode!==undefined && !['stop','budget','none','auto'].includes(p.targetMode)) errors.push('Invalid take-profit method.');
  if (p.stopMode==='pips' && !finitePositive(numeric(s.pipSize))) errors.push('Pips require a verified pip size in the instrument settings.');
  const classCap=accountQuantityCap(a,s);
  if (classCap.error) errors.push(classCap.error);
  const personalMaxQ=classCap.maxQuantity??null;
  const maxQ=contestLimit?Math.min(personalMaxQ??Infinity,contestLimit.maxQuantity):personalMaxQ;
  const resultContext={
    headroom:h,
    budget,
    ...(contest?{
      planOnly, contestStatus, contestGate,
      contestQuantityLimit:contestLimit?.maxQuantity,
      effectiveQuantityLimit:contestLimit && finiteNonnegative(maxQ) ? roundQuantityDown(maxQ,step) : undefined,
    }:{}),
  };
  if (errors.length) return {status:'BLOCKED',warnings,errors,...resultContext};
  const pointUSD=pointQuote*fx;
  const costsPerUnit=(slip+spread)*tick*pointUSD+fees;
  const blocked=message=>({status:'BLOCKED',warnings,errors:[message],...resultContext});
  if (!finitePositive(pointUSD) || !finiteNonnegative(costsPerUnit)) return blocked('Instrument value or execution costs are outside the supported range.');
  const direction = p.side==='long' ? -1 : 1;
  const tickGrid = decimal(tick);
  const stepGrid = decimal(step);
  const budgetGrid = decimal(budget);
  const distanceMode = ['points', 'ticks', 'pips'].includes(p.stopMode);
  const widthGrid = distanceMode
    ? multiply(decimal(requested), decimal(p.stopMode==='ticks'?tick:p.stopMode==='pips'?numeric(s.pipSize):1))
    : null;
  let stopRaw, stop, distance, distanceGrid;
  if (distanceOnly) {
    distanceGrid=snap(widthGrid,tickGrid,'up');
    distance=decimalNumber(distanceGrid);
    if (direction<0 && finitePositive(minNotional) && finitePositive(entry) && distance>=entry) return blocked('The stop width reaches or exceeds the reference price for a long trade.');
  } else if (budgetStop) {
    if (contest && !Number.isSafeInteger(plannedQuantity)) {
      return blocked('Enter a whole number of contracts for this contest.');
    }
    const plannedGrid = decimal(plannedQuantity);
    if (compare(plannedGrid,snap(plannedGrid,stepGrid,'down'))!==0) {
      return blocked('Planned quantity must match the instrument quantity increment.');
    }
    if (contestLimit && plannedQuantity>contestLimit.maxQuantity) {
      return blocked(`Planned quantity exceeds the contest cap of ${contestLimit.maxQuantity} contracts for this instrument.`);
    }
    if (plannedQuantity<minQ || (maxQ!==null && plannedQuantity>maxQ)) {
      return blocked('Planned quantity is outside the instrument minimum or account maximum.');
    }
    const distance=(budget/plannedQuantity-costsPerUnit)/pointUSD;
    if (!finitePositive(distance)) return blocked('Estimated costs exhaust the risk budget at this quantity.');
    stopRaw=entry+direction*distance;
    stop=tickRound(stopRaw,atPrice(stopRaw,tick),p.side==='long'?'up':'down');
    if (p.side==='long') stop=Math.max(tick,stop);
    if (!(direction*(stop-entry)>0) || !finitePositive(stop)) {
      return blocked('The risk budget cannot fit an adverse price tick at this quantity.');
    }
    warnings.push('Budget stop is a modeled loss limit. Check the price against market structure and venue liquidation rules.');
  } else if (noStop || autoStop) {
    stopRaw=entry+direction*entry*(assumedMovePercent/100);
    warnings.push(autoStop
      ? 'Automatic stop uses the assumed adverse move. It does not use chart structure.'
      : 'Sizing scenario only. Without a stop, actual losses can exceed the modeled loss and account limits.');
  } else if (p.stopMode==='price') stopRaw=requested;
  else stopRaw = decimalNumber(add(decimal(entry), direction<0?negate(widthGrid):widthGrid));
  if (!distanceOnly) {
    if (!finitePositive(stopRaw) && !budgetStop) return blocked('Stop price must remain positive.');
    if (!budgetStop) {
      const rawGrid = distanceMode
        ? add(decimal(entry), direction<0?negate(widthGrid):widthGrid)
        : decimal(stopRaw);
      stop=decimalNumber(snap(rawGrid,decimal(atPrice(stopRaw,tick)),p.side==='long'?'down':'up'));
    }
    if (!finitePositive(stop)) return blocked('Stop price must remain positive.');
    const signedDistance = add(decimal(stop),negate(decimal(entry)));
    distanceGrid = direction<0?negate(signedDistance):signedDistance;
    distance = decimalNumber(distanceGrid);
    if (p.stopMode==='price' && !(direction*(stopRaw-entry)>0)) errors.push('Entered stop must be beyond entry in the loss direction.');
    if (stop <= 0) errors.push('Stop price must remain positive.');
    if (p.side==='long' && !(stop<entry) || p.side==='short' && !(stop>entry)) errors.push('Stop must be beyond entry in the loss direction.');
  }
  if (!finitePositive(distance)) errors.push('Stop distance is zero.');
  if (errors.length) return {status:'BLOCKED',warnings,errors,...resultContext};
  const targetDirection=budgetTarget?-direction:direction;
  const targetAt=distance=>{const price=entry-direction*distance;return tickRound(price,atPrice(price,tick),targetDirection>0?'up':'down');};
  const validTarget=price=>finitePositive(price) && direction*(entry-price)>0;
  const priceTarget=noTarget || budgetTarget?undefined:targetAt(distance*rr);
  const suggestedLevels=autoStop || autoTarget
    ? {stop:noStop?undefined:stop,target:validTarget(priceTarget)?priceTarget:undefined,entry,stopMode:p.stopMode,targetMode:p.targetMode,stopDistance:distance,stopTicks:distance/tick}
    : {};
  if (!finiteNonnegative(minNotional)) return blocked('Minimum order value must be nonnegative.');
  const pointGrid = multiply(decimal(pointQuote), decimal(fx));
  const costTicks = add(decimal(slip), decimal(spread));
  const costGrid = add(multiply(multiply(costTicks, tickGrid), pointGrid), decimal(fees));
  const lossGrid = add(multiply(distanceGrid, pointGrid), costGrid);
  const lossPerUnit = decimalNumber(lossGrid);
  if (!finitePositive(lossPerUnit)) return blocked('Loss per unit is outside the supported range.');
  // Expose calculation inputs for a labeled preview without marking an over-limit order valid.
  const entryNotionalQuote=finitePositive(entry)?entry*pointQuote:undefined;
  const minimumQuantity=finitePositive(minNotional)&&finitePositive(entryNotionalQuote)
    ? Math.max(minQ,roundQuantityDown(Math.ceil(minNotional/entryNotionalQuote/step-nearly)*step,step))
    : minQ;
  const orderMath={minimumQuantity,minimumRisk:minimumQuantity*lossPerUnit,lossPerUnit,costsPerUnit,stop,step};
  Object.assign(resultContext,{orderMath});
  const qtyRisk=budgetStop?plannedQuantity:decimalNumber(affordableQuantity(budgetGrid,lossGrid,stepGrid));
  let qty=budgetStop || maxQ===null?qtyRisk:Math.min(qtyRisk,decimalNumber(snap(decimal(maxQ),stepGrid,'down')));
  if (!finiteNonnegative(qty)) return blocked('Quantity is outside the supported range.');
  const reachesFloor=(contest || distanceOnly || p.strictFloor===true) && compare(multiply(decimal(qty),lossGrid),decimal(p.strictFloor===true?h.usable:h.raw))>=0;
  const floorName=contest?'contest’s fixed $0 floor':p.strictFloor===true?'protected account limit':'account floor';
  if (reachesFloor && budgetStop) {
    return {...blocked('The modeled stop would reach the contest’s fixed $0 floor.'),...suggestedLevels};
  }
  if (reachesFloor) {
    qty=decimalNumber(add(decimal(qty),negate(stepGrid)));
    warnings.push(contest?'Position size was reduced to keep modeled equity above the contest floor.'
      : 'Position size was reduced to keep modeled equity above the account floor.');
  }
  if (qty<minQ) {
    const message = maxQ!==null && maxQ<minQ
      ? 'The account quantity cap is below the venue minimum.'
      : reachesFloor
        ? `The venue’s smallest order would reach the ${floorName}.`
        : 'The venue’s smallest order exceeds this risk budget at the selected stop.';
    errors.push(message);
  }
  if (errors.length) return {status:'BLOCKED',warnings,errors,...resultContext,...suggestedLevels,minimumUnitRisk:lossPerUnit*minQ};
  const qtyGrid = decimal(qty);
  if (minNotional>0 && compare(multiply(multiply(qtyGrid,decimal(entry)),decimal(pointQuote)),decimal(minNotional))<0) {
    return {...blocked('Order value at entry is below the entered venue minimum.'),...suggestedLevels};
  }
  const modeledLoss = multiply(qtyGrid,lossGrid);
  const risk = decimalNumber(modeledLoss);
  if (compare(qtyGrid,snap(qtyGrid,stepGrid,'down'))!==0) return blocked('Quantity cannot be represented at the venue increment.');
  if (!finitePositive(risk) || compare(modeledLoss,budgetGrid)>0) return blocked('Modeled loss exceeds the risk budget at this quantity.');
  const target=budgetTarget?targetAt((budget*rr/qty+costsPerUnit)/pointUSD):priceTarget;
  if (!noTarget && !validTarget(target)) return blocked('Target price is outside the valid price range; adjust the target multiple.');
  const grossTarget=noTarget?undefined:Math.abs(target-entry)*pointUSD*qty;
  const roundTripCosts=qty*costsPerUnit;
  const reward=noTarget?undefined:grossTarget-roundTripCosts;
  const stressRisk=risk+qty*stressExtra*tick*pointUSD;
  if (!a.verified) warnings.push('Account floor and drawdown rules are not confirmed. Enter the live broker floor before trading.');
  const specCurrent=s.verified && contractLookupCurrent(s.lookupAt,now) && s.platform!=='hyperliquid';
  if (s.platform==='hyperliquid'&&!autoBTC) warnings.push('Hyperliquid price precision changes with price and asset. The entered fixed tick is an estimate.');
  if (differentPlatform) warnings.push('Check that your account offers this instrument and uses the displayed contract units and position limits.');
  if (!specCurrent) warnings.push('Instrument unit/lot/contract specification NOT verified. Confirm the platform specification.');
  if (fees===0) warnings.push('Modeled commission is $0. Estimated costs can differ from actual execution.');
  if (stressRisk > h.usable + nearly) warnings.push('Stress slippage could penetrate the safety reserve / failure floor.');
  if (riskFraction>=0.25) warnings.push('High-risk mode: one adverse move could consume a large share of available drawdown.');
  if (!contest && !a.noDailyLimit && a.stage!=='personal' && (a.dailyRemaining==null || a.dailyRemaining==='')) warnings.push('Sizing uses remaining drawdown. Enter any separate daily loss allowance from your plan.');
  if (contest) warnings.push('Contest sizing covers one order. Apply a tighter remaining position cap if you have open exposure.');
  if (contestGate!==null) warnings.push(ADVENT_PLAN_ONLY_MESSAGES[contestGate]+' This simulation is for planning only.');
  const verified=Boolean(a.verified && specCurrent && !differentPlatform && !planOnly);
  const costConfirmed = a.verification?.costs === executionCostSnapshot({slippageTicks:slip,spreadTicks:spread,feePerUnit:fees});
  const copyVerified = verified && verifiedAccountAt(a,now) && verifiedInstrumentAt(s,now) && costConfirmed
    && !distanceOnly && !autoStop && !noStop && !budgetStop && executionBudget!==null
    && compare(modeledLoss,decimal(executionBudget))<=0;
  if (verified && !copyVerified && !distanceOnly) warnings.push('Planning only for copy: confirm the current account, aggregate working/open risk, contract spec and costs, and use a structural stop.');
  const copyUntil=copyVerified ? Math.min(a.verification.at+ACCOUNT_VERIFICATION_MS,s.verification.at+SPEC_VERIFICATION_MS) : null;
  return {
    copyVerified,copyUntil,copyCheckedAt:now,
    status:verified?'CALCULATED':'VERIFY',warnings,errors,...resultContext,
    quantity:qty,risk,expectedReward:reward,rrNet:noTarget?undefined:reward/risk,
    maxLossFraction: risk/h.raw, reservePostStop: h.raw-risk,
    postStopEquity: numeric(a.equity)-risk, postTargetEquity:noTarget?undefined:numeric(a.equity)+reward,
    stop:noStop?undefined:stop,target,scenarioPrice:noStop?stop:undefined,notionalUSD:finitePositive(entry)?entry*pointUSD*qty:undefined,stopDistance:distance,stopTicks:distance/tick,
    perUnitLoss:lossPerUnit,pointValueUSD:pointUSD,tickValueUSD:pointUSD*tick,
    grossTarget,roundTripCosts,stressRisk,stressPostEquity:numeric(a.equity)-stressRisk,
    ...(contestLimit?{contestCapApplied:!budgetStop && qtyRisk>contestLimit.maxQuantity && maxQ===contestLimit.maxQuantity}:{}),
    riskFraction, originalStop:noStop?undefined:stopRaw,entry:finitePositive(entry)?entry:undefined,stopMode:p.stopMode,targetMode:p.targetMode??'stop'
  };
}

export const usd = v => Number.isFinite(v) ? '$'+v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
export const fmt = (v,max=5) => Number.isFinite(v) ? Number(v.toFixed(max)).toLocaleString('en-US',{maximumFractionDigits:max}):'—';
