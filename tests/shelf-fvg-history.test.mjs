import test from 'node:test';
import assert from 'node:assert/strict';
import {HOUR, candidateAt, normalizeCandles, runReplay} from '../research/shelf-fvg-history.mjs';

const candle=(i,low,high,open,close)=>({openAt:i*HOUR,closeAt:(i+1)*HOUR,low,high,open,close});
const setup=()=>[...Array.from({length:23},(_,i)=>candle(i,99,102,100,100)),
  candle(23,99,104,100,100),candle(24,99,101,100,100),
  candle(25,100,106,101,106),candle(26,105,108,106,107)];

test('requires the completed right candle and the base is made of prior candles',()=>{
  const bars=setup();
  assert.equal(candidateAt(bars.slice(0,-1),26),null);
  const plan=candidateAt(bars,26);
  assert.deepEqual(plan.gap,[101,105]);
  assert.deepEqual(plan.shelf,[99,104]);
  assert.equal(plan.knownAt,bars[26].closeAt);
  assert.equal(plan.expiresAt,plan.knownAt+24*HOUR);
  assert.deepEqual(candidateAt([...bars,candle(27,10,500,200,300)],26),plan);
});

test('rejects missing or conflicting buckets; identical duplicates are safe',()=>{
  const row=[0,99,101,100,100];
  assert.equal(normalizeCandles([row,row],0,HOUR).length,1);
  assert.throws(()=>normalizeCandles([],0,HOUR),/Missing hourly/);
  assert.throws(()=>normalizeCandles([row,[0,98,101,100,100]],0,HOUR),/Conflicting duplicate/);
});

test('distinguishes broad-only confirmation with a shelf that price did not touch',()=>{
  const bars=[...setup(),candle(27,104.5,106,105,105),
    ...Array.from({length:23},(_,i)=>candle(i+28,105.5,107,106,106))];
  const {count}=runReplay(bars,27*HOUR,28*HOUR);
  assert.equal(count.candidates,1);
  assert.equal(count.positiveOverlap,1);
  assert.equal(count.broadTriggers,1);
  assert.equal(count.overlapTriggers,0);
  assert.equal(count.withGeometry,1);
});
