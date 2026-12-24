import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {begin,decrypt,decode,encode,envelope,pending} from '../public/market/session.js';
import handoff from '../netlify/functions/market-handoff.mjs';
const file=path=>readFile(new URL(path,import.meta.url),'utf8');
const source='https://cm-market-desk-preview.glisteningokapi64.chatgpt.site';
const target='https://chicken-man-calculator.netlify.app/.netlify/functions/market-handoff';
test('Market Biases is the home and calculator has its own link',async()=>{
 const home=await file('../public/index.html');assert.match(home,/<h1>Market Biases<\/h1>/);assert.match(home,/href="\/risk.html">Risk &amp; Position Size/);assert.ok(!home.includes('26,482.50'));
});
test('same-tab exchange rejects untrusted origins and decrypts on reload only inside the paired session',async()=>{
 const m=new Map(),store={getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
 const now=Date.now(),link=new URL(await begin({store,now}));
 assert.equal(link.origin,source);
 const state=link.searchParams.get('state'),key=link.searchParams.get('key');
 assert.match(key,/^[A-Za-z0-9_-]{390,410}$/);
 const pk=await crypto.subtle.importKey('spki',decode(key),{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
 const aes=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12)),enc=new TextEncoder();
 const marketRegime={readings:[['VIX','24.5 test','rising','observed','2026-01-01T00:00:00Z','private test']],vixLevel:24.5,vixChange:'test',agreement:'mixed',riskAction:'reduce',rationale:'private test'};
 const opened={state:'stored',latest:{assets:[['ES','private test']],plays:[],marketRegime},history:[{marketRegime}]};
 const wrapped=encode(await crypto.subtle.encrypt({name:'RSA-OAEP'},pk,await crypto.subtle.exportKey('raw',aes)));
 const content=encode(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(state)},aes,enc.encode(JSON.stringify(opened))));
 const body=new URLSearchParams({state,wrapped,content,iv:encode(iv)});
 const post=origin=>new Request(target,{method:'POST',headers:{Origin:origin},body});
 assert.equal((await handoff(new Request(target))).status,405);
 assert.equal((await handoff(post('https://wrong.example'))).status,403);
 const response=await handoff(post(source));assert.equal(response.status,200);assert.match(response.headers.get('Cache-Control'),/no-store/);
 const html=await response.text();assert.doesNotMatch(html,/private test|privateKey/);
 const v=JSON.parse(html.split('id="handoff-data" type="application/json">')[1].split('</script>')[0]);
 await assert.rejects(()=>decrypt(v,{store:{getItem:()=>null},now,renew:true}));
 assert.deepEqual(await decrypt(v,{store,now,renew:true}),opened);assert.equal(store.getItem(pending),undefined);
 assert.deepEqual(await decrypt(JSON.parse(store.getItem(envelope)),{store,now:now+30000}),opened);
 await assert.rejects(()=>decrypt(JSON.parse(store.getItem(envelope)),{store,now:now+5*60*60*1000}));
});
test('one visible bias estimate and four factors appear before the evidence on an asset',async()=>{
 const {runInNewContext}=await import('node:vm');
 const s=await file('../public/market/desk.js');
 const a=s.slice(s.indexOf('function biasPanel'),s.indexOf('const reads='));
 const render=runInNewContext(a+'; biasPanel',{H:x=>String(x).replaceAll('<','&lt;')});
 const html=render('CME ESZ2026',{biasBoard:[['CME ESZ2026','Neutral, bearish tilt','Asia intraday','Low','Cautious','Range-bound','Unverified','Mixed']]});
 for(const label of ['Estimated bias','Neutral, bearish tilt','Confidence: Low','Fundamental','Technical','Gamma','Quant','Unverified'])assert.ok(html.includes(label),label);
 assert.match(render('other',{biasBoard:[]}),/Not recorded/);
 assert.ok(s.indexOf("biasPanel(a[0],current)")<s.indexOf("<h3>Current</h3>"));
});

