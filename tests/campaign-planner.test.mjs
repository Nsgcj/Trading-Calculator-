import test from 'node:test';
import assert from 'node:assert/strict';
import {planCampaign,planBatch} from '../public/guide/zones/campaign/model.mjs';
const ok={side:'long',usableDrawdown:1000,capPct:12,realizedLoss:10,openRisk:10,workingRisk:10,parentActive:true,freshTrigger:true,verifiedPlan:true,localTF:'15m',triggerTF:'5m',parentTF:'4H',eventId:'reclaim-a',triggerFrom:'2026-12-18T14:30:00Z',triggerTime:'2026-12-18T14:35:00Z',reviewTime:'2026-12-18T14:36:00Z',entry:100,parentLow:96,parentHigh:106,localEdge:98,localStop:97,localTarget:105,parentEdge:96,parentStop:95,parentTarget:110,originalLocalStop:97,originalRunnerStop:95,tick:.25,minQty:1,qtyStep:1,pointUsd:2,unitCosts:1,partialPct:60,sizeLimit:100,setupAtr:2,parentAtr:4,localMultiple:2,parentMultiple:3};
const p=x=>planCampaign({...ok,...x});
test('limits shared risk to one cap and prices two independent stops',()=>{const r=p();assert.equal(r.state,'PLAN');assert.equal(r.budget.room,90);assert.equal(r.local.stop,97);assert.equal(r.runner.stop,95);assert.equal(r.totalRisk,r.local.risk+r.runner.risk);assert.ok(r.totalRisk<=90);assert.equal(r.firstOnlyR,(r.local.netAtTarget-r.runner.risk)/r.totalRisk);assert.equal(p({manualCap:95}).budget.cap,95);assert.equal(p({capPct:15.01}).state,'WAIT');});
test('charges cumulative realized losses and existing risks without credits',()=>{assert.equal(p({realizedLoss:30,openRisk:20,workingRisk:40}).budget.room,30);assert.equal(p({realizedLoss:120}).state,'SKIP');assert.equal(p({realizedLoss:-5}).state,'WAIT');});
test('de-duplicates overlapping 5m/15m triggers',()=>{const mark={id:'reclaim-a',from:'2026-12-18T14:30:00Z',time:'2026-12-18T14:35:00Z'};assert.equal(p({previousTriggers:[mark]}).state,'SKIP');assert.equal(p({eventId:'different',triggerTF:'15m',triggerTime:'2026-12-18T14:45:00Z',reviewTime:'2026-12-18T14:46:00Z',previousTriggers:[mark]}).state,'SKIP');assert.equal(p({eventId:'different',triggerFrom:'2026-12-18T14:40:00Z',triggerTime:'2026-12-18T14:45:00Z',reviewTime:'2026-12-18T14:46:00Z',previousTriggers:[mark]}).state,'PLAN');});
test('requires gates and disallows widening or promoting a failed leg',()=>{for(const change of [{parentActive:false},{freshTrigger:false},{verifiedPlan:false},{reviewTime:'2026-12-18T14:41:00Z'},{originalRunnerStop:''}])assert.equal(p(change).state,'WAIT');for(const change of [{localFailed:true},{localStop:96.75},{parentStop:94.75}])assert.equal(p(change).state,'SKIP');});
test('enforces price grid and mirrors the short structure',()=>{assert.equal(p({localStop:98}).state,'WAIT');assert.equal(p({entry:100.01}).state,'WAIT');assert.equal(p({parentTarget:104}).state,'WAIT');assert.equal(p({side:'short',parentLow:94,parentHigh:104,localEdge:102,localStop:103,localTarget:95,parentEdge:104,parentStop:105,parentTarget:90,originalLocalStop:103,originalRunnerStop:105}).state,'PLAN');});
test('keeps ATR advisory, with an explicit or undefined cutoff',()=>{const r=p();assert.equal(r.atr.candidate,104);assert.equal(r.local.target,105);assert.equal(r.parentAtr.candidate,112);assert.equal(r.runner.target,110);assert.equal(r.cutoff,null);assert.equal(p({parentTF:'2H'}).parentTF,'2H');assert.equal(p({parentTF:'15m'}).state,'WAIT');assert.equal(p({cutoffTime:'2026-12-18T14:36:00Z',cutoffSource:'Card deadline'}).state,'SKIP');assert.equal(p({cutoffTime:'2026-12-18T14:40:00Z',cutoffSource:'Card deadline'}).state,'PLAN');});
test('does not silently approve an infeasible runner or target',()=>{assert.equal(p({sizeLimit:1}).state,'SKIP');assert.equal(p({unitCosts:11}).state,'SKIP');});
test('whole futures contracts: one cannot split; two are 1 + 1; three at 2/3 are 2 + 1',()=>{const one=p({sizeLimit:1});assert.equal(one.state,'SKIP');const two=p({sizeLimit:2,partialPct:50});assert.equal(two.local.qty,1);assert.equal(two.runner.qty,1);const three=p({sizeLimit:3,partialPct:66.6667});assert.equal(three.local.qty,2);assert.equal(three.runner.qty,1);});
test('two separately labeled candidates cannot each allocate the same dollars',()=>{const first=p({sizeLimit:2,partialPct:50});const mark={id:'reclaim-a',from:ok.triggerFrom,time:ok.triggerTime,reserve:first.totalRisk,parentStop:first.runner.stop};const input={eventId:'reclaim-b',triggerFrom:'2026-12-18T14:40:00Z',triggerTime:'2026-12-18T14:45:00Z',reviewTime:'2026-12-18T14:46:00Z',previousTriggers:[mark],entry:101};const second=p(input);assert.equal(second.state,'PLAN');assert.equal(second.budget.room,90-first.totalRisk);assert.equal(second.riskIfBoth,first.totalRisk+second.totalRisk);assert.ok(second.riskIfBoth<=90);assert.equal(p({...input,originalRunnerStop:94.75,parentStop:94.75}).state,'SKIP');});
test('candidate must remain inside both edges of its parent zone and use loss-side invalidation',()=>{assert.equal(p({entry:106.25,localTarget:108}).state,'WAIT');assert.equal(p({parentLow:100.25}).state,'WAIT');assert.equal(p({parentLow:95}).state,'WAIT');assert.equal(p({entry:105,parentHigh:105,localTarget:108}).state,'PLAN');assert.equal(p({side:'short',entry:93.75,parentLow:94,parentHigh:104,localEdge:102,localStop:103,localTarget:92,parentEdge:104,parentStop:105,parentTarget:90,originalLocalStop:103,originalRunnerStop:105}).state,'WAIT');});
test('first reservation freezes the campaign dollar ceiling; a lower amount can still win',()=>{const row={id:'reclaim-a',from:ok.triggerFrom,time:ok.triggerTime,reserve:18,cap:120,parentStop:95};const input={eventId:'reclaim-b',triggerFrom:'2026-12-18T14:40:00Z',triggerTime:'2026-12-18T14:45:00Z',reviewTime:'2026-12-18T14:46:00Z',previousTriggers:[row]};assert.equal(p({...input,capPct:15,usableDrawdown:2000}).budget.cap,120);assert.equal(p({...input,capPct:10}).budget.cap,100);});

