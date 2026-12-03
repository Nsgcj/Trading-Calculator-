import test from 'node:test';
import assert from 'node:assert/strict';
import {readZoneEntries,savedZoneId,updateZoneEntries,zoneEntryKey} from '../public/guide/zones/entry-log.mjs';
const makeStore=()=>{const m=new Map();return {getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)};};
test('manual repeats and undo count only one zone, one chart and one price',()=>{
 const storage=makeStore(), a=zoneEntryKey('mes','id','7392.00'), b=zoneEntryKey('mnq','id',7392);
 assert.equal(a,zoneEntryKey('mes','id',7392));
 assert.notEqual(a,b);
 assert.notEqual(a,zoneEntryKey('mes','id',7392.25));
 assert.notEqual(a,zoneEntryKey('mes','other-id',7392));
 assert.equal(updateZoneEntries(storage,a,'log').length,1);
 assert.equal(updateZoneEntries(storage,a,'log').length,2);
 assert.equal(updateZoneEntries(storage,a,'undo').length,1);
 assert.deepEqual(readZoneEntries(storage,b),[]);
});
test('legacy saved zones have stable IDs; blocked storage is not a success',()=>{
 const record={id:'r1',plan:{zones:[{}, {zoneId:'native'}]}};
 assert.equal(savedZoneId(record,0),'archived-r1-0');
 assert.equal(savedZoneId(record,1),'native');
 assert.equal(updateZoneEntries(undefined,zoneEntryKey('mes','id',7392),'log'),null);
 assert.equal(zoneEntryKey('mes','id',''),null);
});
