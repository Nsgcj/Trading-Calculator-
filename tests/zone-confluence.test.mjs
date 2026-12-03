import test from 'node:test';
import assert from 'node:assert/strict';
import {assessConfluence, allocateConfluence,lowerFrames} from '../public/guide/zones/confluence.mjs';
const setup={main:'daily',anchor:7322.25,invalidation:7674.50};
const bull={direction:'long',status:'confirmed',anchor:7400,invalidation:7350};
const bear={direction:'short',status:'confirmed',anchor:7400,invalidation:7450};
test('opposing 4H context does not flip a Daily short or size an unconfirmed main idea',()=>{
 const r=assessConfluence({...setup,observations:{'4h':bull}});
 assert.equal(r.direction,'short');
 assert.equal(r.status,'WAIT');
 assert.equal(r.opposingScore,4);
 assert.deepEqual(allocateConfluence(100,r),{main:0,alternative:25,held:75});
});
test('lower bullish pullback still forming does not receive a countertrend allocation',()=>{
 const r=assessConfluence({...setup,observations:{'4h':{...bull,status:'forming'},'15m':bear}});
 assert.equal(r.status,'MIXED');
 assert.equal(r.opposingScore,2);
 assert.deepEqual(allocateConfluence(100,r),{main:25,alternative:0,held:75});
});
test('consensus cannot increase the account cap; higher or equal frames are ignored',()=>{
 let r=assessConfluence({...setup,observations:{daily:bull,weekly:bull,'4h':bear,'30m':bear}});
 assert.equal(r.status,'ALIGNED');
 assert.equal(r.alignedScore,6);
 assert.deepEqual(allocateConfluence(.99,r),{main:.99,alternative:0,held:0});
 r=assessConfluence({...setup,main:'4h',observations:{daily:bull,'4h':bull}});
 assert.equal(r.status,'UNSCORED');
 assert.ok(lowerFrames('4h').every(([id])=>id!=='daily'));
});
test('conflicting geometry never becomes confirmed evidence; cent rounding stays inside cap',()=>{
 const r=assessConfluence({...setup,observations:{'4h':{...bull,invalidation:7450}}});
 assert.equal(r.status,'CHECK LEVELS');
 assert.deepEqual(allocateConfluence(.99,r),{main:0,alternative:0,held:.99});
});
