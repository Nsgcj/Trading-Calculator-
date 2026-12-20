import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignBudget,planCampaign,planBatch} from '../public/guide/zones/campaign/model.mjs';
import {checkActualFill,projectFills,rankNextCandidates} from '../public/guide/zones/campaign/fills.mjs';
const ctx={side:'long',parentActive:true,verifiedPlan:true,reviewTime:'2026-12-18T14:36:00Z',parentLow:80,parentHigh:110,parentEdge:80,parentStop:76,parentTarget:130,parentTF:'4H',localTF:'15m',tick:.25,qtyStep:1,pointUsd:1,swingScale:true,usableDrawdown:2000,capPct:15,openRisk:0,workingRisk:0,realizedLoss:0};
const r0={id:'FVG-1',label:'FVG',side:'long',entry:100,reserve:25,allowance:25,cap:300,drawBasis:2000,policy:'swing',parentLow:80,parentHigh:110,parentStop:76,parentTF:'4H',parentTarget:130,pointUsd:1,tick:.25,step:1,unitCosts:1,
 expiresAt:'2026-12-18T14:40:00Z',parts:{local:{qty:0,stop:null,risk:0},runner:{qty:1,stop:76,risk:25}}};
const baseFill={fillId:'fill-1',source:'FVG',price:101,time:'2026-12-18T14:35:00Z',localQty:0,runnerQty:1,runnerStop:76,cost:1,working:'yes',verified:true};
test('actual worse fill replaces planned $25 with actual $26 and preserves cap',()=>{
 const actual=checkActualFill(baseFill,ctx,r0);assert.equal(actual.state,'RECORDED');assert.equal(actual.fill.risk,26);
 const l=projectFills([r0],[actual.fill],300,40);assert.equal(l.rows[0].reserve,0);assert.equal(l.actualOpenRisk,26);assert.equal(l.actualAvg,101);
 const b=campaignBudget({...ctx,previousTriggers:l.rows,actualOpenRisk:l.actualOpenRisk,ledgerCap:l.baseCap});assert.equal(b.committed,26);assert.equal(b.room,274);assert.equal(l.problems.length,1);
});
test('partial fill keeps only remaining working quantity, canceled remainder released',()=>{
 const r={...r0,reserve:50,allowance:60,parts:{...r0.parts,runner:{qty:2,stop:76,risk:50}}};
 const yes=checkActualFill(baseFill,ctx,r).fill;const l=projectFills([r],[yes],300);assert.equal(l.rows[0].reserve,25);
 const no=checkActualFill({...baseFill,working:'no'},ctx,r).fill;const x=projectFills([r],[no],300);assert.equal(x.rows[0].reserve,0);assert.equal(x.actualOpenRisk,26);
 const rr=campaignBudget({...ctx,previousTriggers:l.rows,actualOpenRisk:l.actualOpenRisk});assert.equal(rr.committed,51);
});
test('manual whole runner and worse gap recorded without renewed buying power',()=>{
 const actual=checkActualFill({...baseFill,price:125},ctx,null);assert.equal(actual.fill.risk,50);
 const l=projectFills([], [actual.fill],40,40);
 const b=campaignBudget({...ctx,actualOpenRisk:l.actualOpenRisk,ledgerCap:40});assert.equal(b.room,0);assert.equal(b.committed,50);assert.ok(l.problems.length>=1);
 assert.equal(planCampaign({...ctx,actualOpenRisk:50,fillBookHold:true}).state,'SKIP');
 assert.equal(checkActualFill({...baseFill,runnerQty:.5},ctx,null).state,'WAIT');
});
test('duplicate fill IDs and wrong matching stop rejected; crossed stop held',()=>{
 const f=checkActualFill(baseFill,ctx,r0).fill;
 assert.equal(checkActualFill(baseFill,ctx,r0,[f]).state,'WAIT');
 assert.equal(checkActualFill({...baseFill,runnerStop:75},ctx,r0).state,'WAIT');
 const past=checkActualFill({...baseFill,price:75},ctx,r0).fill;
 assert.equal(past.protective,false);assert.ok(projectFills([r0],[past]).problems.length);
});
test('next candidate offers improved average but charges its incremental risk; expired/unconfirmed excluded',()=>{
 const f=checkActualFill(baseFill,ctx,null).fill;
 const r={...r0,label:'OB',id:'OB-1',entry:98,reserve:23,allowance:25,parts:{...r0.parts,runner:{qty:1,stop:76,risk:23}}};
 const expired={...r,id:'Old OB',label:'Old OB',entry:90,expiresAt:'2026-12-18T14:35:00Z'};
 const l=projectFills([r,expired],[f],300,40);const budget=campaignBudget({...ctx,previousTriggers:l.rows,actualOpenRisk:l.actualOpenRisk,ledgerCap:300});
 const rows=rankNextCandidates({input:ctx,ledger:l,budget,batchRows:[{label:'Waiting',state:'PREVIEW',entry:92,qty:1,risk:17}]});
 assert.equal(rows.best.label,'OB');assert.equal(rows.best.before,101);assert.equal(rows.best.after,99.5);assert.equal(rows.best.modeledOpen,49);assert.equal(rows.best.incrementalRisk,23);
 assert.equal(rows.rows.find(x=>x.label==='Old OB').status,'EXPIRED');assert.equal(rows.rows.find(x=>x.label==='Waiting').status,'UNCONFIRMED');
 assert.equal(rankNextCandidates({input:{...ctx,parentActive:false},ledger:l,budget}).best,null);
});
test('swing 2% frozen per first and optional add while a 4H trigger requires named policy approval',()=>{
 const x={...ctx,usableDrawdown:1000,entry:100,localEdge:96,localStop:95,localTarget:110,parentStop:79,parentEdge:80,originalRunnerStop:79,
  minQty:1,partialPct:50,sizeLimit:100,unitCosts:1,freshTrigger:true,triggerTF:'15m',eventId:'new',triggerFrom:'2026-12-18T14:20:00Z',triggerTime:'2026-12-18T14:35:00Z'};
 assert.equal(campaignBudget(x).perEntryMax,20);assert.equal(campaignBudget({...x,usableDrawdown:2000,ledgerDrawBasis:1000}).perEntryMax,20);
 assert.equal(planCampaign(x).state,'SKIP'); // minimum two legs together cost > $20
 const roomy={...x,usableDrawdown:3000,triggerTF:'4H',triggerFrom:'2026-12-18T10:35:00Z'};
 assert.equal(planCampaign(roomy).state,'WAIT');assert.equal(planCampaign({...roomy,ownerTriggerApproved:true}).state,'WAIT');
 const approved=planCampaign({...roomy,ownerTriggerApproved:true,triggerPlaybook:'approved swing box'});
 assert.equal(approved.state,'PLAN');assert.ok(approved.totalRisk<=60);
 const preview=planBatch({...roomy,usableDrawdown:1000},[{type:'fvg',low:99,high:101,entry:100,localEdge:96,localStop:95,localTarget:110}]);
 assert.equal(preview.rows[0].allowance,20);assert.equal(preview.rows[0].qty,0);
});
test('conditional unconfirmed watch and actual outside fill risk are distinct',()=>{
 const fill=checkActualFill(baseFill,ctx,null).fill;
 const r={...r0,label:'Signed candidate',entry:98,reserve:23,parts:{...r0.parts,runner:{qty:1,stop:76,risk:23}}};
 const l=projectFills([r],[fill],300,40),b=campaignBudget({...ctx,previousTriggers:l.rows,actualOpenRisk:l.actualOpenRisk});
 const w={label:'Unconfirmed deeper OB',entry:90,state:'PREVIEW',qty:1,risk:15,fees:1};
 const fit=rankNextCandidates({input:ctx,ledger:l,budget:b,batchRows:[w,{...w,label:'Unsafe',entry:85,risk:900}]});
 assert.equal(fit.best.label,'Signed candidate');assert.equal(fit.bestWatch.label,'Unconfirmed deeper OB');assert.equal(fit.bestWatch.status,'UNCONFIRMED');
 assert.equal(rankNextCandidates({input:{...ctx,cutoffTime:'2026-12-18T14:35:00Z'},ledger:l,budget:b,batchRows:[w]}).bestWatch,null);
 const outside=checkActualFill({...baseFill,price:111},ctx,null);assert.equal(outside.state,'RECORDED');assert.equal(outside.fill.risk,36);
 const over=projectFills([], [outside.fill],300,40);assert.equal(over.actualOpenRisk,36);assert.equal(over.problems.length,1);
});
