import test from 'node:test';
import assert from 'node:assert/strict';
import {appendReviewTemplate,entriesForSetup,groupReviewSetups,matchingSetups,reviewEdits} from '../public/guide/review/model.mjs';
import {savedZoneId,updateZoneEntries,zoneEntryKey} from '../public/guide/zones/entry-log.mjs';

const storage=()=>{
 const values=new Map();
 return {getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
};
const old={id:'old',name:'Open sweep',outcome:'invalidated',notes:'Original',plan:{chart:'f-mes',mainTimeframe:'daily',zones:[{entry:'7400'},{entry:'7401.25'}]}};
const newer={id:'new',name:'Retest',outcome:'played-out',plan:{chart:'f-mnq',mainTimeframe:'4h',zones:[{zoneId:'z-1',entry:'7300'},{zoneId:'z-1',entry:'7300.00'},{entry:''}]}};

test('review finds entry counts in both older archives and current zone IDs without doubling them',()=>{
 const store=storage();
 const archived=zoneEntryKey(old.plan.chart,savedZoneId(old,1),old.plan.zones[1].entry);
 const current=zoneEntryKey(newer.plan.chart,'z-1',7300);
 updateZoneEntries(store,archived,'log');
 for(let i=0;i<2;i++)updateZoneEntries(store,current,'log');
 assert.deepEqual(entriesForSetup(old,store),{total:1,levels:[{number:1,price:'7400',count:0},{number:2,price:'7401.25',count:1}]});
 assert.deepEqual(entriesForSetup(newer,store),{total:2,levels:[{number:1,price:'7300',count:2}]});
 assert.equal(entriesForSetup(newer,undefined).total,0);
});

test('search filters by journal outcome, instrument, timeframe and title, not entry count',()=>{
 const chartLabel=value=>value==='f-mes'?'Micro E-mini S&P':'Micro E-mini Nasdaq';
 assert.deepEqual(matchingSetups([old,newer],'daily sweep','invalidated',chartLabel),[old]);
 assert.deepEqual(matchingSetups([old,newer],'nasdaq 4h','played-out',chartLabel),[newer]);
 assert.deepEqual(matchingSetups([old,newer],'','open',chartLabel),[]);
});

test('saving only replaces edited fields and detects a conflict with newer synced notes',()=>{
 assert.deepEqual(reviewEdits({...old,outcome:'open'},{
  base:{outcome:'invalidated',notes:'Original'},outcome:'invalidated',notes:'Edited',
 }),{edited:{notes:'Edited'},conflicts:[]});
 assert.deepEqual(reviewEdits({...old,notes:'Changed elsewhere'},{
  base:{outcome:'invalidated',notes:'Original'},outcome:'invalidated',notes:'Edited',
 }),{edited:{notes:'Edited'},conflicts:['notes']});
});


test('plan versus actual prompt preserves old notes and keeps unknown costs blank',()=>{
 const result=appendReviewTemplate('Existing notes, unchanged');
 assert.ok(result.startsWith('Existing notes, unchanged\n\n'));
 assert.match(result,/Mode \(paper \/ live\):/);
 assert.match(result,/Net P&L \(leave blank if costs are unknown\):/);
 assert.equal(appendReviewTemplate(result),null);
 assert.equal(appendReviewTemplate('x'.repeat(3999)),null);
 assert.match(appendReviewTemplate(''),/^Plan vs\. actual/);
});

test('review prompt separates unfilled-entry expiry from post-fill review without duplicating older templates',()=>{
 const text=appendReviewTemplate('Original note');
 assert.match(text,/Unfilled entry expires at/);
 assert.match(text,/If filled, expected follow-through and review time \(not an exit order\)/);
 assert.equal(appendReviewTemplate('Old note\n\nPlan vs. actual\nMode: paper'),null);
});

test('synced watch ideas appear first among open setups, with finished setups grouped below',()=>{
 const olderOpen={...old,id:'mes-open',outcome:'open',createdAt:'2026-12-03T15:00:00Z'};
 const syncedWatch={...newer,id:'nq-watch',outcome:'open',createdAt:'2026-12-07T14:13:00Z'};
 const archived={...old,id:'archived',createdAt:'2026-12-08T14:13:00Z'};
 const records=[olderOpen,archived,syncedWatch];
 assert.deepEqual(groupReviewSetups(records),{open:[syncedWatch,olderOpen],history:[archived]});
 assert.deepEqual(records,[olderOpen,archived,syncedWatch]);
 const filtered=matchingSetups(records,'','invalidated',chart=>chart);
 assert.deepEqual(groupReviewSetups(filtered),{open:[],history:[archived]});
});

test('each section sorts dates newest first and breaks timestamp ties by ID',()=>{
 const tiedDate='2026-12-07T14:13:00Z';
 const a={...old,id:'a',createdAt:tiedDate};
 const b={...newer,id:'b',createdAt:Date.parse(tiedDate)};
 const first={...newer,id:'first',createdAt:'2026-12-08T14:13:00Z'};
 assert.deepEqual(groupReviewSetups([b,a,first]),{open:[],history:[first,a,b]});
});
