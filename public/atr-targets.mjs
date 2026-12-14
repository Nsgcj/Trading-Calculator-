export const atrTimeframes = Object.freeze(['15m', '1h', '4h']);

export const setupAtrTimeframes = Object.freeze({
  '1m':'1m', '3m':'3m', '5m':'5m', '15m':'15m', '30m':'30m', '45m':'45m',
  '1h':'1H', '2h':'2H', '3h':'3H', '4h':'4H', '1d':'Daily', '1w':'Weekly', '1mo':'Monthly',
});
export const atrSetupMultipliers = Object.freeze([1, 1.5, 2]);

// The setup's originating candle supplies one volatility reading for the whole ladder.
export function setupAtrDistances(timeframe, reading) {
  if (!Object.hasOwn(setupAtrTimeframes, timeframe)) return {};
  return Object.fromEntries(atrTimeframes.map((slot, i) =>
    [slot, reading === undefined ? undefined : reading * atrSetupMultipliers[i]]));
}

// Raw ATR (or a scaled ATR distance) is a price distance.
export function calculateAtrTargets({ anchor, direction, atr = {} } = {}) {
  const sign = direction === 'long' ? 1 : direction === 'short' ? -1 : 0;
  const anchorValid = Number.isFinite(anchor);
  const targets = atrTimeframes.map(timeframe => {
    const distance = atr[timeframe];
    const result = { timeframe, target: null };
    if (distance === undefined) return { ...result, status: 'missing' };
    if (!Number.isFinite(distance) || distance <= 0) return { ...result, status: 'invalid' };
    if (!anchorValid || !sign) return { ...result, status: 'waiting' };
    const target = anchor + sign * distance;
    if (!Number.isFinite(target) || target === anchor) return { ...result, status: 'out-of-range' };
    return { timeframe, target, status: 'calculated' };
  });
  return { anchorValid, directionValid: !!sign, targets };
}

// TradingView's linear scale with 0 at the opening-range low and 1 at its high.
export function calculateFibRatio({ anchor, direction, opposite, target } = {}) {
  if (![anchor, opposite, target].every(Number.isFinite)) return null;
  const low = direction === 'short' ? anchor : opposite;
  const high = direction === 'long' ? anchor : opposite;
  if (!['long', 'short'].includes(direction) || !(high > low)) return null;
  const width = high - low;
  const ratio = (target - low) / width;
  return Number.isFinite(width) && Number.isFinite(ratio) ? ratio : null;
}

// Only the optional chart display is rounded; the ATR calculation stays raw.
export function roundAtrChartPrice(price, tick) {
  if (!Number.isFinite(price) || !Number.isFinite(tick) || tick <= 0) return null;
  const ticks = Math.round(price / tick);
  if (!Number.isSafeInteger(ticks)) return null;
  return Number((ticks * tick).toPrecision(15));
}

// The protective stop fixes trade direction in Auto. An explicit side must agree.
export function atrTradeDirection({entry, stop, side='auto'}={}) {
  if (![entry,stop].every(Number.isFinite)||entry===stop||!Number.isFinite(entry-stop))return null;
  const inferred=stop<entry?'long':'short';
  return side==='auto'||side===inferred?inferred:null;
}
export function atrTradeTargets({entry,stop,side='auto',heldLevel,tick,atr,levels}={}){
 const direction=atrTradeDirection({entry,stop,side});
 const anchor=heldLevel===undefined?entry:heldLevel;
 const result=levels === undefined ? calculateAtrTargets({anchor,direction,atr}) : {
  anchorValid: Number.isFinite(entry),
  directionValid: !!direction,
  targets: atrTimeframes.map(timeframe => {
   const target=levels[timeframe];
   const status=target===undefined?'missing-level':!Number.isFinite(target)?'invalid-level':!direction?'waiting':'calculated';
   return {timeframe, target:status==='calculated'?target:null, status};
  }),
 };
 const tickInvalid=tick!==undefined&&!(Number.isFinite(tick)&&tick>0);
 const targets=result.targets.map(row=>{
  if(row.status!=='calculated')return row;
  if(tickInvalid)return {...row,target:null,status:'invalid-tick'};
  const target=tick===undefined?row.target:roundAtrChartPrice(row.target,tick);
  const followsTrade=Number.isFinite(target)&&(direction==='long'?target>anchor&&target>entry:target<anchor&&target<entry);
  if(!followsTrade)return {...row,target:null,status:'not-profitable-side'};
  const rMultiple=Math.abs(target-entry)/Math.abs(entry-stop);
  return Number.isFinite(rMultiple)&&rMultiple>0?{...row,target,rMultiple}:{...row,target:null,status:'out-of-range'};
 });
 const ready=targets.filter(row=>row.status==='calculated');
 return {...result,targets,anchor,direction,tickInvalid,outOfOrder:ready.some((row,i)=>i>0&&row.rMultiple<=ready[i-1].rMultiple)};
}