test('market regime is always visible on the asset screen including legacy and private recap history',async()=>{
 const {runInNewContext}=await import('node:vm');
 const s=await file('../public/market/desk.js');
 const a=s.slice(s.indexOf('const regimeNames='),s.indexOf('function biasPanel'));
 const render=runInNewContext(a+'; regimePanel',{H:x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;'),when:x=>x});
 const keys=['VIX','DXY','US10Y','REAL10Y','AUDJPY','BREADTH_CREDIT'];
 const current={label:'Synthetic fixture',observed:'2026-01-01T00:00:00Z',marketRegime:{readings:keys.map(k=>[k,k==='VIX'?'24.5':'test','rising','observed','2026-01-01T00:00:00Z','test source']),vixLevel:24.5,vixChange:'+2.1',agreement:'mixed',riskAction:'reduce',rationale:'<script>test</script>',extras:[['GVZ','test','falling','closed','2026-01-01T00:00:00Z','test']],assetNotes:[['ES','test']]}};
 for(const label of ['VIX · equity','DXY · dollar','US 10-year nominal','US 10-year real','AUD/JPY','Market breadth','WAIT · no new risk'])assert.ok(render({}).includes(label),label);
 const html=render(current);
 for(const label of ['24.50 · Elevated','Risk sentiment','Mixed / correlation caution','Reduce exposure','GVZ','Asset-specific implications','&lt;script>'])assert.ok(html.includes(label),label);
 assert.ok(!html.includes('<script>'));
 assert.match(render(current,true),/<details class="regime-panel regime-history">/);
 assert.match(render({},true),/not recorded/);
 assert.ok(s.indexOf('out.innerHTML=regimePanel(current)+picker')<s.indexOf('biasPanel(a[0],current)'));
 assert.match(s,/regimePanel\(z,true\)/);
});
test('actual Risk Desk entry point renders placeholders, then current regime and historical recap when data arrives',async()=>{
 const {createContext,runInContext}=await import('node:vm');
 const source=(await file('../public/market/desk.js')).replace(/^import[^\n]*\n/,'');
 const elements={};
 const element=key=>elements[key]??=({textContent:'',innerHTML:'',addEventListener(){},querySelector(){return null;}});
 element('#records').textContent=JSON.stringify({assets:[],plays:[],grades:[],archive:[]});
 const context=createContext({
  document:{querySelector:element,querySelectorAll:()=>[],getElementById:element},
  location:{hash:'',search:''},URLSearchParams,Intl,Date,sessionStorage:{getItem:()=>null},
  addEventListener(){},begin:async()=>'',decrypt:async()=>null,envelope:'e',pending:'p'
 });
 runInContext(source,context);
 assert.match(element('#main-view').innerHTML,/Market regime · mandatory check/);
 assert.match(element('#main-view').innerHTML,/Not recorded for this checkpoint/);
 const snap={checkpoint:'2026-01-01T00:00:00Z',observed:'2026-01-01T00:00:00Z',label:'Synthetic test',summary:'test',assets:[['CME_MINI:ESH2027','test','test','test','test']],plays:[],marketRegime:{readings:[['VIX','21.3','rising','closed','2026-01-01T00:00:00Z','synthetic']],vixLevel:21.3,vixChange:'test',agreement:'mixed',riskAction:'reduce',rationale:'test'}};
 context.input={state:'stored',latest:snap,history:[{...snap,checkpoint:'2025-12-31T00:00:00Z',label:'Older test'}]};
 runInContext("receive(input);filter='ES';render()",context);
 assert.match(element('#main-view').innerHTML,/21\.30 · Elevated/);
 assert.match(element('#main-view').innerHTML,/Closed \/ historical/);
 assert.match(element('#main-view').innerHTML,/CME_MINI:ESH2027/);
 assert.match(element('#main-view').innerHTML,/regime-history/);
 runInContext("filter='All';setView('history')",context);
 assert.match(element('#main-view').innerHTML,/Older test/);
 assert.match(element('#main-view').innerHTML,/21\.30 · Elevated/);
});