const zones=[{label:'FVG',type:'fvg',sourceTF:'15m',low:99.5,high:100.5,entry:100,weight:1,localEdge:98,localStop:97,localTarget:105},
 {label:'OB',type:'ob',sourceTF:'5m',low:100.25,high:101.25,entry:101,weight:1,localEdge:99,localStop:98,localTarget:105},
 {label:'Liquidity',type:'liquidity',sourceTF:'30m',low:102,high:102,entry:102,weight:1,localEdge:100,localStop:99,localTarget:106}];
test('equal dollar risk without borrowing from an undersized or invalid row',()=>{
 const z=zones.map(q=>({...q}));z[2].localStop=103;
 const r=planBatch({...ok,capPct:15,freshTrigger:false},z);assert.equal(r.state,'PREVIEW');assert.equal(r.budget.room,120);
 assert.deepEqual(r.rows.map(q=>q.allowance),[40,40,40]);assert.equal(r.rows[2].qty,0);
 assert.equal(r.rows[0].overlapWith[0],2);assert.equal(r.rows[1].overlapWith[0],1);
 assert.ok(r.newRisk<=80);assert.equal(r.capCharge,r.newRisk+30);
 assert.equal(r.allFillStops,r.newRisk+20);assert.ok(r.newFees>=0);assert.ok(r.newFees<=r.newRisk);
 assert.ok(r.rows[1].localQty>=1);assert.ok(r.rows[1].runnerQty>=1);
});
test('weights, zero row, liquidity point, native increments and combined quantity',()=>{
 const r=planBatch({...ok,capPct:15,sizeLimit:10,qtyStep:.1,minQty:.1},[{...zones[0],weight:2},{...zones[1],weight:0},{...zones[2],weight:1}]);
 assert.deepEqual(r.rows.map(q=>q.allowance),[80,0,40]);
 assert.equal(r.rows[1].qty,0);assert.equal(r.rows[2].width,0);assert.ok(r.rows[2].qty>0);
 assert.ok(Math.abs(r.rows[2].localQty/.1-Math.round(r.rows[2].localQty/.1))<1e-8);
 assert.ok(r.newQty<=10);
 const no=planBatch(ok,[{...zones[0],type:'ob',low:100,high:100},{...zones[1],high:110}]);assert.equal(no.rows[0].qty,0);assert.equal(no.rows[1].qty,0);
});
test('frozen cap, reserves and prior loss each debit once',()=>{
 const row={id:'prior',from:ok.triggerFrom,time:ok.triggerTime,reserve:20,cap:100,parentStop:95,parentLow:96,parentHigh:106,parentTF:'4H',side:'long'};
 const r=planBatch({...ok,capPct:15,previousTriggers:[row]},zones);assert.equal(r.budget.cap,100);assert.equal(r.budget.room,50);
 assert.ok(r.capCharge<=100);assert.equal(r.capCharge,r.newRisk+50);assert.equal(r.allFillStops,r.newRisk+40);
});
test('staged allowance never replaces fresh trigger or enlarges size',()=>{
 const stage={allowance:40,qtyCap:4};
 assert.equal(planCampaign({...ok,freshTrigger:false},stage).state,'WAIT');
 const r=planCampaign(ok,stage);assert.equal(r.state,'PLAN');assert.ok(r.totalRisk<=40);assert.ok(r.local.qty+r.runner.qty<=4);
 assert.equal(planCampaign(ok,{allowance:5,qtyCap:1}).state,'SKIP');
 assert.equal(planBatch({...ok,capPct:16},zones).state,'WAIT');
});
test('explicit stops, cutoff and display distances',()=>{
 const r=planBatch(ok,zones);assert.equal(r.rows[0].width,1);assert.equal(r.rows[0].distances.invalidation,4);assert.equal(r.rows[0].distances.localStop,3);assert.equal(r.rows[0].distances.parentStop,5);
 const old=planBatch({...ok,cutoffTime:'2026-12-18T14:36:00Z',cutoffSource:'card'},zones);
 assert.equal(old.newRisk,0);assert.ok(old.rows.every(q=>q.state==='SKIP'));
});
