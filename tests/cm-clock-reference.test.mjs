import test from 'node:test';
import assert from 'node:assert/strict';
import {cmClockReference} from '../public/cm-clock-reference.mjs';
import {autoSession} from '../public/auto-session.mjs';
import {DEFAULT_INSTRUMENTS as instruments} from '../public/engine.mjs';
const btc=instruments.find(i=>i.id==='vest-btc'), nq=instruments.find(i=>i.id==='f-nq');
const at=(s,i=nq)=>cmClockReference(new Date(s),i);

test('bar close crosses the same stage and window boundary in winter and summer',()=>{
 for(const [before,after] of [
  ['2026-12-02T14:29:59Z','2026-12-02T14:30:00Z'],
  ['2026-07-08T13:29:59Z','2026-07-08T13:30:00Z']
 ]){
  assert.equal(at(before).stage,'S3 Pre-market');
  assert.deepEqual(at(after),{stage:'S4 NY open',window:'NY open',status:'Opening range window'});
 }
 assert.equal(at('2026-12-02T14:45:00Z').status,'Entry window by default schedule');
});

test('weekend strategy clock lock does not change crypto market hours',()=>{
 const saturday=new Date('2026-12-05T17:00:00Z');
 assert.equal(autoSession(btc,saturday,'America/New_York').stage,'Weekend crypto');
 assert.equal(cmClockReference(saturday,btc).status,'Weekend lock');
 assert.equal(cmClockReference(saturday,btc).stage,'');
 assert.equal(at('2026-12-06T22:59:00Z',btc).status,'Weekend lock');
 assert.equal(at('2026-12-06T23:00:00Z',btc).stage,'S1 Asia reset');
});

test('preserve existing default Friday, index, prep and manage-only windows',()=>{
 assert.equal(at('2026-12-04T16:00:00Z').status,'Friday cutoff');
 assert.equal(at('2026-12-03T01:15:00Z').status,'Index market: stand aside');
 assert.equal(at('2026-12-03T01:15:00Z',btc).status,'Entry window by default schedule');
 assert.equal(at('2026-12-02T13:34:00Z').status,'Pre-market prep until 08:35 ET');
 assert.equal(at('2026-12-02T13:35:00Z').status,'Entry window by default schedule');
 assert.equal(at('2026-12-02T20:30:00Z').status,'Manage only by schedule');
});
