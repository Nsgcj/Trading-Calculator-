import {applySyncDocument,captureSyncDocument,emptySyncDocument,equalSyncDocuments,isSyncKey,mergeSyncDocuments} from './account-sync-model.mjs';
import {SYNC_OWNER_KEY, LEGACY_SYNC_OWNER_KEY, SYNC_CONSENT_HEADER, SYNC_CONSENT_VERSION} from './sync-consent.mjs';
const mount=document.querySelector('[data-riskdesk-sync]');
const $=id=>document.getElementById(id);
const baseKey='risk-desk-sync-baseline-v1';
let sdk,user=null,busy=false;
let store;try{store=localStorage;}catch{}
const account=mount?.dataset.riskdeskSync==='account';
const passive=!!mount&&!account;
const page=new URL('./account/',import.meta.url).href;
let help;
if(passive){
 const a=document.createElement('a');a.href=page;a.textContent='Account & Sync';
 help=document.createElement('small');help.setAttribute('role','status');
 mount.append(a,' ',help);
}
function status(msg){const box=account?$('accountMessage'):help;if(box&&box.textContent!==msg)box.textContent=msg;}
function validDocument(doc){
 return doc?.version===1&&doc.records&&typeof doc.records==='object'&&!Array.isArray(doc.records)
  &&Object.entries(doc.records).every(([k,v])=>isSyncKey(k)&&typeof v==='string'&&(()=>{
   try{const x=JSON.parse(v);return x!==null&&typeof x==='object';}catch{return false;}
  })());
}
function getBase(){try{const data=JSON.parse(store?.getItem(baseKey));return validDocument(data)?data:emptySyncDocument();}catch{return emptySyncDocument();}}
function sameOriginSyncHeaders(extra={}) {
 const headers={Accept:'application/json',[SYNC_CONSENT_HEADER]:SYNC_CONSENT_VERSION,...extra};
 // This is the access cookie set by the Netlify Identity browser SDK. Never read or send the refresh cookie.
 const access=document.cookie.match(/(?:^|;\s*)nf_jwt=([\w-]+\.[\w-]+\.[\w-]+)(?:;|$)/)?.[1];
 if(access&&access.length<=8192) headers.Authorization='Bearer '+access;
 return headers;
}
const canSync=()=>{
 try{return !!user?.id&&store?.getItem(SYNC_OWNER_KEY)===user.id;}catch{return false;}
};
function notify(){window.dispatchEvent(new Event('riskdesk:sync-applied'));}
function buttons(){if(!account)return;$('riskDeskLogin').hidden=!!user;$('riskDeskActions').hidden=!user;$('syncNow').textContent=canSync()?'Sync now':'Sync this browser';}
function conflict(info){
 status('Sync paused: both devices changed the same record.');
 if(!account)return;
 $('syncConflict').hidden=false;
 $('syncConflictText').textContent=info.length+' conflicting field'+(info.length===1?'':'s')+'. Export a backup first if you want to retain both versions.';
}
async function sync(choice){
 if(busy||!canSync())return;
 busy=true;
 try{
  if(account)$('syncConflict').hidden=true;
  status('Checking saved records…');
  for(let attempt=0;attempt<3;attempt++){
   if(!canSync())return;
   const local=captureSyncDocument(store);
   const response=await fetch('/.netlify/functions/riskdesk-sync',{cache:'no-store',credentials:'same-origin',mode:'same-origin',redirect:'error',headers:sameOriginSyncHeaders()});
   if(response.status===401){
    const error=(await response.json().catch(()=>null))?.error;
    status(error==='session_required'?'Sync did not receive your login. Local records are still here.':'Cloud sync did not accept your login. Local records are still here.');return;
   }
   if(response.status===503){status('Cloud sync isn’t configured here. Your records stay in this browser.');return;}
   if(!response.ok)throw Error('read');
   const {revision,data}=await response.json();
   if(!Number.isSafeInteger(revision)||revision<0||!validDocument(data))throw Error('response');
   const merged=mergeSyncDocuments(local,data,getBase(),choice);
   if(merged.conflicts.length&&!choice){conflict(merged.conflicts);return;}
   // Another tab or an input changed during the request. Recompute instead of overwriting it.
   if(!equalSyncDocuments(local,captureSyncDocument(store)))continue;
   const needsLocal=!equalSyncDocuments(local,merged.document);
   // Some screens hold account/compound data in memory; never change it behind an open editor.
   if(needsLocal&&passive&&mount.dataset.riskdeskSync!=='review'){
    status('Updates available. Open Account & Sync to apply them safely.');return;
   }
   if(!equalSyncDocuments(data,merged.document)){
    const push=await fetch('/.netlify/functions/riskdesk-sync',{method:'PUT',credentials:'same-origin',cache:'no-store',
     mode:'same-origin',redirect:'error',headers:sameOriginSyncHeaders({'Content-Type':'application/json'}),body:JSON.stringify({revision,data:merged.document})});
    if(push.status===409)continue;
    if(!push.ok)throw Error('write');
   }
   if(!canSync())return;
   if(!equalSyncDocuments(local,captureSyncDocument(store))){
    // Keep the last common base until both this browser and cloud have accepted it.
    continue;
   }
   if(needsLocal){applySyncDocument(store,merged.document);notify();}
   store.setItem(baseKey,JSON.stringify(merged.document));
   status('Synced on this browser.');return;
  }
  status('Sync is busy with another edit. Try again in a moment.');
 }catch {status('Could not sync. Your local records are still here.');}
 finally{busy=false;buttons();}
}
function hasAuthHash(){return /(?:^#|&)\s*(?:invite_token|confirmation_token|recovery_token|access_token)=/.test(location.hash);}
async function init(){
 if(!mount)return;
 if(account){
  $('riskDeskExport').onclick=()=>{
   try{
    const data=new Blob([JSON.stringify(captureSyncDocument(store),null,2)],{type:'application/json'});
    const link=document.createElement('a');link.href=URL.createObjectURL(data);link.download='risk-desk-private-backup.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    $('backupMessage').textContent='Backup exported. Keep this file private.';
   }catch{$('backupMessage').textContent='Could not read browser storage.';}
  };
  $('riskDeskImport').onchange=async e=>{
   const file=e.currentTarget.files?.[0], input=e.currentTarget;
   try{
    if(!file||file.size>1024*1024)throw Error('file');
    const doc=JSON.parse(await file.text());
    if(!validDocument(doc))throw Error('file');
    const result=mergeSyncDocuments(captureSyncDocument(store),doc);
    if(result.conflicts.length){$('backupMessage').textContent='Not imported: this backup conflicts with saved edits. Export this device’s backup first and use a separate browser profile to inspect the other backup.';return;}
    applySyncDocument(store,result.document);notify();$('backupMessage').textContent='Backup imported into this browser.';
   }catch{$('backupMessage').textContent='Could not import. Choose a Risk Desk backup smaller than 1 MB.';}
   finally{input.value='';}
  };
  $('riskDeskLogin').onsubmit=async e=>{
   e.preventDefault();const form=e.currentTarget, data=new FormData(form);
   if(!sdk)return;
   try{await sdk.login(data.get('email'),data.get('password'));form.reset();user=await sdk.getUser();buttons();
    status(user?'Signed in. Choose Sync this browser to bring your records together.':'Could not sign in. Check the account invitation.');
    if(canSync())void sync();
   }catch{status('Could not sign in. Check your invitation and credentials.');}
  };
  $('recoverRiskDesk').onclick=async ()=>{
   const field=$('riskDeskLogin').elements.email;
   if(!sdk||!field.reportValidity())return;
   try{await sdk.requestPasswordRecovery(field.value);status('If that account exists, a password reset link was requested.');}
   catch{status('Could not request a reset link on this site.');}
  };
  $('syncNow').onclick=()=>{
   if(!user?.id||!store)return;
   try{
    const owners=[store.getItem(SYNC_OWNER_KEY),store.getItem(LEGACY_SYNC_OWNER_KEY)];
    if(owners.some(owner=>owner&&owner!==user.id)){status('These records are linked to another login. Use your own browser profile to avoid mixing data.');return;}
    store.setItem(SYNC_OWNER_KEY,user.id);void sync();
   }catch{status('Browser storage is unavailable.');}
  };
  $('signOut').onclick=async ()=>{
   if(busy){status('Wait for the current sync to finish before signing out.');return;}
   try{await sdk.logout();user=null;buttons();status('Signed out. Local records are still on this device.');}
   catch{status('Could not sign out. Try again.');}
  };
  for(const button of document.querySelectorAll('[data-sync-choice]'))button.onclick=()=>void sync(button.dataset.syncChoice);
 }
 try{
  sdk=await import('./vendor/identity.mjs');
  window.addEventListener('focus',()=>void sync());
  setInterval(()=>{if(document.visibilityState==='visible')void sync();},30000);
  // Incoming invite links used by this site's Identity settings should land on /account/.
  if(account&&hasAuthHash()){
   const callback=await sdk.handleAuthCallback();
   if((callback?.type==='invite'&&callback.token)||callback?.type==='recovery'){
    const recovery=callback.type==='recovery';
    const form=$('riskDeskInvite');
    form.hidden=false;
    form.querySelector('button').textContent=recovery?'Set new password':'Accept invitation';
    form.onsubmit=async e=>{
     e.preventDefault();
     const password=new FormData(e.currentTarget).get('password');
     try{
      if(recovery)await sdk.updateUser({password});
      else await sdk.acceptInvite(callback.token,password);
      e.currentTarget.reset(); e.currentTarget.hidden=true; user=await sdk.getUser();buttons();
      status(user?'Signed in. Choose Sync this browser.':'Password saved. Sign in to continue.');
     }catch{status('Could not complete the request. Check the link and password.');}
    };
    status(recovery?'Set a new password.':'Set your password to finish the invitation.');
    return;
   }
  }
  user=await sdk.getUser();
  buttons();
  if(canSync())void sync();
  else status(user?'Signed in. Open Account & Sync to link this browser.':account?'Sign in with your invite-only Risk Desk account.':'');

 }catch{status(account?'Sign-in isn’t available on this build. You can still move records with a private backup.':'');}
}
void init();
