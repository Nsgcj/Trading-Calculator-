import {test} from 'node:test';
import assert from 'node:assert/strict';
import {marketBiases} from '../netlify/functions/market-biases.mjs';
import {readFile} from 'node:fs/promises';
const config=()=>JSON.stringify({email:'owner@example.test',token:'private-test'});
const url='https://chicken-man-calculator.netlify.app/.netlify/functions/market-biases';
test('private market feed rejects signed-out, other users, previews and writes before fetching data',async()=>{
 const fetcher=()=>assert.fail('private data request must not reach upstream');
 for(const [email,req,status] of [[null,new Request(url),401],['other@example.test',new Request(url),403],['owner@example.test',new Request(url.replace('chicken-man-calculator','preview')),403],['owner@example.test',new Request(url,{method:'POST'}),405],['owner@example.test',new Request(url,{headers:{'Sec-Fetch-Site':'cross-site'}}),403]]){
  const r=await marketBiases({getUser:()=>email?{email}:null,config,fetcher})(req);
  assert.equal(r.status,status);
  assert.match(r.headers.get('Cache-Control'),/no-store/);
 }
});
test('owner gets only the market snapshot fields through a pinned no-redirect read',async()=>{
 const latest={assets:[['ES']],plays:[['R-09']],outlook:[['ES']],setupDetails:[['R-09']],accountData:'never share',checkpoint:'latest'};
 const handler=marketBiases({getUser:()=>({email:'Owner@example.test'}),config,fetcher:async (target,opt)=>{
  assert.equal(new URL(target).pathname,'/api/snapshots');assert.equal(opt.redirect,'error');assert.match(opt.headers['OAI-Sites-Authorization'],/^Bearer private-test$/);
  return Response.json({state:'stored',latest,history:[{...latest,checkpoint:'past'}]});
 }});
 const r=await handler(new Request(url));assert.equal(r.status,200);
 const j=await r.json();assert.equal(j.history[0].checkpoint,'past');assert.equal(j.latest.accountData,undefined);assert.deepEqual(j.latest.setupDetails,[['R-09']]);
});
test('landing page is native to Risk Desk with one-tap calculator and no bundled private snapshot',async()=>{
 const home=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
 assert.match(home,/<h1>Market Biases<\/h1>/);assert.match(home,/href="\/risk.html">Risk &amp; Position Size/);
 assert.ok(!home.includes('26,482.50'));assert.ok(!home.includes('nsgcje@'));
 const risk=await readFile(new URL('../public/risk.html',import.meta.url),'utf8');assert.match(risk,/id="trade-planner"/);
});
