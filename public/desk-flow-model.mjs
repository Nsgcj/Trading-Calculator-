import { calculateRiskReward } from './risk-reward.mjs';
import { RISK_TIERS, MAX_EXECUTION_RISK_FRACTION, accountRiskSnapshot, accountQuantityCap, getHeadroom, getRiskBudget, sizePosition, roundQuantityDown, resolveSizingSpec, hyperliquidBTCTick, isHyperliquidBTC } from './engine.mjs';
import { computeSheet } from './compound-sheet.mjs';

const present = value => value !== undefined && value !== null && value !== '';
const amount = value => present(value) ? Number(value) : undefined;
const ok = (value, min = 0) => Number.isFinite(value) && value >= min;
const types = new Set(['prop', 'perp', 'personal']);

export function allocation(input = {}) {
  const {type} = input;
  let {equity, room, percent, dollars, daily, goal, maxQty, reserve, committedRisk, maxMiniQuantity, maxMicroQuantity} = Object.fromEntries(
    ['equity','room','percent','dollars','daily','goal','maxQty','reserve','committedRisk','maxMiniQuantity','maxMicroQuantity'].map(key => [key, amount(input[key])]));
  if (!types.has(type)) return {issue:'Choose Prop, Perpetuals, or Personally funded.'};
  if (!ok(equity,0.000001)) return {issue:'Enter current equity above zero.'};
  if (!ok(room) || room > equity || (room > 0 && equity-room===equity)) return {issue:'Enter remaining drawdown between zero and your current equity.'};
  if (percent !== undefined && (!ok(percent) || percent > 100)) return {issue:'Enter a risk percentage from 0 to 100.'};
  if (dollars !== undefined && !ok(dollars)) return {issue:'Enter a nonnegative dollar risk cap.'};
  if (daily !== undefined && !ok(daily)) return {issue:'Enter nonnegative remaining daily loss room.'};
  if (maxQty !== undefined && !ok(maxQty)) return {issue:'Enter a nonnegative maximum quantity.'};
  const saved=input.profileLimits, classKeys=['maxMiniQuantity','maxMicroQuantity'];
  const validClass=value=>Number.isSafeInteger(value)&&value>=0;
  if ([maxMiniQuantity,maxMicroQuantity].some(present) && ![maxMiniQuantity,maxMicroQuantity].every(validClass))
    return {issue:'Enter both mini and micro limits as nonnegative whole contracts (0 blocks that class).'};
  if (classKeys.some(key=>present(saved?.[key]))) {
    const caps=classKeys.map(key=>amount(saved[key]));
    if (!caps.every(validClass)) return {issue:'Correct both class limits in the saved account before sizing.'};
    maxMiniQuantity=Math.min(maxMiniQuantity??Infinity,caps[0]);
    maxMicroQuantity=Math.min(maxMicroQuantity??Infinity,caps[1]);
    const savedGeneric=amount(saved.maxQuantity);
    if(savedGeneric!==undefined&&!ok(savedGeneric))return {issue:'Correct the native quantity limit in the saved account.'};
    if(savedGeneric!==undefined)maxQty=Math.min(maxQty??Infinity,savedGeneric);
  }
  if (reserve !== undefined && !ok(reserve)) return {issue:'Enter a nonnegative safety reserve.'};
  if (committedRisk !== undefined && !ok(committedRisk)) return {issue:'Enter nonnegative risk already committed to open positions or orders.'};
  const preset = input.tier==='standard' ? {key:'standard',initial:12} : RISK_TIERS.find(tier => tier.key === input.tier);
  if (input.tier && input.tier !== 'custom' && !preset) return {issue:'Choose a valid risk tier.'};
  if (!preset && percent === undefined && dollars === undefined) return {issue:'Choose a risk tier or enter a custom percentage or dollar cap.'};
  const fraction=Math.min(input.enforceSetupCap===true ? MAX_EXECUTION_RISK_FRACTION : 1, preset ? preset.initial/100 : 1, percent === undefined ? 1 : percent/100);
  const account={equity, floor:equity-room, reserve, committedRisk, dailyRemaining:daily, noDailyLimit:input.noDailyLimit===true && daily===undefined, maxQuantity:maxQty, maxMiniQuantity, maxMicroQuantity, stage:type==='personal'?'personal':undefined, platform:input.platform, verified:false};
  if (Number.isFinite(input.verifiedAt)) {
    account.verified=true;
    account.verification={at:input.verifiedAt,snapshot:accountRiskSnapshot(account),costs:input.verifiedCosts};
  }
  const usable=getHeadroom(account)?.usable;
  const cap=Math.min(getRiskBudget(account,fraction), dollars ?? Infinity);
  return {cap, goal:ok(goal)?goal:undefined, goalIssue:goal!==undefined&&!ok(goal), account, usable, fraction, tier:preset?.key};
}

export const isPerpetual = instrument => /perpetual|perp|linear swap/i.test(instrument?.asset??'')
  || ['vest','hyperliquid','perp-custom','bybit-linear','binance-linear'].includes(instrument?.platform);

export const nativeOrderType = instrument => isPerpetual(instrument)?'perp'
  : instrument?.platform==='futures' || instrument?.unit==='lots'?'prop':null;

