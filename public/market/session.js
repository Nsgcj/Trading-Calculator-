const prefix='cm-private-market-v2:';
export const pending=prefix+'pending';
export const envelope=prefix+'envelope';
export const site='https://cm-market-desk-preview.glisteningokapi64.chatgpt.site';
export const cacheMs=4*60*60*1000;
export const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
export const encode=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export async function begin({store=sessionStorage,crypt=crypto,now=Date.now()}={}){
 const pair=await crypt.subtle.generateKey({name:'RSA-OAEP',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['encrypt','decrypt']);
 const state=Array.from(crypt.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
 const privateKey=await crypt.subtle.exportKey('jwk',pair.privateKey);
 const spki=encode(await crypt.subtle.exportKey('spki',pair.publicKey));
 store.setItem(pending,JSON.stringify({state,privateKey,now}));
 return site+'/risk-bridge?'+new URLSearchParams({state,key:spki});
}
export async function decrypt(value,{store=sessionStorage,crypt=crypto,now=Date.now(),renew=false}={}){
 if(!value||!(/^[0-9a-f]{32}$/).test(value.state??''))throw Error('Invalid response');
 const session=renew?JSON.parse(store.getItem(pending)||'null'):value.session;
 const age=now-Number(session?.now);
 if(!session||session.state!==value.state||!Number.isFinite(age)||age<0||age>(renew?15*60*1000:cacheMs))throw Error('Private session expired');
 const pk=await crypt.subtle.importKey('jwk',session.privateKey,{name:'RSA-OAEP',hash:'SHA-256'},false,['decrypt']);
 const raw=await crypt.subtle.decrypt({name:'RSA-OAEP'},pk,decode(value.wrapped));
 const aes=await crypt.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
 const data=await crypt.subtle.decrypt({name:'AES-GCM',iv:decode(value.iv),additionalData:new TextEncoder().encode(value.state)},aes,decode(value.content));
 const result=JSON.parse(new TextDecoder().decode(data));
 if(result?.state!=='stored'||!Array.isArray(result.latest?.assets)||!Array.isArray(result.latest?.plays))throw Error('No saved market reads');
 if(renew){store.setItem(envelope,JSON.stringify({...value,session:{...session,now}}));store.removeItem(pending);}
 return result;
}
