import test from 'node:test';
import assert from 'node:assert/strict';
import { accountQuantityCap, sizePosition, DEFAULT_INSTRUMENTS, accountRiskSnapshot, verifiedAccountAt } from '../public/engine.mjs';
import { planSize } from '../public/desk-flow-model.mjs';
import { sizeStackPlan } from '../public/stack.mjs';
import { campaignProfileQuantityCap } from '../public/guide/zones/campaign/profiles.mjs';
import { captureSyncDocument, applySyncDocument } from '../public/account-sync-model.mjs';
import { planAccount } from '../public/guide/zones/one-setup.mjs';
const instrument=id=>DEFAULT_INSTRUMENTS.find(x=>x.id===id);
const account={id:'synthetic-futures-test',platform:'futures',equity:200000,floor:100000,maxMiniQuantity:9,maxMicroQuantity:90,committedRisk:0,noDailyLimit:true};
const inputs={account,entry:10000,side:'long',stopMode:'points',stopInput:1,targetMode:'none',riskFraction:.15,enforceSetupCap:true};
test('separate integer class limits, generic additional ceiling, unknown and mismatched contract fail closed',()=>{
 assert.equal(accountQuantityCap(account,instrument('f-nq')).maxQuantity,9);
 assert.equal(accountQuantityCap(account,instrument('f-mnq')).maxQuantity,90);
 assert.equal(accountQuantityCap(account,instrument('f-mng')).maxQuantity,90);
 assert.equal(accountQuantityCap({...account,maxQuantity:3},instrument('f-mnq')).maxQuantity,3);
 for(const a of [{...account,maxMicroQuantity:undefined},{...account,maxMiniQuantity:9.5},{...account,maxMicroQuantity:-1}]) assert.ok(accountQuantityCap(a,instrument('f-mnq')).error);
 for(const s of [instrument('vest-nq'),{...instrument('f-mnq'),symbol:'NQ'},{...instrument('f-mnq'),id:'custom-mnq'},{...instrument('f-mnq'),quantityStep:0.5}]) assert.ok(accountQuantityCap(account,s).error);
 assert.equal(accountQuantityCap({maxQuantity:.05},instrument('vest-nq')).maxQuantity,.05);
});
test('automatic and manual budget sizing never exceed class caps; risk remains bounded',()=>{
 for(const [id,qty] of [['f-nq',9],['f-mnq',90]]) {
  const s=instrument(id);
  const r=sizePosition({...inputs,instrument:s});
  assert.equal(r.quantity,qty);
  assert.ok(r.risk<=r.budget);
  assert.equal(sizePosition({...inputs,instrument:s,stopMode:'budget',plannedQuantity:qty+1}).status,'BLOCKED');
 }
 assert.equal(sizePosition({...inputs,instrument:instrument('f-mnq'),account:{...account,maxMicroQuantity:0}}).status,'BLOCKED');
});
test('universal sizing and planned quantity gate use the correct class',()=>{
 const f={type:'prop',equity:200000,room:100000,tier:'high',maxMiniQuantity:9,maxMicroQuantity:90,checkQty:91,enforceSetupCap:true};
 const levels={entry:10000,stop:9999,direction:'long'};
 const p=planSize(f,levels,instrument('f-mnq'));
 assert.equal(p.result.quantity,90);
 assert.equal(p.qtyOver,true);
 assert.equal(planSize({...f,checkQty:undefined},levels,instrument('f-nq')).result.quantity,9);
 assert.equal(planSize({...f,maxMiniQuantity:undefined},levels,instrument('f-nq')).state,undefined);
 const override=planSize({...f,checkQty:100,maxMiniQuantity:90,maxMicroQuantity:900,maxQty:500,profileLimits:{maxMiniQuantity:9,maxMicroQuantity:90,maxQuantity:9}},levels,instrument('f-mnq'));
 assert.equal(override.result.quantity,9);assert.equal(override.qtyOver,true);
 const blank=planSize({...f,checkQty:undefined,maxMiniQuantity:undefined,maxMicroQuantity:undefined,profileLimits:{maxMiniQuantity:9,maxMicroQuantity:90}},levels,instrument('f-mnq'));
 assert.equal(blank.result.quantity,90);
 assert.ok(planSize({...f,profileLimits:{maxMiniQuantity:9,maxMicroQuantity:null}},levels,instrument('f-mnq')).issue);
});
test('saved cap change invalidates verification, legacy no-cap snapshot remains unchanged',()=>{
 const legacy={...account,maxMiniQuantity:undefined,maxMicroQuantity:undefined,verified:true};
 const at=Date.now()-10;
 legacy.verification={at,snapshot:accountRiskSnapshot(legacy)};
 assert.equal(verifiedAccountAt(legacy),true);
 assert.equal(verifiedAccountAt({...legacy,maxMiniQuantity:9,maxMicroQuantity:90}),false);
});
test('zone splits divide one effective class cap and preserve the shared total',()=>{
 const setup={account,instrument:instrument('f-mnq'),entry:10000,invalidation:9990,zones:[{entry:9998},{entry:9996}],attempts:1,tradeRisk:15000,enforceSetupCap:true};
 const r=planAccount(setup);
 const sizes=r.rows.map(x=>x.intraday.quantity);
 assert.equal(sizes.length,3);assert.ok(sizes.every(x=>x<=30));assert.ok(sizes.reduce((a,b)=>a+b,0)<=90);
});

test('stack total class cap includes existing quantities and manual native cap is tighter',()=>{
 const base={...account,closedEquity:account.equity,key:'synthetic',name:'Test',entry:10002,stop:10000,existingSide:'long',existingQuantity:2,averageEntry:9999,mark:10001,riskFraction:.15};
 const run=(instrumentId, edits={})=>sizeStackPlan({side:'long',confirmed:true,accounts:[{...base,...edits,instrument:instrument(instrumentId)}]});
 assert.equal(run('f-mnq').rows[0].quantity,88);
 assert.equal(run('f-nq').rows[0].quantity,7);
 assert.equal(run('f-mnq',{maxQuantity:4}).rows[0].quantity,2);
 assert.equal(run('f-mnq',{maxQuantity:100,profileMaxQuantity:9}).rows[0].quantity,7);
 assert.ok(run('f-mnq',{maxMicroQuantity:-1}).errors.length);
});
test('campaign only tightens verified remaining capacity and preserves manual required check',()=>{
 assert.equal(campaignProfileQuantityCap(account,instrument('f-nq'),100).sizeLimit,9);
 assert.equal(campaignProfileQuantityCap(account,instrument('f-mnq'),100).sizeLimit,90);
 assert.equal(campaignProfileQuantityCap(account,instrument('f-mnq'),4).sizeLimit,4);
 assert.ok(campaignProfileQuantityCap(account,instrument('f-mnq'),'').error);
 assert.ok(campaignProfileQuantityCap(account,undefined,100).error);
});
test('sync backup roundtrip retains both optional class cap fields',()=>{
 const mem=(seed={})=>{const map=new Map(Object.entries(seed));return {get length(){return map.size},key:i=>[...map.keys()][i],getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};};
 const key='chicken-man-riskdesk-v1',source=mem({[key]:JSON.stringify({accounts:[account],modeFractions:{safe:.02,normal:.05}})}), target=mem();
 applySyncDocument(target,captureSyncDocument(source));
 const r=JSON.parse(target.getItem(key));
 assert.equal(r.accounts[0].maxMiniQuantity,9);
 assert.equal(r.accounts[0].maxMicroQuantity,90);
 assert.deepEqual(r.modeFractions,{safe:.02,normal:.05});
});
