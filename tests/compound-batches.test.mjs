import assert from 'node:assert/strict';
import test from 'node:test';
import {indexCompoundBatches} from '../public/compound-batches.mjs';
import {compoundPresets} from '../public/compound-sheet.mjs';
function batch(id,name='Regular',room='10'){
 return compoundPresets().map(({label,keep,riskPercent},i)=>({
  id:id+i,name:label,batch:{id,name,label},
  values:{sheetLosses:'5',sheetKeep:String(keep)},
  accounts:[{room,target:'100',name:'Vest',basis:'room',risk:String(riskPercent),rowId:id}],
 }));
}
test('identical legacy Batch 2 and 3 entries share a picker set and generation match',()=>{
 const a=batch('a'),b=batch('b','Regular · Batch 2','10.00'),c=batch('c','Regular · Batch 3');
 const {visible,aliases,matching}=indexCompoundBatches([...a,...b,...c]);
 assert.deepEqual(visible,a);
 assert.equal(aliases.size,18);
 assert.equal(aliases.get('c4'),'a4');
 assert.deepEqual(matching(batch('new','Regular · Batch 4')),a);
});
test('distinct inputs or custom edits and other sheet families are preserved',()=>{
 const a=batch('a'),b=batch('b','Regular · Batch 2','20'),c=batch('c','Other'),d=batch('d','Regular · Batch 3');
 d[0].name='My adjusted Low 1';
 const {visible,aliases,matching}=indexCompoundBatches([...a,...b,...c,...d]);
 assert.equal(visible.length,36);
 assert.equal(aliases.size,0);
 assert.equal(matching(batch('x','Regular · Batch 4','40')),undefined);
});
