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
