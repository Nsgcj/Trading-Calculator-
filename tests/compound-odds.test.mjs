import assert from 'node:assert/strict';
import test from 'node:test';
import {modelCompoundOdds,profitNeeded} from '../public/compound-odds.mjs';
const example={room:10,goal:1,win:.5,reward:1,pace:1};
test('deadline odds match one-trade arithmetic; the best viable tier uses the least loss budget on a true tie',()=>{
 const w=modelCompoundOdds(example).windows[0];
 assert.equal(w.trades,1);
 assert.equal(w.best.label,'Normal 2');
 assert.equal(w.best.joint,.5);
 assert.equal(w.best.active,1);
 assert.equal(w.requiredAverage,1);
 assert.equal(w.rows[0].joint,0);
});
test('a cutoff removes paths before ranking even if a later trade might recover',()=>{
 const w=modelCompoundOdds({...example,pace:2,goal:0.1,cutoff:9.39,survival:.8}).windows[0];
 const high=w.rows.at(-1);
 assert.equal(high.active,.5);
 assert.equal(high.joint,.25);
 assert.equal(w.best.active,1);
});
test('test all scheduled gates, optional compounding, and an impossible short-term goal',()=>{
 const out=modelCompoundOdds({...example,goal:1000,pace:10,capStyle:'compound',customDays:120});
 assert.deepEqual(out.windows.map(w=>w.days),[7,14,21,30,60,90,120]);
 assert.equal(out.windows[0].best,null);
 assert.equal(out.windows[0].rows[8].need,null);
 assert.equal(modelCompoundOdds({...example,pace:0}),null);
});

test('payout comparison accounts for both the gross split and a retained buffer',()=>{
 assert.equal(profitNeeded({room:110,goal:95,earned:100,split:.95,reserve:10}),0);
 assert.equal(profitNeeded({room:110,goal:95,earned:100,split:.95,reserve:20}),10);
 assert.equal(profitNeeded({room:10,goal:95,earned:0,split:.95,reserve:10}),100);
 assert.equal(profitNeeded({room:10,goal:100,earned:20}),80);
});

test('touching the goal before a deadline includes paths that give it back',()=>{
 const out=modelCompoundOdds({...example,pace:2,goal:1,survival:0});
 const row=out.windows[0].rows.find(row=>row.label==='Normal 2');
 assert.equal(row.active,1);
 assert.equal(row.joint,.25);
 assert.equal(row.hit,.5);
 assert.ok(out.windows.find(w=>w.days===90).rows[4].hit>=row.hit);
});

test('all nine compare at 30, 60, and 90 days and invalid minimum-size scenarios are excluded',()=>{
 const out=modelCompoundOdds({...example, minimum: 1.5, pace: 5});
 const compare=out.windows.filter(w=>[30,60,90].includes(w.days));
 assert.deepEqual(compare.map(w=>w.trades),[21,42,64]);
 assert.ok(compare.every(w=>w.rows.length===9));
 assert.ok(compare.every(w=>w.rows[0].blocked && w.rows[0].active===null));
 assert.ok(compare.every(w=>!w.best || w.best.risk>=1.5));
 assert.equal(modelCompoundOdds({...example,minimum:-1}),null);
});
