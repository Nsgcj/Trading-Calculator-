import test from 'node:test';
import assert from 'node:assert/strict';
import {allocation, compareNativeRisk, planSize, sheetChoices} from '../public/desk-flow-model.mjs';
import {DEFAULT_INSTRUMENTS} from '../public/engine.mjs';

const base={type:'prop',equity:10000,room:100,percent:50,dollars:25,goal:400};
const levels={entry:7400,stop:7395,target:7410};
const mes=DEFAULT_INSTRUMENTS.find(spec=>spec.id==='f-mes');
test('universal sizing caps dollars by usable drawdown percentage, drawdown and daily room',()=>{
 assert.equal(allocation(base).cap,25);
 assert.equal(allocation({...base,dollars:60}).cap,50);
 assert.equal(allocation({...base,room:15}).cap,7.5);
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
 const badTarget=planSize(base,{...levels,target:7390},mes);
 assert.equal(badTarget.result.quantity,1);
 assert.ok(badTarget.targetIssue);
 assert.equal(planSize(base,{...levels,target:undefined},mes).result.quantity,1);
});
test('individual compound selections carry modeled risk, not the whole drawdown',()=>{
 const [choice]=sheetChoices({sheets:[{name:'Normal 2',values:{sheetLosses:'5',sheetKeep:'50'},accounts:[
   {name:'Example',equity:'500',room:'10',target:'20',basis:'room',risk:'10'},
   {name:'Below minimum',equity:'500',room:'10',target:'20',basis:'room',risk:'10',minimum:'2'},
 ]}]});
 assert.deepEqual(choice,{key:'[0,0]',label:'Normal 2 · Example',equity:500,room:10,goal:20,dollars:1});
 assert.equal(sheetChoices({sheets:[{values:{compoundMode:'vest'},accounts:[]}]}).length,0);
});

test('the screenshot short is blocked with a specific stop correction',()=>{
 const blocked=planSize({type:'perp',equity:10000,room:400,dollars:40},
  {entry:27407,stop:27288,target:27012.25,direction:'short'},DEFAULT_INSTRUMENTS.find(s=>s.id==='vest-nq'));
 assert.equal(blocked.cap,40);
 assert.equal(blocked.state,'stop');
 assert.match(blocked.issue,/above your 27,407 entry/);
 assert.match(blocked.issue,/27,288/);
 assert.equal(blocked.result,undefined);
});
test('perps use native increments and estimate margin without increasing stop risk',()=>{
 const perp=DEFAULT_INSTRUMENTS.find(s=>s.id==='vest-nq');
 const input={type:'perp',equity:10000,room:400,dollars:40,leverage:5};
 const setup={entry:27407,stop:27526,target:27012.25,direction:'short'};
 const sized=planSize(input,setup,perp);
 assert.equal(sized.result.quantity,0.33);
 assert.ok(sized.result.risk<=40);
 assert.equal(sized.margin,sized.result.notionalUSD/5);
 assert.equal(planSize(input,setup,mes).state,'instrument');
});
test('personal cash buying power can be tighter than the stop-risk budget',()=>{
 const stock=DEFAULT_INSTRUMENTS.find(s=>s.id==='c-stock');
 const sized=planSize({type:'personal',equity:1000,room:300,dollars:50,buyingPower:300},
  {entry:100,stop:95,target:110},stock);
 assert.equal(sized.result.quantity,3);
 assert.equal(sized.result.risk,15);
 assert.equal(sized.balance,300);
 assert.equal(sized.result.notionalUSD,300);
});

test('a futures prop selection cannot silently keep the prior fractional perp',()=>{
 const perp=DEFAULT_INSTRUMENTS.find(s=>s.id==='vest-nq');
 const blocked=planSize(base,levels,perp);
 assert.equal(blocked.state,'instrument');
 assert.match(blocked.issue,/micro or mini futures symbol/);
 assert.equal(blocked.result,undefined);
 assert.equal(planSize(base,levels,mes).result.quantity,1);
});

