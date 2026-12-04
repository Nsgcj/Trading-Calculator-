import test from 'node:test';
import assert from 'node:assert/strict';
import {allocation, planSize, sheetChoices} from '../public/desk-flow-model.mjs';
import {DEFAULT_INSTRUMENTS} from '../public/engine.mjs';

const base={type:'prop',equity:10000,room:100,percent:0.5,dollars:25,goal:400};
const levels={entry:7400,stop:7395,target:7410};
const mes=DEFAULT_INSTRUMENTS.find(spec=>spec.id==='f-mes');
test('universal sizing caps dollars by equity percentage, drawdown and daily room',()=>{
 assert.equal(allocation(base).cap,25);
 assert.equal(allocation({...base,dollars:60}).cap,50);
 assert.equal(allocation({...base,room:15}).cap,15);
 assert.equal(allocation({...base,daily:10}).cap,10);
 assert.equal(allocation({...base,type:'perp',percent:undefined}).cap,25);
 assert.equal(allocation({...base,type:'personal',dollars:undefined}).cap,50);
 assert.equal(allocation({...base,goal:10000}).cap,25);
});
test('invalid or exhausted account inputs cannot produce a size',()=>{
 for(const override of [{type:''},{room:10001},{equity:-5},{dollars:-1},{percent:110},{daily:-1},{percent:undefined,dollars:undefined}])
   assert.ok(allocation({...base,...override}).issue);
 for(const override of [{room:0},{daily:0},{maxQty:0},{dollars:0}])
   assert.match(planSize({...base,...override},levels,mes).issue,/no trade/i);
});
test('entry, stop and target drive one native-size estimate and fees reduce reward',()=>{
 const long=planSize(base,levels,mes);
 assert.equal(long.result.quantity,1);
 assert.equal(long.result.risk,25);
 assert.equal(long.reward,50);
 const short=planSize({...base,dollars:30},{entry:7400,stop:7405,target:7390},mes,{feePerUnit:2});
 assert.equal(short.result.quantity,1);
 assert.equal(short.result.risk,27);
 assert.equal(short.reward,48);
 assert.equal(planSize({...base,dollars:20},levels,mes).result.quantity,undefined);
 assert.ok(planSize(base,{...levels,target:7390},mes).issue);
});
test('individual compound selections carry modeled risk, not the whole drawdown',()=>{
 const [choice]=sheetChoices({sheets:[{name:'Normal 2',values:{sheetLosses:'5',sheetKeep:'50'},accounts:[
   {name:'Example',equity:'500',room:'10',target:'20',basis:'room',risk:'10'},
   {name:'Below minimum',equity:'500',room:'10',target:'20',basis:'room',risk:'10',minimum:'2'},
 ]}]});
 assert.deepEqual(choice,{label:'Normal 2 · Example',equity:500,room:10,goal:20,dollars:1});
 assert.equal(sheetChoices({sheets:[{values:{compoundMode:'vest'},accounts:[]}]}).length,0);
});
