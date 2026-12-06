import { getFxMarketTimes, getSchedule } from './schedule.mjs';
import { getRotation } from './rotation.mjs';

const ET='America/New_York', CT='America/Chicago';
const MINUTE=60_000;
const profiles={
 'cme-equity':['CME equity futures','cme-equity'],
 'cme-metals':['CME metals futures','cme-metals'],
 'cme-energy':['CME energy futures','cme-energy'],
 'cme-fx':['CME FX futures','cme-fx'],
};
const groups={
 'cme-equity':new Set(['ES','MES','NQ','MNQ','YM','MYM','RTY','M2K']),
 'cme-metals':new Set(['GC','MGC','SI','SIL']),
 'cme-energy':new Set(['CL','MCL','NG','MNG']),
 'cme-fx':new Set(['6E','M6E']),
};
const wallFormat=new Map();
const dateFormat=new Map();
function wall(now,zone) {
 if(!wallFormat.has(zone))wallFormat.set(zone,new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'short',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}));
 const f=Object.fromEntries(wallFormat.get(zone).formatToParts(now).map(x=>[x.type,x.value]));
 return {day:f.weekday,minutes:Number(f.hour)*60+Number(f.minute),seconds:Number(f.second),key:f.year+'-'+f.month+'-'+f.day};
}
const isWeekend=day=>day==='Sat'||day==='Sun';
export function deviceTimeZone() {
 try {return Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';} catch {return 'UTC';}
}
export function localSessionTime(date,zone) {
 if(!dateFormat.has(zone))dateFormat.set(zone,new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'short',hour:'numeric',minute:'2-digit',timeZoneName:'short'}));
 return dateFormat.get(zone).format(date);
}
function exactSession(now,id) {
 const q=getSchedule(now,{id});
 return {open:q.active[0],previous:q.previous[0],next:q.next[0]};
}
function genericStage(now,s) {
 const from=(now-s.start)/MINUTE, to=(s.end-now)/MINUTE;
 return from<30?'Opening phase':to<=30?'Closing phase':'In session';
}
function classify(instrument) {
 const symbol=instrument?.symbol??'', asset=instrument?.asset??'';
 if(instrument?.platform==='futures') {
   if(['MBT','MET'].includes(symbol))return 'cme-crypto';
   return Object.keys(groups).find(k=>groups[k].has(symbol))??'unknown';
 }
 if(/crypto.*(?:spot|perpetual|perp)/i.test(asset))return 'crypto';
 if(/index perpetual/i.test(asset))return 'index-perp';
 if(/^(equity|etf)$/i.test(asset))return 'equities';
 if(/^(spot fx|fx)$/i.test(asset))return 'fx';
 return 'unknown';
}
function openRotationStage(now,fallback) {
 const current=getRotation(now).current;
 return current.status==='off'?fallback:current.phase?.name??current.name;
}
function cashMarket(now,et) {
 const {open,previous,next}=exactSession(now,'us-equities');
 if(open)return {status:'Core session open',stage:openRotationStage(now,genericStage(now,open)),sessionId:'us-equities',transition:open.end,transitionLabel:open.earlyClose?'Early close':'Core close'};
 if(isWeekend(et.day))return {status:'Weekend closed',stage:'No U.S. cash session',transition:next?.start,transitionLabel:'Next core open'};
 if(previous && wall(previous.end,ET).key===et.key && et.minutes<1200)return {status:previous.earlyClose?'Core closed early':'After-hours',stage:'Extended trading depends on your broker',transition:next?.start,transitionLabel:'Next core open'};
 if(next && wall(next.start,ET).key===et.key && et.minutes>=240)return {status:'Pre-market',stage:'Extended trading depends on your broker',transition:next.start,transitionLabel:'Core opens'};
 return {status:'Core session closed',stage:'No active U.S. cash session',transition:next?.start,transitionLabel:'Next core open'};
}
function cmeCrypto(now,ct) {
 const saturday=ct.day==='Sat' && ct.minutes>=120 && ct.minutes<240;
 const daily=!isWeekend(ct.day) && ct.minutes>=960 && ct.minutes<962;
 if(saturday||daily) return {status:'Scheduled maintenance',stage:'CME crypto futures paused',transition:new Date(now.getTime()+((saturday?240:962)-ct.minutes)*MINUTE-ct.seconds*1000-now.getMilliseconds()),transitionLabel:'Scheduled reopen'};
 return {status:'Crypto futures open by schedule',stage:isWeekend(ct.day)?'Weekend crypto futures':'Continuous session',sessionId:'cme-crypto'};
}
export function autoSession(instrument, now=new Date(), zone=deviceTimeZone()) {
 let local;
 try {local=wall(now,zone);} catch {zone='UTC';local=wall(now,zone);}
 const et=wall(now,ET), ct=wall(now,CT);
 const type=classify(instrument);
 const context={type,timeZone:zone,localWeekend:isWeekend(local.day),time:localSessionTime(now,zone)};
 let reading;
 if(type==='crypto') reading={market:'Crypto spot / perpetuals',status:'24/7 by schedule',stage:context.localWeekend?'Weekend crypto':'Continuous crypto',sessionId:'crypto-spot',note:'Check your venue for maintenance, outages and funded-account limits.'};
 else if(type==='cme-crypto') reading={market:'CME crypto futures',...cmeCrypto(now,ct),note:'Exchange schedule only. Broker and funded-account rules may differ.'};
 else if(type==='equities') reading={market:'U.S. equities',...cashMarket(now,et)};
 else if(type==='index-perp') {
   const cash=cashMarket(now,et);
   reading={market:'Index perpetual',status:'Perp hours are venue-specific',stage:'Underlying cash: '+cash.status,
     sessionId:cash.sessionId,transition:cash.transition,transitionLabel:cash.transitionLabel,
     note:'The cash-market clock does not establish your perp venue’s trading hours.'};
 } else if(profiles[type]) {
   const [market,id]=profiles[type];
   const x=exactSession(now,id);
   const weekend=ct.day==='Sat'||ct.day==='Sun'&&ct.minutes<1020||ct.day==='Fri'&&ct.minutes>=960;
   const maintenance=['Mon','Tue','Wed','Thu'].includes(ct.day)&&ct.minutes>=960&&ct.minutes<1020
     && x.previous && wall(x.previous.end,CT).key===ct.key && !x.previous.earlyClose;
   const cash=type==='cme-equity'&&x.open?cashMarket(now,et):null;
   const stage=x.open?(cash?.status==='After-hours'||cash?.status==='Core closed early'
     ? 'After the U.S. cash close' : type==='cme-equity'?openRotationStage(now,genericStage(now,x.open)):genericStage(now,x.open)):'';
   reading={market,status:x.open?'Globex open by schedule':weekend?'Weekend closed':maintenance?'Daily maintenance':'Closed by schedule',
     stage:x.open?stage:'No active Globex session',
     sessionId:x.open?(type==='cme-fx'?'cme-fx':id):undefined,
     transition:x.open?.end??x.next?.start,transitionLabel:x.open?'Session close':'Next scheduled open',
     note:'Scheduled hours only. Check contract holidays and broker or funded-account cutoffs.'};
 } else if(type==='fx') {
   const fx=getFxMarketTimes(now);
   const active=(fx.open?getSchedule(now,{kind:'fx'}).active:[]).sort((a,b)=>b.start-a.start);
   const focus=active[0];
   reading={market:'Spot FX',status:fx.open?'Open by standard FX week':'Weekend closed',
     stage:!fx.open?'No active FX session':focus?(active.length>1?'Overlap: '+active.map(x=>x.name).join(' + '):genericStage(now,focus)):'No active focus window',
     sessionId:focus?.id,transition:focus?.end??fx.next,transitionLabel:focus?'Focus window ends':'Next reference open',
     note:'Your broker and holidays may change actual availability.'};
 } else reading={market:'Market hours unverified',status:'Check venue',stage:'No automatic session for this instrument',note:'You can choose a planning window manually.'};
 return {...context,...reading};
}
