// Offline research only. No inference of fills, edge, venue data or live permission.
const bounds = x => Array.isArray(x) && x.length===2 && x.every(Number.isFinite) && x[0]<x[1];
export function overlap(a,b) {
  if(!bounds(a)||!bounds(b)) return null;
  const low=Math.max(a[0],b[0]),high=Math.min(a[1],b[1]);
  return low<high?[low,high]:null;
}
const touches=(bar,zone)=>bar.low<=zone[1]&&bar.high>=zone[0];
function variant(zone,plan,bars) {
  if(!zone)return {state:'no overlap'};
  let touchedAt;
  for(const bar of bars){
    // The setup itself could only be known after the source candle closed.
    if(bar.openAt<plan.knownAt) continue;
    if(bar.closeAt>=plan.expiresAt)return {state:'expired',touchedAt};
    const long=plan.side==='long';
    const invalid=long?bar.low<=plan.stop:bar.high>=plan.stop;
    const objective=long?bar.high>=plan.target:bar.low<=plan.target;
    const touch=touches(bar,zone);
    const closeThrough=long?bar.close>plan.trigger:bar.close<plan.trigger;
    if(invalid&&objective || (invalid||objective)&&(touch||touchedAt!==undefined&&closeThrough)){
      return {state:'ambiguous: same-bar events',observedAt:bar.closeAt,touchedAt};
    }
    if(invalid)return {state:'invalidated before trigger',observedAt:bar.closeAt,touchedAt};
    if(objective)return {state:'target already reached',observedAt:bar.closeAt,touchedAt};
    if(touchedAt!==undefined && bar.closeAt>touchedAt && closeThrough){
      return {state:'research trigger confirmed',observedAt:bar.closeAt,touchedAt};
    }
    if(touch&&touchedAt===undefined)touchedAt=bar.closeAt;
  }
  return {state:touchedAt===undefined?'waiting for zone touch':'waiting for a later close',touchedAt};
}
function validBars(bars) {
  return Array.isArray(bars)&&bars.every((b,i)=>b&&
    [b.openAt,b.closeAt,b.low,b.high,b.close].every(Number.isFinite)&&b.openAt<b.closeAt&&
    b.low<=b.close&&b.close<=b.high&&(!i||b.openAt>=bars[i-1].closeAt));
}
export function compareShelfFvg(plan,bars) {
  if(!plan||!bounds(plan.gap)||!bounds(plan.shelf)||!['long','short'].includes(plan.side)||
    ![plan.knownAt,plan.expiresAt,plan.stop,plan.trigger,plan.target].every(Number.isFinite)||
    plan.knownAt>=plan.expiresAt||!validBars(bars)||
    !(plan.side==='long'?plan.stop<plan.trigger&&plan.trigger<plan.target:plan.target<plan.trigger&&plan.trigger<plan.stop)){
    throw new Error('Invalid or unordered replay inputs.');
  }
  const intersection=overlap(plan.gap,plan.shelf);
  return {overlap:intersection,broad:variant(plan.gap,plan,bars),overlapVariant:variant(intersection,plan,bars)};
}
