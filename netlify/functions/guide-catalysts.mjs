const feed='https://www.bls.gov/schedule/news_release/bls.ics';
const source='https://www.bls.gov/schedule/';
export function parseBlsCalendar(raw){
 if(!raw.startsWith('BEGIN:VCALENDAR')||!raw.includes('END:VCALENDAR')||!raw.includes('BEGIN:VEVENT'))throw new Error('Invalid BLS calendar');
 const data=raw.replace(/\r?\n[ \t]/g,'');
 const events=[];
 for(const [,block] of data.matchAll(/BEGIN:VEVENT\r?\n([\s\S]*?)\r?\nEND:VEVENT/g)){
  if(/^STATUS:CANCELLED\s*$/m.test(block))continue;
  const date=block.match(/^DTSTART;TZID=(?:US-Eastern|America\/New_York):(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})00\s*$/m);
  const title=block.match(/^SUMMARY:([^\r\n]{1,200})/m)?.[1].trim().replace(/\\([,;\\])/g,'$1');
  if(date&&title)events.push({title,eastern:date[1]+'-'+date[2]+'-'+date[3]+'T'+date[4]+':'+date[5]});
 }
 if(!events.length)throw new Error('No supported BLS events');
 return [...new Map(events.map(e=>[e.eastern+' '+e.title,e])).values()].sort((a,b)=>a.eastern.localeCompare(b.eastern));
}
export default async function handler(request){
 if(request.method!=='GET')return Response.json({error:'GET only'},{status:405,headers:{Allow:'GET'}});
 if(new URL(request.url).search)return Response.json({error:'Calendar does not accept trade data'},{status:400});
 try{
  const response=await fetch(feed,{redirect:'error',signal:AbortSignal.any([request.signal,AbortSignal.timeout(4500)]),headers:{Accept:'text/calendar', 'User-Agent':'Mozilla/5.0 (compatible; Risk Desk BLS calendar reader)'}});
  if(!response.ok)throw new Error('BLS unavailable');
  const raw=await response.text();
  if(raw.length>2_000_000)throw new Error('Calendar too large');
  return Response.json({source,checkedAt:new Date().toISOString(),events:parseBlsCalendar(raw)},{headers:{'Netlify-CDN-Cache-Control':'public, s-maxage=900','Cache-Control':'no-store'}});
 }catch{return Response.json({source,error:'The official BLS feed could not be verified.'},{status:502,headers:{'Cache-Control':'no-store'}});}
}
