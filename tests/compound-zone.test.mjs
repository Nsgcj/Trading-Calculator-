import assert from 'node:assert/strict';
import test from 'node:test';
import {importedIdeaLimit, normalizeHandoff, readZoneHandoff, writeZoneHandoff} from '../public/compound-zone.mjs';

const vest={id:'vest-test',name:'Vest test',saved:true,room:10,risk:1};
const futures={id:'futures-test',name:'Futures test',saved:true,room:1000,risk:100};

test('transfer validates individual amounts, rejects duplicates and preserves zero risk',()=>{
 const map=new Map();
 const storage={setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k)};
 assert.equal(writeZoneHandoff(storage,'test-token',{sheet:'Normal 2',accounts:[vest,futures,{...vest,id:'zero',risk:0}]}),true);
 assert.deepEqual(readZoneHandoff(storage,'test-token').accounts.map(row=>row.risk),[1,100,0]);
 assert.equal(readZoneHandoff(storage,'wrong-token'),null);
 assert.equal(normalizeHandoff({sheet:'Invalid',accounts:[vest,{...vest}]}),null);
 assert.equal(normalizeHandoff({sheet:'Invalid',accounts:[{...vest,risk:11}]}),null);
 assert.equal(writeZoneHandoff(undefined,'test-token',{sheet:'Normal 2',accounts:[vest]}),false);
});
test('uses separate idea caps, retaining the sheet risk fraction when drawdown falls',()=>{
 assert.deepEqual(importedIdeaLimit(vest,10),{drawdown:10,risk:1});
 assert.deepEqual(importedIdeaLimit(futures,1000),{drawdown:1000,risk:100});
 assert.deepEqual(importedIdeaLimit(futures,500),{drawdown:500,risk:50});
 assert.deepEqual(importedIdeaLimit(futures,2000),{drawdown:1000,risk:100});
 assert.deepEqual(importedIdeaLimit(futures,1000,400,30),{drawdown:400,risk:30});
 assert.deepEqual(importedIdeaLimit(vest,9.95),{drawdown:9.95,risk:.99});
 assert.equal(importedIdeaLimit(futures,undefined),null);
});
