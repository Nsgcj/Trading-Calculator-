import {liquidityGate} from './liquidity-gate.mjs';
// Planning weights and caps are transparent heuristics, not an estimated trading edge.
export const timeframes=[
  ['monthly','Monthly',6],['weekly','Weekly',5],['daily','Daily',4],
  ['4h','4 hour',4],['2h','2 hour',3.5],['1h','1 hour',3],['30m','30 minute',2],['15m','15 minute',1],['5m','5 minute',1],['1m','1 minute',0],
];
export const timeframeRole = id => ['monthly','weekly','daily','4h','2h'].includes(id)
  ? 'Higher timeframe' : ['1h','30m','15m'].includes(id) ? 'Intraday' : ['5m','1m'].includes(id)?'Scalp context':'';
const positive = value => Number.isFinite(value) && value > 0;
export const lowerFrames = main => {
  const i = timeframes.findIndex(([id])=>id===main);
  return i < 0 ? [] : timeframes.slice(i+1);
};
function sideFrom(anchor, invalidation) {
  return positive(anchor)&&positive(invalidation)&&anchor!==invalidation?(anchor>invalidation?'long':'short'):null;
}
export function assessConfluence({main, anchor, invalidation, observations={}}={}) {
  const direction=sideFrom(anchor,invalidation);
  const rows=lowerFrames(main).flatMap(([id,label,weight])=>{
    const row=observations[id];
    if(!weight)return [];
    if(!row||!['long','short'].includes(row.direction))return [];
    const levelSide=sideFrom(row.anchor,row.invalidation);
    const hasLevels=row.hasLevels??(positive(row.anchor)||positive(row.invalidation));
    const valid=!hasLevels||levelSide===row.direction;
    const gate=liquidityGate({enabled:row.liquidity,side:row.direction,target:row.liquidityPrice,
      extreme:row.liquidityExtreme,invalidation:row.invalidation});
    const confirmed=row.status==='confirmed'&&valid&&gate.pass;
    return [{id,label,dir:row.direction,weight,confirmed,valid,mapped:levelSide===row.direction,gate}];
  });
  const valid=rows.filter(row=>row.valid);
  const aligned=valid.filter(row=>row.dir===direction);
  const opposing=valid.filter(row=>row.dir!==direction);
  const score = group => group.reduce((total,row)=>total+row.weight*(row.confirmed?1:.5),0);
  const alignedScore=direction?score(aligned):0, opposingScore=direction?score(opposing):0;
  const base={direction,rows,alignedScore,opposingScore,mainFraction:1,counterFraction:0};
  if(!direction||!lowerFrames(main).length||!rows.length)return {...base,status:'UNSCORED'};
  if(!valid.length)return {...base,status:'CHECK LEVELS', mainFraction:0};
  if(rows.some(row=>row.dir===direction&&row.gate.state!=='off'&&(!row.gate.pass||!row.valid)))return {...base,status:'WAIT FOR SWEEP',mainFraction:0};
  const alignedConfirmed=aligned.filter(row=>row.confirmed);
  const counterFraction=opposing.some(row=>row.confirmed&&row.mapped)?.25:0;
  if(!alignedConfirmed.length)return {...base,status:'WAIT',mainFraction:0,counterFraction};
  if(!opposing.length)return {...base,status:'ALIGNED'};
  // The single nearest relevant frame is a tie-breaker; many small frames cannot upstage it.
  const nearestConfirmed=valid.find(row=>row.confirmed);
  const strongConflict=nearestConfirmed?.dir!==direction||opposingScore>alignedScore;
  return {...base,status:'MIXED',mainFraction:strongConflict?.25:.5,counterFraction};
}
export function allocateConfluence(cap, result) {
  if(!Number.isFinite(cap)||cap<0)return null;
  const cents=Math.floor(cap*100+1e-8);
  const main=Math.floor(cents*result.mainFraction), alternative=Math.floor(cents*result.counterFraction);
  return {main:main/100,alternative:alternative/100,held:(cents-main-alternative)/100};
}