test('same budget compares native increments without carrying over a different instrument quantity limit',()=>{
 const mnq=DEFAULT_INSTRUMENTS.find(s=>s.id==='f-mnq');
 const nq=DEFAULT_INSTRUMENTS.find(s=>s.id==='f-nq');
 const perp=DEFAULT_INSTRUMENTS.find(s=>s.id==='vest-nq');
 const budget={type:'perp',equity:10000,room:400,dollars:120,daily:75,maxQty:0.5};
 const drawing={entry:27407,stop:27397};
 const direct=planSize(budget,drawing,perp);
 assert.equal(direct.cap,75);
 assert.equal(direct.result.quantity,0.5);
 const micro=compareNativeRisk(budget,drawing,mnq);
 assert.equal(micro.cap,75);
 assert.equal(micro.result.quantity,3);
 assert.equal(micro.result.risk,60);
 const mini=compareNativeRisk(budget,drawing,nq);
 assert.equal(mini.state,'over-risk');
 assert.equal(mini.preview.quantity,1);
 assert.equal(mini.preview.risk,200);
 assert.equal(mini.result.quantity,undefined);
 assert.equal(mini.result.minimumUnitRisk,200);
 const lot=DEFAULT_INSTRUMENTS.find(s=>s.symbol==='EURUSD');
 const fx=compareNativeRisk(budget,{entry:1.1000,stop:1.0990},lot);
 assert.equal(lot.unit,'lots');
 assert.ok(fx.result.quantity>0 && fx.result.quantity<1);
 assert.ok(fx.result.risk<=75);
});

test('BTC stop risk is independent of leverage and available margin',()=>{
 const btc=DEFAULT_INSTRUMENTS.find(s=>s.id==='vest-btc');
 const levels={entry:90000,stop:89500,target:92400};
 const input={type:'perp',equity:25,room:10,dollars:2.50,leverage:10};
 const noMargin=planSize(input,levels,btc);
 assert.equal(noMargin.result.quantity,.005);
 assert.equal(noMargin.result.risk,2.5);
 assert.equal(noMargin.reward,12);
 assert.equal(noMargin.margin,45);
 assert.equal(noMargin.marginShort,false);
 assert.equal(noMargin.freeMargin,undefined);
 const short=planSize({...input,freeMargin:20},levels,btc);
 assert.equal(short.marginShort,false);
 assert.equal(short.state,'sized');
 assert.equal(short.marginCapped,true);
 assert.equal(short.result.quantity,.0022);
 assert.equal(short.result.risk,1.1);
 const minimumBlocked=planSize({...input,freeMargin:.30},levels,btc);
 assert.equal(minimumBlocked.marginBlocked,true);
 assert.match(minimumBlocked.issue,/margin.*smallest order/i);
});
test('planned and venue-minimum quantities are labeled without becoming eligible',()=>{
 const btc={...DEFAULT_INSTRUMENTS.find(s=>s.id==='vest-btc'),minNotionalQuote:100};
 const levels={entry:90000,stop:89500,target:92400};
 const input={type:'perp',equity:50,room:10,dollars:.5,leverage:10};
 const r=planSize(input,levels,btc);
 assert.equal(r.state,'over-risk');
 assert.equal(r.preview.kind,'minimum');
 assert.equal(r.preview.quantity,.0012);
 assert.ok(Math.abs(r.preview.risk-.6)<1e-10);
 assert.equal(r.result.quantity,undefined);
 const planned=planSize({...input,checkQty:.005,freeMargin:20},levels,btc);
 assert.equal(planned.state,'over-risk');
 assert.equal(planned.preview.quantity,.005);
 assert.equal(planned.preview.risk,2.5);
 assert.equal(planned.reward,12);
 assert.equal(planned.marginShort,true);
 assert.match(planSize({...input,checkQty:.00501},levels,btc).checkIssue,/increment/);
 assert.match(planSize({...input,checkQty:.0001},levels,btc).checkIssue,/venue minimum/);
 assert.equal(planSize(input,{entry:90000,stop:91000,direction:'long'},btc).preview,undefined);
});

test('BTC sizing identifies an incomplete custom contract and sizes the Vest preset for the same prices',()=>{
 const input={type:'perp',equity:500,room:20,dollars:5};
 const prices={entry:44000,stop:42459,target:84849};
 const custom=DEFAULT_INSTRUMENTS.find(spec=>spec.id==='perp-custom-btc');
 const error=planSize(input,prices,custom);
 assert.equal(error.state,'spec');
 assert.match(error.issue,/missing valid contract specs/);
 assert.equal(error.result,undefined);
 const vest=DEFAULT_INSTRUMENTS.find(spec=>spec.id==='vest-btc');
 const sized=planSize(input,prices,vest);
 assert.equal(sized.state,'sized');
 assert.equal(sized.result.quantity,0.0032);
 assert.ok(Math.abs(sized.result.risk-4.9312)<1e-8);
 assert.equal(sized.marginShort,false);
 assert.ok(Math.abs(sized.reward-130.7168)<1e-8);
 const checked=planSize({...input,checkQty:0.0033,leverage:25,freeMargin:5},prices,vest);
 assert.equal(checked.preview.quantity,0.0033);
 assert.equal(checked.overRisk,true);
 assert.equal(checked.marginShort,true);
});

