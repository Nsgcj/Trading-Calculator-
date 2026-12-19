import test from 'node:test';
import assert from 'node:assert/strict';
import { accountRiskSnapshot, instrumentRiskSnapshot, executionCostSnapshot, executionCopyAllowed, sizePosition, ACCOUNT_VERIFICATION_MS } from '../public/engine.mjs';
import { allocation } from '../public/desk-flow-model.mjs';

const now=1_800_000_000_000;
const costs={feePerUnit:1,spreadTicks:0,slippageTicks:0};
const account={equity:1000,floor:800,committedRisk:50,reserve:25,noDailyLimit:true,verified:true};
const instrument={symbol:'Fixture',tickSize:.25,pointValueQuote:1,quoteToUSD:1,quantityStep:1,minQuantity:1,verified:true};
account.verification={at:now,snapshot:accountRiskSnapshot(account),costs:executionCostSnapshot(costs)};
instrument.verification={at:now,snapshot:instrumentRiskSnapshot(instrument)};
const order={account,instrument,side:'long',entry:100,stopMode:'price',stopInput:99,targetMode:'none',riskFraction:.60,enforceSetupCap:true,now,...costs};

test('live sizing reserves open and working risk, and all-in loss remains within 15%',()=>{
 const result=sizePosition(order);
 assert.equal(result.budget,18.75);
 assert.equal(result.quantity,9);
 assert.equal(result.risk,18);
 assert.equal(executionCopyAllowed(result,{now}),true);
 assert.equal(sizePosition({...order,account:{...account,noDailyLimit:false,dailyRemaining:5}}).budget,5);
});

test('only explicit paper scenarios may be shown over the execution cap',()=>{
 const paper=sizePosition({...order,paperOnly:true});
 assert.equal(paper.budget,75);
 assert.equal(executionCopyAllowed(paper,{now}),false);
 assert.equal(executionCopyAllowed(sizePosition({...order,enforceSetupCap:false}),{now}),false);
});

test('expired, stale, changed and unchecked inputs cannot copy a ticket',()=>{
 const caseInputs=[{account:{...account,verification:undefined}},{account:{...account,floor:801}},
 {account:{...account,committedRisk:undefined}},{instrument:{...instrument,quoteToUSD:2}},{feePerUnit:0},
 {instrument:{...instrument,verification:undefined}}];
 for(const input of caseInputs)assert.equal(executionCopyAllowed(sizePosition({...order,...input}),{now}),false);
 const result=sizePosition(order);
 assert.equal(executionCopyAllowed(result,{now,pending:true}),false);
 assert.equal(executionCopyAllowed(result,{now:now+ACCOUNT_VERIFICATION_MS}),false);
});

test('guided ticket honors its 12% standard and clamps a larger custom percent',()=>{
 const setup={type:'prop',equity:1000,room:200,reserve:25,committedRisk:50,enforceSetupCap:true};
 assert.equal(allocation({...setup,tier:'standard'}).cap,15);
 assert.equal(allocation({...setup,tier:'custom',percent:60}).cap,18.75);
});
