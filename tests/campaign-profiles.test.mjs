import test from 'node:test';
import assert from 'node:assert/strict';
import {accountRoom,profileSpecs,quickCampaignSize,reviewTTL} from '../public/guide/zones/campaign/profiles.mjs';
const input={side:'long',usableDrawdown:100,capPct:15,realizedLoss:0,openRisk:0,workingRisk:0,tick:.25,qtyStep:1,minQty:1,pointUsd:2,unitCosts:0,sizeLimit:10};
const prices={entry:100,edge:99.5,stop:99,platform:'futures',verifiedAt:1,now:2};
test('uses 2% of account drawdown, sizes whole or fractional, counts campaign charges',()=>{
 assert.deepEqual(quickCampaignSize(input,prices),{qty:1,budget:2,perEntry:2,loss:2,room:15});
 assert.match(quickCampaignSize({...input,unitCosts:.01},prices).reason,/No legal size/);
 assert.match(quickCampaignSize({...input,realizedLoss:14,workingRisk:1},prices).reason,/No legal size/);
 assert.equal(quickCampaignSize({...input,qtyStep:.01,minQty:.01,unitCosts:1}, {...prices,platform:'vest'}).qty,.66);
 assert.match(quickCampaignSize(input,{...prices,stop:99.75}).reason,/hard stop/);
 assert.match(quickCampaignSize(input,{...prices,now:1+reviewTTL}).reason,/Verify current/);
});
test('unverified/stale snapshots never supply executable assumptions',()=>{
 assert.equal(accountRoom({equity:2500,floor:2400}),undefined);
 assert.equal(accountRoom({equity:2500,floor:2400,verified:true,dailyRemaining:20}),100);
 const instrument={platform:'futures',tickSize:.25,quantityStep:1,minQuantity:1,pointValueQuote:2,quoteToUSD:1};
 assert.equal(profileSpecs(instrument),null);
 assert.equal(profileSpecs({...instrument,verified:true,lookupAt:1},86400002),null);
 assert.deepEqual(profileSpecs({...instrument,verified:true}),{tick:.25,qtyStep:1,minQty:1,pointUsd:2});
});

test('quick check refuses a held ledger, equal stop, missing quantity ceiling, and out-of-zone entries',()=>{
 assert.match(quickCampaignSize({...input,fillBookHold:true},prices).reason,/on hold/);
 assert.match(quickCampaignSize(input,{...prices,stop:prices.edge}).reason,/hard stop/);
 assert.match(quickCampaignSize({...input,sizeLimit:''},prices).reason,/verified remaining quantity ceiling/);
 assert.match(quickCampaignSize({...input,sizeLimit:0},prices).reason,/No legal size/);
 assert.match(quickCampaignSize({...input,parentLow:100.25,parentHigh:101},prices).reason,/outside/);
 assert.equal(quickCampaignSize({...input,parentLow:100,parentHigh:101},prices).qty,1);
});
