import assert from 'node:assert/strict';
import test from 'node:test';
import {compareShelfFvg,overlap} from '../research/shelf-fvg-replay.mjs';
const plan={gap:[98,102],shelf:[97,100],side:'long',knownAt:10,expiresAt:20,stop:96,trigger:104,target:110};
const bar=(openAt,low,high,close)=>({openAt,closeAt:openAt+1,low,high,close});
test('a broad gap touch alone only arms the baseline',()=>{
  const x=compareShelfFvg(plan,[bar(10,101,103,102),bar(11,102,107,106)]);
  assert.equal(x.broad.state,'research trigger confirmed');
  assert.equal(x.overlapVariant.state,'waiting for zone touch');
});
test('a shelf overlap touch can arm both variants, but not on its own bar',()=>{
  const x=compareShelfFvg(plan,[bar(10,99,106,105)]);
  assert.equal(x.broad.state,'waiting for a later close');
  assert.equal(x.overlapVariant.state,'waiting for a later close');
  const r=compareShelfFvg(plan,[bar(10,99,106,105),bar(11,103,106,105)]);
  assert.equal(r.broad.observedAt,12);
  assert.equal(r.overlapVariant.observedAt,12);
});
test('boundary-only contact is not intersection and a prior bar does not arm a setup',()=>{
  assert.equal(overlap([97,98],[98,100]),null);
  const x=compareShelfFvg(plan,[bar(9,99,101,100),bar(10,103,106,105)]);
  assert.equal(x.broad.state,'waiting for zone touch');
});
test('cutoff, stop and target cannot be ignored to create a trigger',()=>{
  assert.equal(compareShelfFvg(plan,[bar(10,99,103,102),bar(19,103,107,106)]).broad.state,'expired');
  assert.equal(compareShelfFvg(plan,[bar(10,94,95,95)]).broad.state,'invalidated before trigger');
  assert.equal(compareShelfFvg(plan,[bar(10,108,112,110)]).broad.state,'target already reached');
});
test('ambiguous same-bar sequences are not scored as wins',()=>{
  const x=compareShelfFvg(plan,[bar(10,95,112,106)]);
  assert.equal(x.broad.state,'ambiguous: same-bar events');
  assert.equal(x.overlapVariant.state,'ambiguous: same-bar events');
});
test('short confirmation is mirrored, uses a strict close, and invalid records fail',()=>{
  const short={...plan,side:'short',trigger:97,target:90,stop:106};
  assert.equal(compareShelfFvg(short,[bar(10,98,102,99),bar(11,96,99,97)]).overlapVariant.state,'waiting for a later close');
  assert.equal(compareShelfFvg(short,[bar(10,98,102,99),bar(11,95,99,96)]).overlapVariant.state,'research trigger confirmed');
  assert.throws(()=>compareShelfFvg(plan,[bar(11,99,105,104),bar(10,99,104,103)]),/Invalid/);
});
