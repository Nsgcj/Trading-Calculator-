import { calculateRiskReward } from './risk-reward.mjs';
import { sizePosition, roundQuantityDown } from './engine.mjs';
import { computeSheet } from './compound-sheet.mjs';

const present = value => value !== undefined && value !== null && value !== '';
const amount = value => present(value) ? Number(value) : undefined;
const ok = (value, min = 0) => Number.isFinite(value) && value >= min;
const types = new Set(['prop', 'perp', 'personal']);

export function allocation(input = {}) {
  const {type} = input;
  const {equity, room, percent, dollars, daily, goal, maxQty} = Object.fromEntries(
    ['equity','room','percent','dollars','daily','goal','maxQty'].map(key => [key, amount(input[key])]));
  if (!types.has(type)) return {issue:'Choose Prop, Perpetuals, or Personally funded.'};
  if (!ok(equity,0.000001)) return {issue:'Enter current equity above zero.'};
  if (!ok(room) || room > equity || (room > 0 && equity-room===equity)) return {issue:'Enter remaining drawdown between zero and your current equity.'};
  if (percent !== undefined && (!ok(percent) || percent > 100)) return {issue:'Enter a risk percentage from 0 to 100.'};
  if (dollars !== undefined && !ok(dollars)) return {issue:'Enter a nonnegative dollar risk cap.'};
  if (daily !== undefined && !ok(daily)) return {issue:'Enter nonnegative remaining daily loss room.'};
  if (goal !== undefined && !ok(goal)) return {issue:'Enter a nonnegative profit goal.'};
  if (maxQty !== undefined && !ok(maxQty)) return {issue:'Enter a nonnegative maximum quantity.'};
  if (percent === undefined && dollars === undefined) return {issue:'Enter a risk percentage or a dollar cap.'};
  const cap = Math.min(room, daily ?? Infinity, dollars ?? Infinity, percent === undefined ? Infinity : equity * (percent / 100));
  return {cap, goal, account:{equity, floor:equity-room, reserve:0, dailyRemaining:daily, maxQuantity:maxQty, stage:type==='personal'?'personal':undefined, verified:false}};
}

export const isPerpetual = instrument => /perpetual|perp|linear swap/i.test(instrument?.asset??'')
  || ['vest','hyperliquid','perp-custom','bybit-linear','binance-linear'].includes(instrument?.platform);

export const isHyperliquidBTC = instrument => instrument?.id==='hyperliquid-btc'
  && instrument.platform==='hyperliquid' && instrument.symbol==='BTC' && instrument.unit==='BTC';

// BTC's venue metadata was checked on 2026-12-06 (szDecimals = 5).
// https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/tick-and-lot-size
// With one allowed decimal and five significant figures, sub-$10k BTC uses $0.10;
// at $10k and above whole-dollar prices are valid via the integer exception.
const hyperliquidBTCTick = price => price>=10000 ? 1 : 0.1;
function hyperliquidBTCSpecs(instrument, stop) {
  return {...instrument,tickSize:hyperliquidBTCTick(stop),pointValueQuote:1,
    quoteToUSD:ok(Number(instrument.quoteToUSD),0.000001)?Number(instrument.quoteToUSD):1,
    quantityStep:0.00001,minQuantity:0.00001,minNotionalQuote:10};
}

export const nativeOrderType = instrument => isPerpetual(instrument)?'perp'
  : instrument?.platform==='futures' || instrument?.unit==='lots'?'prop':null;

export function compareNativeRisk(input, levels, instrument, costs) {
  const budget=allocation(input);
  if (budget.issue) return budget;
  const type=nativeOrderType(instrument);
  if (!type) return {cap:budget.cap,issue:'Choose a comparison instrument.'};
  // The comparison shares only the effective loss ceiling, never the first order's quantity or margin limits.
  return planSize({type,equity:budget.account.equity,room:budget.account.equity-budget.account.floor,dollars:budget.cap},levels,instrument,costs);
}

