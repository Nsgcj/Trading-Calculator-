import test from 'node:test';
import assert from 'node:assert/strict';
import {readSetup, nextSetupQuestion, applyApproved, selectReviewPlan, makeReviewPrompt, releaseOverlap} from '../public/guide/assistant.mjs';
import {assess, defaults} from '../public/guide/model.mjs';
import calendar, {parseBlsCalendar} from '../netlify/functions/guide-catalysts.mjs';

test('extracts explicit prices, horizon and setup cap without creating confirmation',()=>{
 const {patch,ambiguous}=readSetup('Prop intraday, MNQ New York long. Entry 21,800, stop 21795, first target 21815. Risk cap $30.; thesis: London reversed.', 'fundamental');
 assert.deepEqual(ambiguous,[]);
 assert.deepEqual(patch,{account:'prop',horizon:'intraday',side:'long',session:'New York (ET)',symbol:'MNQ',market:'index',entry:'21800',stop:'21795',target:'21815',ideaCap:'30',why:'London reversed.'});
});
test('leaves alternatives, percent risk, advertised drawdown and second-mode play rules alone',()=>{
 const result=readSetup('Prop or live account; MNQ or ES; long or short. Entry 20 or 21. Risk 2%. $10000 drawdown. Play P4; second entry 19; POC zone.', 'cm');
 for(const k of ['account','symbol','side','entry','ideaCap'])assert.ok(result.ambiguous.includes(k),k);
 for(const k of ['remaining','entry2','zone','playState','clockState','verified'])assert.equal(result.patch[k],undefined);
 assert.equal(result.patch.play,'P4');
 assert.equal(nextSetupQuestion({...defaults,account:'prop'},'cm').key,'horizon');
});
test('only selected suggestions can apply, and material edits revoke confirmations',()=>{
 const prior={...defaults,account:'prop',verified:true,specVerified:true,play:'P2',playState:'pass',clock:'prior times',clockState:'pass'};
 const next=applyApproved(prior,{account:'perp',symbol:'MNQ',play:'P3',clock:'new times',verified:'true',zone:'poc'},['account','play','clock','verified','zone'],'cm');
 assert.equal(next.account,'perp');
 assert.equal(next.verified,false);
 assert.equal(next.playState,'');
 assert.equal(next.clockState,'');
 assert.equal(next.symbol,'');
 assert.equal(next.zone,'');
 assert.equal(next.specVerified,true);
 assert.equal(prior.account,'prop');
});
test('checks apply only to selected fields and prompt does not mix modes or include unshared data',()=>{
 const selected=selectReviewPlan({...defaults,why:'private notes',symbol:'MNQ',entry:'100',step:4},['symbol','entry','step','constructor']);
 assert.deepEqual(selected,{symbol:'MNQ',entry:'100'});
 const summary=assess(selected,'cm');
 const prompt=makeReviewPrompt('cm',selected,summary,'Not checked');
 assert.equal(summary.status,'WAIT');
 assert.match(prompt,/Blueprint alone votes/);
 assert.doesNotMatch(prompt,/private notes|Volume Profile/);
});
const feed=['BEGIN:VCALENDAR','BEGIN:VEVENT','DTSTART;TZID=US-Eastern:20261204T083000','SUMMARY:Employment Situation','END:VEVENT',
 'BEGIN:VEVENT','DTSTART;TZID=US-Eastern:20261204T083000','SUMMARY:Canceled','STATUS:CANCELLED','END:VEVENT','END:VCALENDAR'].join('\r\n');
test('calendar parses official ET events and reports only restriction overlaps',()=>{
 const events=parseBlsCalendar(feed);
 assert.deepEqual(events,[{title:'Employment Situation',eastern:'2026-12-04T08:30'}]);
 assert.equal(releaseOverlap(events,'2026-12-04T08:15','2026-12-04T08:19',15,5).length,1);
 assert.equal(releaseOverlap(events,'2026-12-04T08:36','2026-12-04T09:10',15,5).length,0);
 assert.throws(()=>releaseOverlap(events,'2026-02-30T08:30','2026-03-02T09:10',0,0));
 assert.throws(()=>releaseOverlap(events,'2026-12-04T08:30','2026-12-04T09:10',NaN,0));
 assert.throws(()=>parseBlsCalendar('<html>blocked</html>'));
});
test('public calendar handler fetches only the fixed government feed and fails closed',async(t)=>{
 const f=t.mock.method(globalThis,'fetch',async()=>new Response(feed));
 const req=new Request('https://example.test/.netlify/functions/guide-catalysts');
 assert.equal((await calendar(req)).status,200);
 assert.deepEqual(f.mock.calls.map(c=>c.arguments[0]),['https://www.bls.gov/schedule/news_release/bls.ics','https://blsmon1.bls.gov/schedule/news_release/bls.ics']);
 assert.equal((await calendar(new Request(req.url+'?account=private'))).status,400);
 assert.equal(f.mock.callCount(),2);
 f.mock.mockImplementation(async()=>new Response('',{status:403}));
 assert.equal((await calendar(req)).status,502);
});
