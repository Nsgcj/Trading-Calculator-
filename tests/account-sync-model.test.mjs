import assert from 'node:assert/strict';
import test from 'node:test';
import {captureSyncDocument,applySyncDocument,emptySyncDocument,mergeSyncDocuments,entryPrefix} from '../public/account-sync-model.mjs';
const journal='risk-desk-zone-setup-journal-v1';
const profile='chicken-man-riskdesk-v1';
const doc=(key,value)=>({version:1,records:{[key]:JSON.stringify(value)}});
const memory=initial=>{
 const map=new Map(Object.entries(initial));return {get length(){return map.size;},key:i=>[...map.keys()][i],getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
};
test('capture excludes auth and device selections; applying data leaves unrelated state alone',()=>{
 const s=memory({'gotrue.user':'token',[profile]:JSON.stringify({accounts:[{id:'p'}],accountId:'local'})});
 assert.deepEqual(captureSyncDocument(s),doc(profile,{accounts:[{id:'p'}]}));
 applySyncDocument(s,doc(profile,{accounts:[{id:'q'}]}));
 assert.equal(s.getItem('gotrue.user'),'token');
 assert.deepEqual(JSON.parse(s.getItem(profile)),{accountId:'local',accounts:[{id:'q'}]});
});
test('merges different outcomes and local additions, isolates conflicts until user chooses',()=>{
 const original=doc(journal,[{id:'map1',notes:'before',outcome:'open'}]);
 const local=doc(journal,[{id:'map1',notes:'my change',outcome:'open'},{id:'new'}]);
 const other=doc(journal,[{id:'map1',notes:'before',outcome:'played-out'}]);
 const together=mergeSyncDocuments(local,other,original);
 assert.deepEqual(JSON.parse(together.document.records[journal]),[{id:'map1',notes:'my change',outcome:'played-out'},{id:'new'}]);
 assert.deepEqual(together.conflicts,[]);
 const conflict=doc(journal,[{id:'map1',notes:'other change',outcome:'played-out'}]);
 assert.equal(mergeSyncDocuments(local,conflict,original).conflicts.length,1);
 assert.match(mergeSyncDocuments(local,conflict,original,'cloud').document.records[journal],/other change/);
});
test('initial devices merge disjoint saved items and concurrent logs preserve undo and new entries',()=>{
 const a=doc(journal,[{id:'one'}]),b=doc(journal,[{id:'two'}]);
 assert.deepEqual(JSON.parse(mergeSyncDocuments(a,b,emptySyncDocument()).document.records[journal]),[{id:'one'},{id:'two'}]);
 const key=entryPrefix+'["mes","id",7]';
 const x=mergeSyncDocuments(doc(key,['new-local']),doc(key,['removed','new-cloud']),doc(key,['removed']));
 assert.deepEqual(JSON.parse(x.document.records[key]),['new-cloud','new-local']);
});
