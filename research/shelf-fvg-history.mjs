// Research proxy only. No app, broker, execution, or profitability assumptions.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {compareShelfFvg} from './shelf-fvg-replay.mjs';

export const HOUR = 3600000;
export const START = Date.parse('2025-04-01T00:00:00Z');
export const END = Date.parse('2025-07-01T00:00:00Z');
const WARMUP = 24;
const HORIZON = 24;

// Coinbase rows: bucket timestamp (seconds), low, high, open, close, volume.
export function normalizeCandles(rows, start, end) {
  const byTime = new Map();
  if (!Array.isArray(rows) || (end - start) % HOUR || !(end > start)) throw Error('Invalid candle input');
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 5 || !row.slice(0,5).every(Number.isFinite)) throw Error('Malformed candle');
    const [ts,low,high,open,close] = row, openAt = ts * 1000;
    if (openAt < start || openAt >= end) continue;
    if ((openAt-start)%HOUR || low<=0 || low>Math.min(open,close) || high<Math.max(open,close)) throw Error('Invalid bucket or range');
    const b = {openAt,closeAt:openAt+HOUR,low,high,open,close};
    if (byTime.has(openAt) && JSON.stringify(byTime.get(openAt))!==JSON.stringify(b)) throw Error('Conflicting duplicate bucket');
    byTime.set(openAt,b);
  }
  const bars = [];
  for(let t=start;t<end;t+=HOUR) {
    if (!byTime.has(t)) throw Error('Missing hourly bucket: '+new Date(t).toISOString());
    bars.push(byTime.get(t));
  }
  return bars;
}

const span=b=>b.high-b.low;
export function candidateAt(bars,i) {
  // Right candle index i is the first point the gap can be known, at its close.
  const j=i-1;
  if(j<WARMUP || !bars[i])return null;
  const [left, impulse, right]=bars.slice(i-2,i+1);
  const prior=bars.slice(j-WARMUP,j);
  const mean=prior.reduce((sum,b)=>sum+span(b),0)/WARMUP;
  const body=impulse.close-impulse.open;
  if(!(mean>0) || Math.abs(body)<mean || Math.abs(body)<.6*span(impulse))return null;
  const base=prior.slice(-3);
  const shelf=[Math.min(...base.map(b=>b.low)),Math.max(...base.map(b=>b.high))];
  if(shelf[1]<=shelf[0] || shelf[1]-shelf[0]>2*mean)return null;
  const long=body>0;
  const gap=long?[left.high,right.low]:[right.high,left.low];
  if(gap[0]>=gap[1])return null;
  const trigger=gap[long?1:0];
  const stop=long?shelf[0]:shelf[1];
  const target=trigger+2*(trigger-stop);
  const knownAt=right.closeAt;
  return {side:long?'long':'short',gap,shelf,trigger,stop,target,knownAt,expiresAt:knownAt+HORIZON*HOUR};
}

const confirmed=v=>v.state==='research trigger confirmed';
export function runReplay(bars,start=START,end=END) {
  const count={candidates:0,positiveOverlap:0,broadTriggers:0,overlapTriggers:0,
    broadOnlyTriggers:0,withoutGeometry:0,withGeometry:0,delayedOverlapTriggers:0,
    broadStates:{},overlapStates:{}};
  const details=[];
  for(let i=WARMUP+1;i<bars.length-HORIZON;i++){
    const plan=candidateAt(bars,i);
    if(!plan || plan.knownAt<start || plan.knownAt>=end) continue;
    const r=compareShelfFvg(plan,bars.slice(i+1,i+1+HORIZON));
    count.candidates++;
    if(r.overlap) count.positiveOverlap++;
    if(confirmed(r.broad))count.broadTriggers++;
    if(confirmed(r.overlapVariant))count.overlapTriggers++;
    if(confirmed(r.broad)&&!confirmed(r.overlapVariant)){
      count.broadOnlyTriggers++;
      count[r.overlap?'withGeometry':'withoutGeometry']++;
    }
    if(confirmed(r.broad)&&confirmed(r.overlapVariant)&&r.overlapVariant.observedAt>r.broad.observedAt)count.delayedOverlapTriggers++;
    for(const [key,v] of [['broadStates',r.broad],['overlapStates',r.overlapVariant]]) count[key][v.state]=(count[key][v.state]??0)+1;
    details.push({plan,...r});
  }
  return {count,details};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const [, , file]=process.argv;
  if(!file)throw Error('Pass a JSON array of Coinbase candle rows');
  const bars=normalizeCandles(JSON.parse(readFileSync(file,'utf8')),START-48*HOUR,END+24*HOUR);
  const {count,details}=runReplay(bars);
  const monthly=Object.fromEntries([4,5,6].map(m=>{
    const s=Date.UTC(2025,m-1,1),e=Date.UTC(2025,m,1);
    return [new Date(s).toISOString().slice(0,7),runReplay(bars,s,e).count];
  }));
  console.log(JSON.stringify({bars:bars.length,count,monthly,details},null,2));
}
