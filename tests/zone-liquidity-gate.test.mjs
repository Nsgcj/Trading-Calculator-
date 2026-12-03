import test from 'node:test';
import assert from 'node:assert/strict';
import {liquidityGate,markedLiquidity} from '../public/guide/zones/liquidity-gate.mjs';
import {assessConfluence} from '../public/guide/zones/confluence.mjs';
const short={enabled:true,side:'short',target:7410,invalidation:7460};
test('a bearish reversal gate requires taking the marked high, not just touching it',()=>{
 assert.equal(liquidityGate({...short,extreme:7410}).pass,false);
 assert.equal(liquidityGate({...short,extreme:7410.25}).state,'swept');
 assert.equal(liquidityGate({...short,extreme:7460}).state,'invalidated');
 assert.equal(liquidityGate({...short,target:7470,extreme:7480}).state,'outside');
 assert.equal(liquidityGate({enabled:true,side:'long',target:100,invalidation:90,extreme:99}).state,'swept');
});
test('sweep and reversal confirmation both required, even with another supportive frame',()=>{
 const main={main:'daily',anchor:7322,invalidation:7674};
 const two={direction:'short',anchor:7392,invalidation:7460,status:'confirmed',liquidity:true,liquidityPrice:7410};
 const hourly={direction:'short',status:'confirmed'};
 assert.equal(assessConfluence({...main,observations:{'2h':two,'1h':hourly}}).status,'WAIT FOR SWEEP');
 const swept={...two,status:'forming',liquidityExtreme:7410.25};
 assert.equal(assessConfluence({...main,observations:{'2h':swept}}).status,'WAIT');
 assert.equal(assessConfluence({...main,observations:{'2h':{...swept,status:'confirmed'}}}).status,'ALIGNED');
});
test('only user-marked highs before invalidation are surfaced',()=>{
 const r=markedLiquidity({side:'short',anchor:7392,invalidation:7460,references:[{price:7480},{price:7390},{price:7420},{price:7400}]});
 assert.deepEqual(r.map(x=>x.price),[7400,7420]);
});
