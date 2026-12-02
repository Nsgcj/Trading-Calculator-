import test from 'node:test';
import assert from 'node:assert/strict';
import {riskPreview} from '../public/guide/risk-preview.mjs';
import {buildQuickSizeGrid} from '../public/quick-size.mjs';
const open={headroom:10,ideas:3,accounts:3,options:5,counter:50};
test('distance and dollar budget become available independently before advanced inputs',()=>{
 const empty=riskPreview();
 assert.equal(empty.trend,null);assert.match(empty.next,/current loss headroom/);
 const geom=riskPreview({entry:7401,invalidation:7380.5});
 assert.equal(geom.distance,20.5);assert.equal(geom.trend,null);
 const p=riskPreview(open);
 assert.deepEqual(p.trend,{available:3.33,perZone:.66,accountTotal:9.99});
 assert.equal(p.qty,null);assert.ok(p.outstanding.includes('safety cushion'));
});
test('known lower limits and prior losses constrain dollar estimates and totals',()=>{
 const p=riskPreview({...open,daily:8,reserve:2,exposure:1,prior:1});
 assert.equal(p.trend.available,1);
 assert.deepEqual(p.outstanding,[]);
 assert.equal(p.counter.available,0);
});
test('zone quantity can be previewed without targets only once prerequisites are in',()=>{
 const first={entry:7401,invalidation:7380.5,tick:.25,buffer:1,value:1,min:.0001,step:.0001,cost:.4,side:'long',weightShare:.2};
 const p={...open,noDaily:true,reserve:2,exposure:0,prior:0,first};
 const r=riskPreview(p);
 assert.equal(r.trend.perZone,.53);
 assert.equal(r.qty.stop,7380.25);assert.ok(r.qty.size>0);assert.ok(r.qty.size*r.qty.unitRisk<=2.66/5);
 assert.equal(riskPreview({...p,first:{...first,cost:''}}).qty,null);
 assert.equal(riskPreview({...p,noDaily:false}).qty,null);
 assert.equal(riskPreview({...p,first:{...first,min:1,step:1}}).qty.size,0);
});
test('Quick Size returns engine account budget before valid stop widths',()=>{
 const p=buildQuickSizeGrid({account:{equity:100,floor:90,reserve:2},stopDistances:[],riskFraction:.5});
 assert.equal(p.currentBudget,4);assert.equal(p.rows.length,0);
});

test('the screenshot inputs use $60 headroom unless a different limiter actually applies',()=>{
 const shown={headroom:60,reserve:0,ideas:3,options:1,accounts:1,counter:50,exposure:0,prior:0,noDaily:true};
 const r=riskPreview(shown);
 assert.equal(r.trend.available,20);
 assert.equal(r.counter.available,10);
 assert.equal(r.inputs.limitSource,'headroom');
 const capped=riskPreview({...shown,daily:10,noDaily:false});
 assert.equal(capped.trend.available,3.33);
 assert.equal(capped.inputs.total,60);
 assert.equal(capped.inputs.limitSource,'daily');
 assert.equal(capped.inputs.rawLimit,10);
});
