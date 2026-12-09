import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_ACCOUNTS,DEFAULT_INSTRUMENTS} from '../public/engine.mjs';
import {bufferedStop,matchInstrument,planAccount,savedProfiles} from '../public/guide/zones/one-setup.mjs';
const vest={...DEFAULT_ACCOUNTS[0],verified:true};
const es={...DEFAULT_INSTRUMENTS.find(i=>i.id==='vest-es'),verified:true,quantityStep:.0001,minQuantity:.0001,takerFeeRate:.000025};
const mes=DEFAULT_INSTRUMENTS.find(i=>i.symbol==='MES');
const setup={entry:7401,invalidation:7380.50,zones:[{entry:7395,local:7392,target:7401},{entry:7388,local:7385,target:7395}],firstPullback:{local:7399,target:7409.50}};
test('one setup sizes every entry and all stops within the same idea budget',()=>{
 const r=planAccount({...setup,account:vest,instrument:es});
 assert.equal(r.drawdown,10);assert.equal(r.cap,3.33);assert.equal(r.perZone,1.11);
 assert.equal(r.stop,7380);assert.equal(r.rows[0].scalpStop,7398.75);
 assert.equal(r.rows[1].scalpStop,7391.75);
 for(const row of r.rows){assert.ok(row.intraday.quantity>0);assert.ok(row.scalp.quantity>0);}
 assert.ok(r.rows[0].single.quantity>r.rows[0].intraday.quantity);
 assert.ok(r.rows.reduce((n,z)=>n+Math.max(z.intraday.risk,z.scalp.risk),0)<=r.cap+1e-8);
});
test('perp position size is not applied to futures and selected limits are respected',()=>{
 const r=planAccount({...setup,account:{...vest,platform:'futures',dailyRemaining:4,noDailyLimit:false},instrument:mes});
 assert.equal(r.cap,1.33);assert.equal(r.rows[0].single.status,'BLOCKED');
 assert.equal(matchInstrument(vest,mes,DEFAULT_INSTRUMENTS).instrument.id,'vest-es');
 assert.equal(planAccount({...setup,account:vest,instrument:es,compatible:false}).rows,undefined);
 const capped=planAccount({...setup,account:{...vest,maxQuantity:.1},instrument:es});
 assert.ok(capped.rows.reduce((n,z)=>n+z.scalp.quantity,0)<=.1);
});
test('drawdown shows before price entry; invalid zones and overlapping scalp stop do not size',()=>{
 const r=planAccount({account:vest,instrument:es});
 assert.equal(r.cap,3.33);
 assert.match(r.next,/main entry/i);
 const bad=planAccount({...setup,account:vest,instrument:es,firstPullback:{local:7380.75},zones:[{entry:7379},{entry:7396},{entry:7396}]});
 assert.match(bad.rows[0].scalpNote,/would leave/);
 assert.match(bad.rows[1].next,/inside/);assert.match(bad.rows[3].next,/distinct/);
 assert.equal(bufferedStop('short',7380.50,.25,2),7381);
});
test('saved accounts and Vest roster are reused without overwriting existing state',()=>{
 const storage={getItem:key=>JSON.stringify(key==='chicken-man-riskdesk-v1'?{accounts:[{...vest,id:'saved-custom'}],accountId:'saved-custom'}:{accounts:[{...vest,id:'vest-account-saved',name:'Saved Vest'}]})};
 const r=savedProfiles(storage);
 assert.equal(r.accountId,'saved-custom');
 assert.ok(r.accounts.some(a=>a.id==='vest-account-saved'));
 assert.ok(r.accounts.some(a=>a.id==='saved-custom'));
});
test('an observed sweep can extend but never tighten the intraday stop',()=>{
 const r=planAccount({...setup,account:vest,instrument:es,wick:7379.25});
 assert.equal(r.stop,7378.75);
 assert.equal(r.rows[0].scalpStop,7398.75);
 assert.match(planAccount({...setup,account:vest,instrument:es,wick:7381}).next,/loss side/);
});

test('BOS anchor brackets the range but never creates an order',()=>{
 const setup={account:vest,instrument:es,anchor:7322.25,invalidation:7674.5,tradeRisk:3};
 const empty=planAccount({...setup,zones:[]});
 assert.equal(empty.side,'short');assert.equal(empty.stop,7675);assert.deepEqual(empty.rows,[]);
 assert.equal(empty.cap,3);
 const r=planAccount({...setup,zones:[{entry:7400},{entry:7500},{entry:7320}]});
 assert.equal(r.rows.length,3);
 assert.equal(r.rows[0].price,7400);
 assert.ok(r.rows[1].intraday.quantity>r.rows[0].intraday.quantity);
 assert.ok(r.rows[1].single.quantity>r.rows[1].intraday.quantity);
 assert.match(r.rows[2].next,/BOS-to-invalidation/);
});
test('manual dollar risk can tighten but cannot exceed intersecting account limits',()=>{
 const args={account:vest,instrument:es,anchor:7322.25,invalidation:7674.5,zones:[{entry:7400},{entry:7500}]};
 assert.equal(planAccount({...args,drawdownLimit:4,tradeRisk:7}).cap,4);
 assert.equal(planAccount({...args,drawdownLimit:50,tradeRisk:50}).cap,10);
 assert.equal(planAccount({...args,tradeRisk:0}).cap,0);
 assert.equal(planAccount({...args,tradeRisk:''}).cap,3.33);
});

test('setup tiers can only lower the shared cap, not move the stop',()=>{
 const acct={...vest,equity:1000,floor:940,reserve:10,committedRisk:10,dailyRemaining:5};
 const inputs={...setup,account:acct,instrument:es};
 assert.equal(planAccount({...inputs,riskTier:'medium'}).cap,2);
 assert.equal(planAccount({...inputs,riskTier:'high'}).cap,5);
 const capped=planAccount({...inputs,riskTier:'medium',tradeRisk:1});
 assert.equal(capped.cap,1);
 assert.equal(capped.stop,planAccount({...inputs,riskTier:'high'}).stop);
});
