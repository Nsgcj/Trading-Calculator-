import test from 'node:test';
import assert from 'node:assert/strict';
import {planZones,splitExits} from '../public/guide/zones.mjs';
const scenario={style:'intraday',side:'long',invalidation:7380.5,low:7380.5,high:7438.5,tpBasis:'mid',tp2Basis:'edge',buffer:1,
 profile:{headroom:10,daily:'',reserve:2,attempts:3,exposure:0,prior:0,count:3},
 spec:{tick:.25,value:1,min:.0001,step:.0001,cost:.4},
 zones:[7401,7399,7395,7391,7386].map((entry,i)=>({entry,tag:'Zone '+i,weight:1})),trim:50};
test('your shared long example sizes all fills inside the per-account idea cap and keeps exact splits',()=>{
 const r=planZones(scenario);
 assert.equal(r.status,'MATH CHECKED');
 assert.equal(r.ideaCap,2.66);
 assert.equal(r.firstDistance,20.5);
 assert.deepEqual(r.shared,{inv:7380.5,stop:7380.25,tp1:7409.5,tp2:7438.5});
 assert.ok(r.risk<=r.room);
 assert.equal(r.exits.tp1,r.totalQ*.75);
 assert.equal(r.exits.exact,true);
 assert.ok(r.rows[0].trim.q>0);
 assert.equal(r.combinedRisk,Number((r.risk*3).toPrecision(12)));
});
test('actual CME MES minimum exceeds the full idea cap, even before fees',()=>{
 const r=planZones({...scenario,spec:{tick:.25,value:5,min:1,step:1,cost:0}});
 assert.equal(r.status,'NO TRADE');
 assert.equal(r.minFirstRisk,103.75);
 assert.match(r.text,/entire idea cap/);
});
test('blank levels, zero reserve and duplicated zones never produce a tradeable model',()=>{
 assert.equal(planZones({...scenario,zones:[{entry:7401,weight:1},{entry:'',weight:1}]}).status,'WAIT');
 assert.equal(planZones({...scenario,profile:{...scenario.profile,reserve:0}}).status,'WAIT');
 const r=planZones({...scenario,zones:[{entry:7401,weight:1},{entry:7401,weight:1}]});
 assert.equal(r.status,'NO TRADE');
});
test('scalp ignores the higher-timeframe invalidation and uses entry-zone references only',()=>{
 const r=planZones({...scenario,style:'scalp',zones:[{entry:7401,inv:7400,tp1:7403,tp2:7405,weight:1},{entry:7399,inv:7398,tp1:7401,tp2:7403,weight:1}]});
 assert.equal(r.status,'MATH CHECKED');
 assert.equal(r.shared,null);
 assert.equal(r.rows[0].stop,7399.75);
 assert.equal(r.rows[1].stop,7397.75);
 assert.equal(r.rows[1].tp2,7403);
 assert.equal(r.rows[0].exits.exact,true);
 assert.equal(planZones({...scenario,style:'scalp'}).status,'WAIT');
});
test('short buffer goes above invalidation and TP2 goes toward the bottom or chosen level',()=>{
 const short={...scenario,side:'short',invalidation:7438.5,zones:[{entry:7416,weight:1},{entry:7420,weight:1}]};
 const r=planZones(short);
 assert.equal(r.status,'MATH CHECKED');
 assert.deepEqual(r.shared,{inv:7438.5,stop:7438.75,tp1:7409.5,tp2:7380.5});
 assert.equal(planZones({...scenario,tp2Basis:'fixed',fixed:7431.25}).shared.tp2,7431.25);
});
test('prior loss is never credited to the remaining idea risk',()=>{
 const r=planZones({...scenario,profile:{...scenario.profile,headroom:9,prior:1}});
 assert.equal(r.ideaCap,2.66);
 assert.equal(r.room,1.66);
 assert.ok(r.risk+1<=2.66);
 assert.equal(splitExits(.0002,.0001,.0001),null);
});
test('do not round up to make partial exits work',()=>{
 const r=planZones({...scenario,spec:{tick:.25,value:1,min:.02,step:.02,cost:.4}});
 assert.equal(r.status,'NO TRADE');
 assert.match(r.text,/exact|allocation/);
});

