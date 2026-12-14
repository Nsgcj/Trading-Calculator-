import {test} from 'node:test';
import assert from 'node:assert/strict';
import {atrFuturesSymbolMatches, normalizeAtrReading, normalizePlaybookRows, volatilityKey, volatilityMove} from '../public/volatility-context.mjs';
const market={instrument:'f-nq',symbol:'CME_MINI:NQH2027',timeframe:'4h'};
const at=Date.parse('2026-12-14T15:00:00Z');
const valid={...market,atr:10,closedAt:'2026-12-14T14:30:00Z'};
test('record exact market, instrument and timeframe and reject future or incomplete readings',()=>{
 assert.equal(volatilityKey(normalizeAtrReading(valid,at)),'f-nq|CME_MINI:NQH2027|4h');
 for(const variant of [{symbol:'NQ'},{timeframe:'2m'},{atr:0},{closedAt:'2026-12-14T15:00:01Z'}]){
   assert.equal(normalizeAtrReading({...valid,...variant},at),null);
 }
});
test('one ATR in dollars and scenario R use actual instrument value, size and costs',()=>{
 const x=volatilityMove({atr:10,pointValueUSD:20,quantity:2,stopDistance:5,targetDistance:20,costs:10});
 assert.deepEqual(x,{oneAtr:400,perUnit:200,stopAtr:.5,targetAtr:2,loss:210,reward:790,r:790/210});
 assert.equal(volatilityMove({atr:10,pointValueUSD:20,quantity:2,stopDistance:5,targetDistance:20,costs:NaN}).r,null);
 const noFx=volatilityMove({atr:.001,pointValueUSD:null,quantity:1,stopDistance:.002});
 assert.equal(noFx.oneAtr,null); assert.equal(noFx.stopAtr,2);
});
test('historical results use only ATR known at entry, preserve input net R and count exclusions',()=>{
 const csv='entryUtc,atrCloseUtc,atr,side,entry,exit,netR\n'
  +'2026-12-14T14:45:00Z,2026-12-14T14:30:00Z,10,long,100,112,1.1\n'
  +'2026-12-14T14:45:00Z,2026-12-14T14:30:00Z,10,short,100,95,0.4\n'
  +'2026-12-14T14:45:00Z,2026-12-14T14:46:00Z,10,short,100,95,9';
 assert.deepEqual(normalizePlaybookRows(csv, market,at),{count:2,excluded:1,meanAtr:.85,meanNetR:.75});
});

test('dated futures cannot borrow ATR from another root or continuous symbol',()=>{
 assert.equal(atrFuturesSymbolMatches('CME_MINI:NQH2027','NQ'),true);
 assert.equal(atrFuturesSymbolMatches('CME_MINI:NQH2027','MNQ'),false);
 assert.equal(atrFuturesSymbolMatches('CME_MINI:NQ1!','NQ'),false);
});