export function compareNativeRisk(input, levels, instrument, costs) {
  const budget=allocation(input);
  if (budget.issue) return budget;
  const type=nativeOrderType(instrument);
  if (!type) return {cap:budget.cap,issue:'Choose a comparison instrument.'};
  // The comparison shares only the effective loss ceiling, never the first order's quantity or margin limits.
  return planSize({type,equity:budget.account.equity,room:budget.account.equity-budget.account.floor,...(input.enforceSetupCap===true?{enforceSetupCap:true,reserve:budget.account.reserve,committedRisk:budget.account.committedRisk,daily:budget.account.dailyRemaining}:{}),dollars:budget.cap,...(instrument.platform==='futures'&&present(budget.account.maxMiniQuantity)?{maxMiniQuantity:budget.account.maxMiniQuantity,maxMicroQuantity:budget.account.maxMicroQuantity,maxQty:budget.account.maxQuantity}:{})},levels,instrument,costs);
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
  if (input.platform && input.platform!=='custom' && instrument.platform!==input.platform) return {...out,state:'instrument',issue:'Choose the exact execution instrument on the selected account’s platform.'};
  const isPerp=isPerpetual(instrument);
  if (input.type==='perp'&&!isPerp) return {...out,state:'instrument',issue:'Choose your venue’s perpetual contract, not the futures or spot version.'};
  if (input.type==='prop'&&isPerp) return {...out,state:'instrument',issue:'A perpetual is still selected. For funded futures choose your micro or mini futures symbol, or choose Perpetuals if that is what your account trades.'};
  const autoHyperliquid=isHyperliquidBTC(instrument);
  if (autoHyperliquid) instrument=resolveSizingSpec(instrument,stop);
  if (!['tickSize','pointValueQuote','quoteToUSD','quantityStep','minQuantity'].every(key=>Number.isFinite(Number(instrument[key]))&&Number(instrument[key])>0)
    || Number(instrument.minQuantity)<Number(instrument.quantityStep)-1e-10) {
    return {...out,state:'spec',issue:`${instrument.symbol} · ${instrument.name??instrument.platform??'Custom'} is missing valid contract specs. Pick your venue’s preset above, or enter the venue’s specs under Accounts, presets & advanced sizing.`};
  }
  const leverage=amount(input.leverage), cash=amount(input.buyingPower), freeMargin=amount(input.freeMargin);
  if (input.type==='perp' && leverage!==undefined && !ok(leverage,1)) return {...out,state:'blocked',issue:'Enter leverage of at least 1× or leave it blank.'};
  if (input.type==='perp' && freeMargin!==undefined && !ok(freeMargin)) return {...out,state:'blocked',issue:'Enter nonnegative available margin or leave it blank.'};
  if (input.type==='personal' && cash!==undefined && !ok(cash)) return {...out,state:'blocked',issue:'Enter nonnegative buying power or leave it blank.'};
  const account={...model.account};
  const classCap=accountQuantityCap(account,instrument);
  if(classCap.error) return {...out,state:'blocked',issue:classCap.error};
  const plannedCap=classCap.maxQuantity;
  const point=Number(instrument.pointValueQuote)*Number(instrument.quoteToUSD);
  const unitNotional=entry*point;
  const spot=/equity|stock|etf|crypto spot/i.test(instrument.asset??'') && !isPerp && instrument.platform!=='futures';
  const available=input.type==='personal'&&spot ? (cash ?? model.account.equity) : undefined;
  if (Number.isFinite(available)&&unitNotional>0) {
    account.maxQuantity=Math.min(account.maxQuantity??Infinity,available/unitNotional);
  }
  // A margin check may shrink the automatic size, but never changes the risk budget or stop.
  const feeCushion = Number(costs.feePerUnit ?? 0);
  const marginPerUnit = input.type==='perp' && leverage!==undefined && Number.isFinite(unitNotional)
    && ok(feeCushion) ? unitNotional/leverage+feeCushion : undefined;
  const marginQuantityLimit = Number.isFinite(marginPerUnit) && freeMargin!==undefined
    ? freeMargin/marginPerUnit : undefined;
  if (Number.isFinite(marginQuantityLimit)) account.maxQuantity=Math.min(account.maxQuantity??Infinity,marginQuantityLimit);
  const result=sizePosition({
    ...costs,account,instrument,side,riskFraction:model.fraction,dollarCap:model.cap,enforceSetupCap:input.enforceSetupCap===true,
    entry,stopMode:'price',stopInput:stop,targetMode:'none',strictFloor:true,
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
  const margin=Number.isFinite(marginPerUnit) ? shown.notionalUSD/leverage+shown.quantity*feeCushion : undefined;
  const marginBlocked = Number.isFinite(marginQuantityLimit) && result.orderMath &&
    marginQuantityLimit < result.orderMath.minimumQuantity-math.step*1e-8
    && math.minimumRisk<=model.cap+1e-9;
  const marginShort=Number.isFinite(margin)&&freeMargin!==undefined&&margin>freeMargin+1e-9;
  const overRisk=Boolean(preview&&preview.risk>model.cap*(1+1e-10));
  const qtyOver=Boolean(preview&&Number.isFinite(plannedCap)&&preview.quantity>plannedCap+1e-10);
  return {...out, side, result, marginBlocked, marginCapped:Number.isFinite(marginQuantityLimit)&&Number.isFinite(result.quantity)&&result.orderMath.lossPerUnit*marginQuantityLimit<model.cap-1e-9, autoHyperliquid, sizingInstrument:instrument, preview, reward, overRisk, qtyOver, checkIssue,
    state:overRisk?'over-risk':marginShort?'margin-short':qtyOver?'blocked':preview?'planned':Number.isFinite(result.quantity)?'sized':'blocked',
    issue:marginBlocked?'Available margin cannot cover the venue’s smallest order at this price.':undefined,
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
      return [{key:JSON.stringify([sheet.id??sheetIndex,account.rowId??rowIndex]),label,equity,room,goal,dollars:report.risk}];
    });
  });
}