export function planSize(input, levels = {}, instrument, costs = {}) {
  const model = allocation(input);
  if (model.issue) return model;
  const out = {...model, style:input.type};
  if (!model.cap || model.account.maxQuantity === 0) return {...out, state:'blocked', issue:'No trade: there is no risk room or position capacity.'};
  const entry=amount(levels.entry), stop=amount(levels.stop), target=amount(levels.target);
  if (!ok(entry,0.000001) || !ok(stop,0.000001)) return {...out,state:'levels',issue:'Enter an entry and protective stop to size. The target is only needed for Risk/Reward.'};
  const side=levels.direction==='long'||levels.direction==='short'?levels.direction:stop<entry?'long':'short';
  if (side==='short'?stop<=entry:stop>=entry) {
    const relation=side==='short'?'above':'below';
    return {...out,state:'stop',issue:`For a ${side}, use a stop ${relation} your ${entry.toLocaleString('en-US')} entry. Your stop is ${stop.toLocaleString('en-US')}. No size calculated.`};
  }
  if (!instrument?.id) return {...out,state:'instrument',issue:'Choose a sizing instrument and venue.'};
  const isPerp=isPerpetual(instrument);
  if (input.type==='perp'&&!isPerp) return {...out,state:'instrument',issue:'Choose your venue’s perpetual contract, not the futures or spot version.'};
  if (input.type==='prop'&&isPerp) return {...out,state:'instrument',issue:'A perpetual is still selected. For funded futures choose your micro or mini futures symbol, or choose Perpetuals if that is what your account trades.'};
  const autoHyperliquid=isHyperliquidBTC(instrument);
  if (autoHyperliquid) instrument=hyperliquidBTCSpecs(instrument,stop);
  if (!['tickSize','pointValueQuote','quoteToUSD','quantityStep','minQuantity'].every(key=>Number.isFinite(Number(instrument[key]))&&Number(instrument[key])>0)
    || Number(instrument.minQuantity)<Number(instrument.quantityStep)-1e-10) {
    return {...out,state:'spec',issue:`${instrument.symbol} · ${instrument.name??instrument.platform??'Custom'} is missing valid contract specs. Pick your venue’s preset above, or enter the venue’s specs under Accounts, presets & advanced sizing.`};
  }
  const leverage=amount(input.leverage), cash=amount(input.buyingPower), freeMargin=amount(input.freeMargin);
  if (input.type==='perp' && leverage!==undefined && !ok(leverage,1)) return {...out,state:'blocked',issue:'Enter leverage of at least 1× or leave it blank.'};
  if (input.type==='perp' && freeMargin!==undefined && !ok(freeMargin)) return {...out,state:'blocked',issue:'Enter nonnegative available margin or leave it blank.'};
  if (input.type==='personal' && cash!==undefined && !ok(cash)) return {...out,state:'blocked',issue:'Enter nonnegative buying power or leave it blank.'};
  const account={...model.account};
  const point=Number(instrument.pointValueQuote)*Number(instrument.quoteToUSD);
  const unitNotional=entry*point;
  const spot=/equity|stock|etf|crypto spot/i.test(instrument.asset??'') && !isPerp && instrument.platform!=='futures';
  const available=input.type==='personal'&&spot ? (cash ?? model.account.equity) : undefined;
  if (Number.isFinite(available)&&unitNotional>0) {
    account.maxQuantity=Math.min(account.maxQuantity??Infinity,available/unitNotional);
  }
  const result=sizePosition({
    ...costs,account,instrument,side,riskFraction:Math.min(1,model.cap/(model.account.equity-model.account.floor)),dollarCap:model.cap,
    entry,stopMode:'price',stopInput:stop,targetMode:'none',
  });
  // Do not overstate the reward for targets between the venue's allowed price levels.
  const tick=ok(target,0.000001)&&autoHyperliquid ? hyperliquidBTCTick(target) : undefined;
  const targetAtTick=tick ? Number(((side==='short'?Math.ceil(target/tick-1e-9):Math.floor(target/tick+1e-9))*tick).toPrecision(14)) : target;
  const rr=target===undefined?null:ok(target,0.000001)?calculateRiskReward({entry,stop,target:targetAtTick,direction:side}):{status:'invalid',message:'Enter a positive target price.'};
  const math=result.orderMath;
  const actual=amount(input.checkQty);
  let preview, checkIssue;
  if (actual!==undefined && math) {
    const rounded=roundQuantityDown(actual,math.step);
    if (!ok(actual,math.step) || !Number.isFinite(actual) || Math.abs(actual-rounded)>Math.max(math.step*1e-8,actual*1e-13)) {
      checkIssue='The planned size must match the instrument’s native increment.';
    } else if (actual<math.minimumQuantity-math.step*1e-8) {
      checkIssue='The planned size is below the venue minimum.';
    } else {
      preview={kind:'planned',quantity:rounded};
    }
  } else if (actual===undefined && !Number.isFinite(result.quantity) && math?.minimumRisk>model.cap*(1+1e-10)) {
    preview={kind:'minimum',quantity:math.minimumQuantity};
  }
  if (preview) {
    preview={...preview,stop:math.stop, perUnitLoss:math.lossPerUnit,
      risk:preview.quantity*math.lossPerUnit,roundTripCosts:preview.quantity*math.costsPerUnit,
      notionalUSD:preview.quantity*unitNotional};
  }
  const shown=preview??result;
  const reward=rr?.status==='calculated'?rr.reward*point*shown.quantity-shown.roundTripCosts:NaN;
  const margin=input.type==='perp'&&leverage!==undefined?shown.notionalUSD/leverage:undefined;
  const marginShort=Number.isFinite(margin)&&freeMargin!==undefined&&margin>freeMargin+1e-9;
  const overRisk=Boolean(preview&&preview.risk>model.cap*(1+1e-10));
  const qtyOver=Boolean(preview&&account.maxQuantity!==undefined&&preview.quantity>account.maxQuantity+1e-10);
  return {...out, side, result, autoHyperliquid, sizingInstrument:instrument, preview, reward, overRisk, qtyOver, checkIssue,
    state:overRisk?'over-risk':marginShort?'margin-short':qtyOver?'blocked':preview?'planned':Number.isFinite(result.quantity)?'sized':'blocked',
    targetIssue:rr?.status==='invalid'?rr.message:targetAtTick!==target&&Number.isFinite(targetAtTick)?'Reward uses the venue-aligned target of '+targetAtTick.toLocaleString('en-US')+'.':undefined, margin, marginShort,
    freeMargin:input.type==='perp'?freeMargin:undefined,
    balance:input.type==='personal'&&spot?available:undefined};

}

export function sheetChoices(library) {
  if (!Array.isArray(library?.sheets)) return [];
  return library.sheets.flatMap((sheet, sheetIndex) => {
    if (sheet.values?.compoundMode === 'vest' || !Array.isArray(sheet.accounts)) return [];
    return sheet.accounts.flatMap((account, rowIndex) => {
      const equity=amount(account.equity), room=amount(account.room), goal=amount(account.target);
      if (!ok(equity,0.000001) || !ok(room) || room>equity) return [];
      const report=computeSheet({equity,room,goal,earned:amount(account.earned), basis:account.basis || 'room',
        amount:amount(account.risk), minimum:amount(account.minimum), losses:amount(sheet.values?.sheetLosses), keep:amount(sheet.values?.sheetKeep)});
      if (!ok(report.risk,0.000001) || report.blocked) return [];
      const label=[sheet.batch?.name,sheet.name||'Sheet '+(sheetIndex+1),account.name||'Account '+(rowIndex+1)].filter(Boolean).join(' · ');
      return [{label,equity,room,goal,dollars:report.risk}];
    });
  });
}