test('three-input allocation compares both policies without assigning a trend',async()=>{
 const {quickAllocation}=await import('../public/guide/zones.mjs');
 const r=quickAllocation({entry:7401,invalidation:7380.5,options:5,profile:scenario.profile});
 assert.equal(r.side,'long');assert.equal(r.distance,20.5);
 assert.equal(r.alignment,null);
 assert.deepEqual([r.trend.ideaCap,r.trend.perZone,r.trend.unassigned],[2.66,.53,.01]);
 assert.deepEqual([r.counter.ideaCap,r.counter.perZone,r.counter.unassigned],[1.33,.26,.03]);
});
test('the 30m, 15m or 5m frame classifies a 1m scalp and unclear stays unclassified',async()=>{
 const {quickAllocation}=await import('../public/guide/zones.mjs');
 const spec={entry:7390,invalidation:7401,options:3,profile:scenario.profile};
 for(const frame of ['30m','15m','5m']){
  assert.equal(quickAllocation({...spec,frame,structure:'down'}).alignment,'trend');
  assert.equal(quickAllocation({...spec,frame,structure:'up'}).alignment,'counter');
  assert.equal(quickAllocation({...spec,frame,structure:'unclear'}).alignment,null);
 }
 assert.equal(quickAllocation({...spec,frame:'1m',structure:'up'}).alignment,null);
 assert.ok(quickAllocation({...spec,options:0}).error);
 assert.ok(quickAllocation({...spec,invalidation:7390}).error);
});
test('countertrend percentage is applied before prior loss, and zero disables sizing',()=>{
 const sized=planZones({...scenario,policyPercent:50});
 assert.equal(sized.ideaCap,1.33);
 assert.ok(sized.risk<=1.33);
 const stopped=planZones({...scenario,policyPercent:0});
 assert.equal(stopped.status,'NO TRADE');
 const afterLoss=planZones({...scenario,policyPercent:50,profile:{...scenario.profile,headroom:9,prior:1}});
 assert.equal(afterLoss.ideaCap,1.33);
 assert.equal(afterLoss.room,.33);
 const belowReserve=planZones({...scenario,profile:{...scenario.profile,headroom:1,prior:8}});
 assert.equal(belowReserve.status,'NO TRADE');
});

const contextFixture={
 dailySetup:'bullish',dailyTrend:'up',h4Setup:'bullish',h4Trend:'up',
 source:'higher',higher:{entry:7401,invalidation:7380.5,options:5},
 localFrame:'15m',m15Setup:'bearish',m30Setup:'bullish',
 local:{entry:7400,invalidation:7406,options:2},profile:scenario.profile,counterPercent:50
};
test('Daily and 4H are collected and checked separately before selecting a scalp map',async()=>{
 const {scalpContext}=await import('../public/guide/zones.mjs');
 assert.match(scalpContext({...contextFixture,h4Setup:''}).reason,/Record the Daily and 4H/);
 assert.match(scalpContext({...contextFixture,h4Trend:'down'}).reason,/trends conflict/);
 const r=scalpContext(contextFixture);
 assert.equal(r.alignment,'trend');assert.equal(r.frame,'Daily / 4H');assert.equal(r.count,5);
 assert.equal(r.entry,7401);assert.equal(r.invalidation,7380.5);
});
test('higher-timeframe bias cannot turn a countertrend side into a higher-timeframe setup map',async()=>{
 const {scalpContext}=await import('../public/guide/zones.mjs');
 const against=scalpContext({...contextFixture,dailyTrend:'down',h4Trend:'down'});
 assert.match(against.reason,/against the Daily\/4H trend.*separate/);
 assert.equal(against.alignment,null);
});
test('a separate scalp uses only its chosen lower map and the higher trend to size risk',async()=>{
 const {scalpContext}=await import('../public/guide/zones.mjs');
 const k={...contextFixture,source:'local'};
 const r=scalpContext(k);
 assert.equal(r.alignment,'counter');assert.equal(r.entry,7400);assert.equal(r.invalidation,7406);
 assert.equal(r.counter.ideaCap,1.33);assert.equal(r.count,2);
 assert.equal(r.framesDisagree,true);
 assert.equal(scalpContext({...k,higher:undefined,dailySetup:'unclear'}).alignment,'counter');
 assert.match(scalpContext({...k,localFrame:'30m'}).reason,/does not match/);
 assert.match(scalpContext({...k,higher:k.local}).reason,/cannot reuse/);
 assert.match(scalpContext({...k,local:{entry:'',invalidation:'',options:2}}).reason,/Separate 30m \/ 15m setup/);
});
