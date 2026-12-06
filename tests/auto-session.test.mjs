import test from 'node:test';
import assert from 'node:assert/strict';
import { autoSession } from '../public/auto-session.mjs';
import { DEFAULT_INSTRUMENTS } from '../public/engine.mjs';

const read=(id,iso,zone='America/New_York')=>autoSession(DEFAULT_INSTRUMENTS.find(x=>x.id===id),new Date(iso),zone);
test('the device clock changes display, not the New York stage, across DST',()=>{
 const cases=[['2026-12-02T14:32:00Z','6:32 AM'],['2026-07-08T13:32:00Z','6:32 AM']];
 for(const [time,label] of cases){
   const a=read('c-spy',time,'America/Los_Angeles');
   assert.equal(a.timeZone,'America/Los_Angeles');
   assert.ok(a.time.includes(label));
   assert.equal(a.stage,'Observe price discovery');
   assert.equal(a.sessionId,'us-equities');
   assert.equal(read('c-spy',time,'Europe/London').stage,a.stage);
 }
 assert.equal(read('c-spy',cases[0][0],'not-a-timezone').timeZone,'UTC');
});
test('stock after-hours, holiday, and early close are not regular sessions',()=>{
 assert.equal(read('c-spy','2026-12-02T22:00:00Z').status,'After-hours');
 assert.equal(read('c-spy','2026-12-02T12:00:00Z').status,'Pre-market');
 assert.equal(read('c-spy','2026-12-05T17:00:00Z').status,'Weekend closed');
 assert.equal(read('c-spy','2026-12-25T16:00:00Z').status,'Core session closed');
 assert.equal(read('c-spy','2026-11-27T18:01:00Z').status,'Core closed early');
 assert.equal(read('c-spy','2026-11-27T17:59:00Z').transitionLabel,'Early close');
});
test('equity futures continue after cash close but pause and reopen on a separate schedule',()=>{
 const a=read('f-mnq','2026-12-02T21:20:00Z');
 assert.equal(a.status,'Globex open by schedule');
 assert.equal(a.stage,'After the U.S. cash close');
 assert.equal(read('f-mnq','2026-12-02T22:20:00Z').status,'Daily maintenance');
 assert.equal(read('f-mnq','2026-12-05T22:20:00Z').status,'Weekend closed');
 assert.equal(read('f-mnq','2026-12-06T23:05:00Z').sessionId,'cme-equity');
 assert.equal(read('f-6e','2026-12-02T15:00:00Z').sessionId,'cme-fx');
});
test('crypto perps stay on the weekend clock; separately honor CME crypto pauses',()=>{
 const a=read('vest-btc','2026-12-05T17:00:00Z');
 assert.equal(a.status,'24/7 by schedule');
 assert.equal(a.stage,'Weekend crypto');
 assert.equal(a.sessionId,'crypto-spot');
 assert.equal(read('f-mbt','2026-12-05T17:00:00Z').sessionId,'cme-crypto');
 const paused=read('f-mbt','2026-12-05T09:30:13.333Z');
 assert.equal(paused.status,'Scheduled maintenance');
 assert.equal(paused.transition.toISOString(),'2026-12-05T10:00:00.000Z');
 assert.equal(read('f-met','2026-12-04T22:01:00Z').status,'Scheduled maintenance');
 assert.equal(read('f-met','2026-12-04T22:02:00Z').status,'Crypto futures open by schedule');
});
test('unknown venue hours are not guessed and local weekends differ from venue schedules',()=>{
 const a=read('vest-nq','2026-12-05T17:00:00Z');
 assert.equal(a.status,'Perp hours are venue-specific');
 assert.match(a.stage,/Weekend closed/);
 assert.equal(read('c-xau','2026-12-05T17:00:00Z').status,'Check venue');
 assert.equal(read('fx-eur','2026-12-05T17:00:00Z').status,'Weekend closed');
 assert.equal(read('fx-eur','2026-12-06T22:30:00Z').status,'Open by standard FX week');
 const different=read('c-spy','2026-12-05T00:30:00Z','Asia/Tokyo');
 assert.equal(different.localWeekend,true);
 assert.equal(different.status,'After-hours');
});

test('an early cash close does not suggest extended trading late in the evening',()=>{
 assert.equal(read('c-spy','2026-11-28T03:00:00Z').status,'Core session closed');
});
