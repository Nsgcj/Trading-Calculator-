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

test('setup-origin ATR makes 4H TP1 and extends two targets, without changing the stop', async () => {
  const { setupAtrDistances, atrTradeTargets } = await import('../public/atr-targets.mjs');
  const result = atrTradeTargets({entry:1000,stop:1025,tick:.01,atr:setupAtrDistances('4h',80)});
  assert.equal(result.direction,'short');
  assert.deepEqual(result.targets.map(row=>row.target),[920,880,840]);
  assert.equal(result.outOfOrder,false);
});

test('setup ladder validates reading and supports a daily long', async () => {
  const { setupAtrDistances, atrTradeTargets } = await import('../public/atr-targets.mjs');
  const base={entry:100,stop:95};
  assert.deepEqual(atrTradeTargets({...base,atr:setupAtrDistances('1d',10)}).targets.map(row=>row.target),[110,115,120]);
  assert.ok(atrTradeTargets({...base,atr:setupAtrDistances('1d',NaN)}).targets.every(row=>row.status==='invalid'));
  assert.ok(atrTradeTargets({...base,atr:setupAtrDistances('',10)}).targets.every(row=>row.status==='missing'));
});

test('setup and execution ladders share exact multipliers but independent readings', async () => {
 const { setupAtrDistances } = await import('../public/atr-targets.mjs');
 const base = {entry:100,stop:98};
 assert.deepEqual(atrTradeTargets({...base,atr:setupAtrDistances('4h',4)}).targets.map(r=>r.target), [104,106,108]);
 assert.deepEqual(atrTradeTargets({...base,atr:setupAtrDistances('15m',2)}).targets.map(r=>r.target), [102,103,104]);
 assert.deepEqual(atrTradeTargets({...base,heldLevel:99,atr:setupAtrDistances('4h',4)}).targets.map(r=>r.target), [103,105,107]);
});

test('chart targets use exact levels and reject wrong-side levels after rounding', () => {
 const r=atrTradeTargets({entry:100,stop:102,tick:.25,levels:{'15m':98.12,'1h':95,'4h':101}});
 assert.deepEqual(r.targets.map(x=>x.target),[98,95,null]);
 assert.deepEqual(r.targets.map(x=>x.rMultiple),[1,2.5,undefined]);
 assert.equal(r.targets[2].status,'not-profitable-side');
});
