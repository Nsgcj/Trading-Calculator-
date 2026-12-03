import { bufferedStop } from './one-setup.mjs';

export const zonePatterns = [
  ['ob','Order block'], ['fvg','Fair value gap'], ['base','Base'], ['vwap-band','VWAP deviation band'],
  ['vwap','VWAP line'], ['liquidity','Liquidity / swing'], ['other','Other'],
];
const pos = value=>Number.isFinite(value)&&value>0;
export function suggestZoneStops({side,entry,low,high,pattern,tick,intradayLevel,swingLevel,swingWick,intradayTicks=2}={}){
  if(!['long','short'].includes(side)||!pos(entry))return {error:'Enter an actual price and map the main setup first.'};
  if(!zonePatterns.some(([id])=>id===pattern))return {error:'Choose an entry-zone type.'};
  if(!pos(low)||!pos(high)||low>high||(low===high&&!['vwap','vwap-band','other'].includes(pattern))){
    return {error:'Enter valid low and high edges of the zone; use the same price twice for a single VWAP line.'};
  }
  if(entry<low||entry>high)return {error:'Actual entry price must be inside the marked zone.'};
  const isLossSide=edge=>pos(edge)&&(side==='short'?edge>=entry:edge<=entry);
  const isBeyond=(a,b)=>side==='short'?a>=b:a<=b;
  const scalpEdge=side==='short'?high:low;
  const local=pos(intradayLevel)&&isLossSide(intradayLevel)&&isBeyond(intradayLevel,scalpEdge)?intradayLevel:null;
  const htf=pos(swingLevel)&&isLossSide(swingLevel)&&isBeyond(swingLevel,scalpEdge)?swingLevel:null;
  const structuralWick=htf&&pos(swingWick)&&isBeyond(swingWick,htf)?swingWick:htf;
  const make=(edge,ticks)=>edge===null?null:{edge,stop:bufferedStop(side,edge,tick,ticks),ticks};
  return {scalp:make(scalpEdge,1),intraday:make(local,intradayTicks),swing:make(structuralWick,intradayTicks)};
}
