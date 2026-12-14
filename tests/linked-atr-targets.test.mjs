import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {atrTradeTargets} from '../public/atr-targets.mjs';
const atr={'15m':5,'1h':12,'4h':24};
test('entry and stop determine side and three target prices and reward multiples without a manual target',()=>{
 for(const [stop,direction,want] of [[95,'long',[105,112,124]],[105,'short',[95,88,76]]]){
  const r=atrTradeTargets({entry:100,stop,atr});
  assert.equal(r.direction,direction);assert.deepEqual(r.targets.map(row=>row.target),want);
  assert.deepEqual(r.targets.map(row=>row.rMultiple),[1,2.4,4.8]);assert.equal(r.outOfOrder,false);
 }
});
test('rejects wrong-side stops, target on wrong side of entry, invalid ATR or tick, and warns of unordered targets',()=>{
 assert.equal(atrTradeTargets({entry:100,stop:100,atr}).targets[0].status,'waiting');
 assert.equal(atrTradeTargets({entry:100,stop:105,side:'long',atr}).targets[0].status,'waiting');
 assert.equal(atrTradeTargets({entry:100,stop:95,heldLevel:90,atr}).targets[0].status,'not-profitable-side');
 assert.equal(atrTradeTargets({entry:100,stop:95,tick:0,atr}).targets[0].status,'invalid-tick');
 assert.equal(atrTradeTargets({entry:100,stop:95,atr:{'15m':-1}}).targets[0].status,'invalid');
 assert.equal(atrTradeTargets({entry:100,stop:95,atr:{'15m':12,'1h':5,'4h':24}}).outOfOrder,true);
 assert.equal(atrTradeTargets({entry:100,stop:95,tick:.25,atr:{'15m':1.13}}).targets[0].target,101.25);
});
test('calculator holds one entry and stop, three target selectors, and no duplicate side field',async()=>{
 const html=await readFile(new URL('../public/risk.html',import.meta.url),'utf8');
 const ticket=html.slice(html.indexOf('id="risk-reward" class="panel'),html.indexOf('id="universal-size" class="panel'));
 assert.equal((ticket.match(/id="rrEntry"/g)||[]).length,1);
 assert.equal((ticket.match(/id="rrStop"/g)||[]).length,1);
 assert.equal((ticket.match(/data-use-atr=/g)||[]).length,3);
 assert.doesNotMatch(ticket,/id="atrDirection"/);
 assert.match(ticket,/id="atr-targets"/);
});
