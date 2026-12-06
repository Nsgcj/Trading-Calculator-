// CM Clock Lite schedule reference, matching the uploaded Pine defaults.
// This is a timing readout, not venue hours, account eligibility or trade permission.
const clock = new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const stages=['Asia reset','London','Pre-market','NY open','Midday','Afternoon'];
const starts=[1080,120,420,570,660,810];
const ends=[120,300,570,660,810,960];
const windows=['Rollover','Asia settle','Asia killzone','Late Asia','London open','London killzone','Gap','NY pre-market','NY open','NY AM killzone','Midday','NY PM killzone','Close','After close'];
const windowEnds=[1080,1140,1320,120,180,270,420,570,585,660,810,930,960,1020];
const activeWindows=new Set([2,5,7,9,10,11]);
const indexFutures=new Set(['ES','NQ','MES','MNQ','YM','MYM','RTY','M2K']);
const within=(m,start,end)=>start<end?m>=start&&m<end:m>=start||m<end;
export function cmClockReference(now, instrument) {
  const p=Object.fromEntries(clock.formatToParts(now).map(x=>[x.type,x.value]));
  const min=Number(p.hour)*60+Number(p.minute);
  const weekend=p.weekday==='Sat'||(p.weekday==='Sun'&&min<1080)||(p.weekday==='Fri'&&min>=1020);
  const stage=starts.findIndex((v,i)=>within(min,v,ends[i]));
  const win=windowEnds.findIndex((v,i)=>within(min,i===0?1020:windowEnds[i-1],v));
  const index=instrument?.platform==='futures'&&indexFutures.has(instrument.symbol)
    || /NAS100|US100|US500|SPX500|US30/i.test(instrument?.symbol??'');
  let status='Entry window by default schedule';
  if(weekend) status='Weekend lock';
  else if(p.weekday==='Fri'&&min>=660&&min<1020)status='Friday cutoff';
  else if(win===8)status='Opening range window';
  else if(win===7&&min<515)status='Pre-market prep until 08:35 ET';
  else if((win===2||win===5)&&index)status='Index market: stand aside';
  else if(win===12)status='Manage only by schedule';
  else if(!activeWindows.has(win)||stage<0)status='No new entries by schedule';
  return {stage:weekend||stage<0?'':('S'+(stage+1)+' '+stages[stage]),window:windows[win]??'',status};
}
