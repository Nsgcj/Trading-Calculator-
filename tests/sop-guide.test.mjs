import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assess, hydrate } from '../public/guide/model.mjs';
const base={
 account:'prop',horizon:'intraday',rules:'Static, account window verified',ruleSource:'Firm dashboard',verified:true,
 remaining:'100',daily:'80',exposure:'10',reserve:'5',
 symbol:'MNQ example',market:'index',session:'New York',why:'Example catalyst',invalidates:'Loss of structure',bias:'bullish',structure:'Hourly trend up',
 side:'long',map:'Frozen prior session map',zone:'bull',proofFrame:'30m',trigger:'30m close and held retest',
 entry:'100',stop:'92',target:'118',exitPlan:'Close at target/stop within session',
 ideaCap:'30',pointValue:'2',tickSize:'.25',min:'1',lotStep:'1',quantity:'1',costPerUnit:'1',realized:'0',minReward:'1.5',specVerified:true
};
const cm={direction:'long',conflict:'aligned',clock:'Window and flat times checked',clockState:'pass',play:'P2',playState:'pass'};
test('blank and corrupted storage default to separate Fundamental and CM drafts',()=>{
 const h=hydrate('{broken');
 assert.equal(h.mode,'fundamental'); assert.equal(assess(h.plans.fundamental,h.mode).status,'WAIT');
 h.plans.fundamental.entry2='99'; assert.equal(h.plans.cm.entry2,'');
 const roundTrip=hydrate(JSON.stringify(h));assert.equal(roundTrip.plans.fundamental.entry2,'99');assert.equal(roundTrip.plans.cm.entry2,'');
});
test('computes combined risk, costs, target and first leg ceiling',()=>{
 const r=assess({...base,entry2:'97',quantity2:'1',entry2Proof:'Second retest'},'fundamental');
 assert.equal(r.status,'PLAN COMPLETE');assert.equal(r.headroom,65);assert.equal(r.risk,28);assert.equal(r.reward,76);assert.equal(r.maxFirst,1);
});
test('charges prior losses to the idea without counting them again against current account headroom',()=>{
 const r=assess({...base,remaining:'17',daily:'17',exposure:'0',reserve:'0',realized:'10'},'fundamental');
 assert.equal(r.allowed,27);assert.equal(r.risk,27);assert.equal(r.maxFirst,1);
 assert.equal(assess({...base,realized:'14'},'fundamental').status,'NO TRADE');
});
test('refuses impossible size, invalid tick and target, and wrong structural stop',()=>{
 assert.equal(assess({...base,ideaCap:'16'},'fundamental').maxFirst,0);
 assert.equal(assess({...base,ideaCap:'16'},'fundamental').status,'NO TRADE');
 assert.equal(assess({...base,entry:'100.1'},'fundamental').status,'NO TRADE');
 assert.equal(assess({...base,stop:'101'},'fundamental').status,'NO TRADE');
 assert.equal(assess({...base,target:'102'},'fundamental').status,'NO TRADE');
 assert.equal(assess({...base,quantity:'1.2'},'fundamental').status,'NO TRADE');
});
test('perpetual accounts accept verified fractional size but not unknown instrument specs',()=>{
 const p={...base,account:'perp',min:'.001',lotStep:'.001',quantity:'.005'};
 assert.equal(assess(p,'fundamental').status,'PLAN COMPLETE');
 assert.equal(assess({...p,specVerified:false},'fundamental').status,'WAIT');
});
test('CM relies on approved play and matching Blueprint direction, not the standalone map',()=>{
 const p={...base,...cm,map:'',zone:'',proofFrame:''};
 assert.equal(assess(p,'cm').status,'PLAN COMPLETE');
 assert.equal(assess({...p,playState:''},'cm').status,'WAIT');
 assert.equal(assess({...p,conflict:'unresolved'},'cm').status,'WAIT');
 assert.equal(assess({...p,direction:'short'},'cm').status,'NO TRADE');
 assert.equal(assess({...p,clockState:'blocked'},'cm').status,'NO TRADE');
 assert.equal(assess({...p,entry2:'98'},'cm').status,'NO TRADE');
});
