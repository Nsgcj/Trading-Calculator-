import { setupAtrTimeframes } from './atr-targets.mjs';

export const volatilityStorageKey = 'cm-atr-readings-v1';
const positive = n => Number.isFinite(n) && n > 0;
const utc = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?Z$/.test(value) ? Date.parse(value) : NaN;

export function normalizeAtrReading(input, now = Date.now()) {
  const instrument = String(input?.instrument ?? '').trim().slice(0,80);
  const symbol = String(input?.symbol ?? '').trim().toUpperCase();
  const timeframe = input?.timeframe;
  const close = utc(input?.closedAt);
  const atr = input?.atr;
  if (!instrument || !/^[A-Z0-9_.-]{2,32}:[A-Z0-9_./!-]{2,48}$/.test(symbol)
    || !Object.hasOwn(setupAtrTimeframes,timeframe) || !positive(atr)
    || !Number.isFinite(close) || close > now) return null;
  return { instrument, symbol, timeframe, closedAt:new Date(close).toISOString(), atr };
}
export function atrFuturesSymbolMatches(ticker, contractRoot) {
  const product=String(ticker??'').trim().toUpperCase().split(':')[1]??'';
  const root=String(contractRoot??'').toUpperCase();
  return !!root && product.startsWith(root) && /^[FGHJKMNQUVXZ]\d{1,4}$/.test(product.slice(root.length));
}
export const volatilityKey = r => [r.instrument,r.symbol,r.timeframe].join('|');

export function volatilityMove({atr, pointValueUSD, quantity, stopDistance, targetDistance, costs = 0} = {}) {
  if (!positive(atr)) return null;
  const dollarsPerPoint = positive(pointValueUSD) && positive(quantity) && positive(pointValueUSD*quantity)
    ? pointValueUSD*quantity : null;
  const gross = distance => positive(distance) && dollarsPerPoint !== null && positive(distance*dollarsPerPoint)
    ? distance*dollarsPerPoint : null;
  const scaled = distance => positive(distance) && positive(distance/atr) ? distance/atr : null;
  const oneAtr = gross(atr), stopGross = gross(stopDistance), targetGross = gross(targetDistance);
  const knownCost = Number.isFinite(costs) && costs >= 0;
  const loss = knownCost && stopGross !== null && Number.isFinite(stopGross+costs) ? stopGross+costs : null;
  const reward = knownCost && targetGross !== null ? targetGross-costs : null;
  const r = reward!==null && positive(loss) && Number.isFinite(reward/loss) ? reward/loss : null;
  return {oneAtr, perUnit:positive(pointValueUSD) && positive(atr*pointValueUSD)?atr*pointValueUSD:null,
    stopAtr:scaled(stopDistance), targetAtr:scaled(targetDistance), loss, reward, r};
}

export function normalizePlaybookRows(text, context, now = Date.now()) {
  if (typeof text !== 'string' || text.length > 200000) return null;
  const raw=text.trim().split(/\r?\n/).filter(Boolean);
  if (raw[0]?.trim().toLowerCase()==='entryutc,atrcloseutc,atr,side,entry,exit,netr') raw.shift();
  if (!raw.length || raw.length>2000) return null;
  const rows=[];
  let excluded=0;
  for (const line of raw) {
    const cells=line.split(',').map(x=>x.trim());
    const [entryAt,closedAt,atr,side,entry,exit,netR]=cells;
    const entryTime=utc(entryAt), dir=side==='long'?1:side==='short'?-1:0;
    const validInput=Number.isFinite(entryTime) && entryTime<=now && cells.length===7 && dir && [atr,entry,exit,netR].every(x=>x!==''&&Number.isFinite(Number(x)));
    const reading=validInput && normalizeAtrReading({...context,atr:Number(atr),closedAt},entryTime);
    const signedAtr=reading ? (Number(exit)-Number(entry))*dir/reading.atr : NaN;
    if (!Number.isFinite(signedAtr)) {excluded++;continue;}
    rows.push({signedAtr,netR:Number(netR)});
  }
  const mean = fn => rows.length ? rows.reduce((sum,row)=>sum+fn(row)/rows.length,0) : null;
  return {count:rows.length, excluded, meanAtr:mean(x=>x.signedAtr), meanNetR:mean(x=>x.netR)};
}
