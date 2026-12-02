import {parseBlsCalendar} from '../../public/guide/calendar.mjs';
export {parseBlsCalendar};
const feed='https://www.bls.gov/schedule/news_release/bls.ics';
const source='https://www.bls.gov/schedule/';
export default async function handler(request){
 if(request.method!=='GET')return Response.json({error:'GET only'},{status:405,headers:{Allow:'GET'}});
 if(new URL(request.url).search)return Response.json({error:'Calendar does not accept trade data'},{status:400});
 try{
  const feeds=[feed,'https://blsmon1.bls.gov/schedule/news_release/bls.ics'];
  const events=await Promise.any(feeds.map(async url=>{
   const response=await fetch(url,{redirect:'error',signal:AbortSignal.any([request.signal,AbortSignal.timeout(4500)]),headers:{Accept:'text/calendar', 'User-Agent':'Mozilla/5.0 (compatible; Risk Desk BLS calendar reader)'}});
   if(!response.ok)throw new Error('BLS unavailable');
   const raw=await response.text();
   if(raw.length>2_000_000)throw new Error('Calendar too large');
   return parseBlsCalendar(raw);
  }));
  return Response.json({source,checkedAt:new Date().toISOString(),events},{headers:{'Netlify-CDN-Cache-Control':'public, s-maxage=900','Cache-Control':'no-store'}});
 }catch{return Response.json({source,error:'The official BLS feed could not be verified.'},{status:502,headers:{'Cache-Control':'no-store'}});}
}