test('Hyperliquid BTC uses venue rules in the position ticket without manual specs',()=>{
 const btc=DEFAULT_INSTRUMENTS.find(spec=>spec.id==='hyperliquid-btc');
 const fields={type:'perp',equity:500,room:20,dollars:5};
 const prices={entry:44000,stop:42459,target:84849};
 const report=planSize(fields,prices,btc);
 assert.equal(report.state,'sized');
 assert.equal(report.result.quantity,0.00324);
 assert.ok(Math.abs(report.result.risk-4.99284)<1e-8);
 assert.equal(report.sizingInstrument.tickSize,1);
 assert.equal(report.result.orderMath.minimumQuantity,0.00023);
 assert.equal(report.sizingInstrument.minNotionalQuote,10);
 assert.equal(planSize(fields,{entry:9900,stop:9800.13},btc).sizingInstrument.tickSize,0.1);
 assert.match(planSize(fields,{...prices,target:84849.9},btc).targetIssue,/84,849/);
 assert.equal(planSize({...fields,checkQty:0.00325},prices,btc).overRisk,true);
 assert.equal(planSize(fields,prices,DEFAULT_INSTRUMENTS.find(spec=>spec.id==='hyperliquid-eth')).state,'spec');
});

test('account-first tiers use usable drawdown, then enforce tighter limits regardless of goal or headline equity',()=>{
 const inputs={type:'prop',equity:50000,room:1000,tier:'medium'};
 assert.equal(allocation(inputs).cap,50);
 assert.equal(allocation({...inputs,equity:10000,goal:10000}).cap,50);
 assert.equal(allocation({...inputs,tier:'high'}).cap,150);
 assert.equal(allocation({...inputs,tier:'low'}).cap,20);
 assert.equal(allocation({...inputs,reserve:100,committedRisk:200}).cap,35);
 assert.equal(allocation({...inputs,percent:3}).cap,30);
 assert.equal(allocation({...inputs,percent:60,dollars:25}).cap,25);
 assert.equal(allocation({...inputs,daily:7}).cap,7);
 assert.equal(allocation({...inputs,committedRisk:1001}).cap,0);
});
test('Vest and futures use their own increments under separate account limits',()=>{
 const nq=DEFAULT_INSTRUMENTS.find(i=>i.id==='f-mnq');
 const vest=DEFAULT_INSTRUMENTS.find(i=>i.id==='vest-nq');
 const prop={type:'prop',equity:50000,room:1000,tier:'medium'};
 const propLevels={entry:26000,stop:25964};
 const perp={type:'perp',equity:1000,room:60,tier:'high'};
 const perpLevels={entry:25998,stop:25962};
 assert.equal(planSize(prop,propLevels,nq,{feePerUnit:2}).result.quantity,undefined);
 assert.equal(planSize({...prop,tier:'high'},propLevels,nq,{feePerUnit:2}).result.quantity,2);
 const fractional=planSize(perp,perpLevels,vest);
 assert.ok(fractional.result.quantity>0 && fractional.result.quantity<1);
 assert.ok(fractional.result.risk<=9);
 assert.equal(planSize(perp,perpLevels,nq).state,'instrument');
});

test('a malformed projection goal does not block sizing, and consumed account limits cannot be reused',()=>{
 const acct={type:'prop',equity:1000,room:60,tier:'high',daily:6,reserve:10,committedRisk:20};
 assert.equal(allocation(acct).cap,4.5);
 assert.equal(allocation({...acct,daily:3}).cap,3);
 assert.equal(allocation({...acct,goal:-100}).cap,4.5);
 assert.match(planSize({...acct,daily:0},levels,mes).issue,/no trade/i);
 assert.equal(planSize({type:'prop',equity:1000,room:50,committedRisk:25,percent:100},levels,mes).result.quantity,undefined);
});
