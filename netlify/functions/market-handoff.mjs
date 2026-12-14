const home='https://chicken-man-calculator.netlify.app';
const source='https://cm-market-desk-preview.glisteningokapi64.chatgpt.site';
const headers={'Cache-Control':'private, no-store','Netlify-CDN-Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const clean=/^[A-Za-z0-9_-]+$/;
export default async request=>{
 if(request.method!=='POST')return new Response('Method not allowed',{status:405,headers});
 if(new URL(request.url).origin!==home||request.headers.get('Origin')!==source)return new Response('Return address not allowed',{status:403,headers});
 if(!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('Content-Type')??''))return new Response('Invalid form',{status:415,headers});
 const raw=await request.text();
 if(raw.length>520000)return new Response('Too large',{status:413,headers});
 const f=new URLSearchParams(raw);
 const allowed={state:32,wrapped:342,iv:16,content:510000};
 const v={};
 for(const [k,max] of Object.entries(allowed)){const n=f.get(k);if(!n||n.length>max||f.getAll(k).length!==1||!clean.test(n)||(k!=='content'&&n.length!==max))return new Response('Invalid form',{status:400,headers});v[k]=n;}
 if(!/^[0-9a-f]{32}$/.test(v.state))return new Response('Invalid state',{status:400,headers});
 const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Returning to Risk Desk</title><link rel="stylesheet" href="/market/desk.css"><main class="shell"><section class="hero"><h1>Market Biases</h1></section><p id="handoff-message" role="status">Opening your private market reads…</p><a href="/">Back to Risk Desk</a></main><script id="handoff-data" type="application/json">'+JSON.stringify(v)+'</script><script type="module" src="/market/return.js"></script>';
 return new Response(html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
};
