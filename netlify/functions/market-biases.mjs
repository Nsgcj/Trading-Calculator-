const endpoint='https://cm-market-desk-preview.glisteningokapi64.chatgpt.site/api/snapshots';
const riskOrigin='https://chicken-man-calculator.netlify.app';
const headers={'Cache-Control':'private, no-store','Netlify-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Cookie, Authorization'};
const respond=(body,status)=>Response.json(body,{status,headers});
export function marketBiases({getUser,fetcher=fetch,config=()=>process.env.CM_PRIVATE_MARKET_FEED}){
 return async request=>{
  if(request.method!=='GET')return respond({error:'method_not_allowed'},405);
  if(new URL(request.url).origin!==riskOrigin)return respond({error:'production_only'},403);
  if(request.headers.get('Sec-Fetch-Site')==='cross-site')return respond({error:'same_site_only'},403);
  let identity;
  try{identity=await getUser();}catch{return respond({error:'sign_in_required'},401);}
  if(!identity?.email)return respond({error:'sign_in_required'},401);
  let credentials;
  try{credentials=JSON.parse(config()||'null');}catch{}
  if(!credentials?.email||!credentials?.token)return respond({error:'desk_not_configured'},503);
  if(identity.email.toLowerCase()!==credentials.email.toLowerCase())return respond({error:'owner_only'},403);
  try{
   const upstream=await fetcher(endpoint,{headers:{'OAI-Sites-Authorization':'Bearer '+credentials.token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
   if(!upstream.ok)return respond({error:'desk_unavailable'},503);
   const x=await upstream.json();
   if(x.state!=='stored'||!Array.isArray(x.latest?.assets)||!Array.isArray(x.latest?.plays))return respond({error:'no_persisted_desk_snapshot'},503);
   const fields=['checkpoint','observed','label','summary','assets','outlook','setupDetails'];
   const select=(s,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(s,k)).map(k=>[k,s[k]]));
   return respond({state:'stored',latest:select(x.latest,[...fields,'plays']),history:Array.isArray(x.history)?x.history.slice(0,20).map(s=>select(s,fields)):[]},200);
  }catch{return respond({error:'desk_unavailable'},503);}
 };
}
export default marketBiases({getUser:async()=>(await import('@netlify/identity')).getUser()});
