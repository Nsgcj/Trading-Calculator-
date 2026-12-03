const fixed = {
  'chicken-man-riskdesk-v1': ['accounts','instruments','modeFractions'],
  'chicken-man-vest-roster-v1': ['accounts','plans'],
  'chicken-man-compound-sheets-v2': ['sheets'],
  'risk-desk-one-setup-accounts-v1': ['quick'],
  'risk-desk-zone-setup-journal-v1': null,
};
export const entryPrefix='risk-desk-zone-entries-v1:';
export const isSyncKey=key=>typeof key==='string'&&(Object.hasOwn(fixed,key)||key.startsWith(entryPrefix));
const forbidden=new Set(['__proto__','constructor','prototype']);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const parse=value=>{try{return JSON.parse(value);}catch{return undefined;}};
const keys=(...objects)=>[...new Set(objects.flatMap(x=>Object.keys(x??{})))].filter(k=>!forbidden.has(k));
function same(a,b){
 if(Object.is(a,b))return true;
 if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every((item,i)=>same(item,b[i]));
 if(obj(a)&&obj(b))return keys(a,b).every(k=>Object.hasOwn(a,k)&&Object.hasOwn(b,k)&&same(a[k],b[k]));
 return false;
}
const empty={version:1,records:{}};
export const emptySyncDocument=()=>structuredClone(empty);
function projection(key,value){
  if(value===undefined)return undefined;
  if(key.startsWith(entryPrefix)||fixed[key]===null)return Array.isArray(value)?value:undefined;
  if(!obj(value))return undefined;
  const out=Object.fromEntries(fixed[key].filter(k=>Object.hasOwn(value,k)).map(k=>[k,value[k]]));
  return Object.keys(out).length?out:undefined;
}
export function captureSyncDocument(storage){
 const records={};
 for(let i=0;i<storage.length;i++){
  const key=storage.key(i);
  if(!isSyncKey(key))continue;
  const value=projection(key,parse(storage.getItem(key)));
  if(value!==undefined)records[key]=JSON.stringify(value);
 }
 return {version:1,records};
}
export function applySyncDocument(storage,doc){
 const existing=captureSyncDocument(storage).records;
 const writes=[];
 for(const key of keys(existing,doc.records)){
  if(!isSyncKey(key))continue;
  const raw=storage.getItem(key), synced=parse(doc.records[key]), fields=fixed[key];
  let next;
  if(fields&&synced!==undefined){
   const current=parse(raw);
   const local=Object.fromEntries(keys(current).filter(k=>!fields.includes(k)).map(k=>[k,current[k]]));
   next=JSON.stringify({...local,...synced});
  }else if(synced!==undefined)next=JSON.stringify(synced);
  if((raw??undefined)!==next)writes.push({key,raw,next});
 }
 const applied=[];
 try{
  for(const write of writes){
   if(write.next===undefined)storage.removeItem(write.key);
   else storage.setItem(write.key,write.next);
   applied.push(write);
  }
 }catch(error){
  for(const write of applied.reverse())try{
   if(write.raw==null)storage.removeItem(write.key);
   else storage.setItem(write.key,write.raw);
  }catch{}
  throw error;
 }
}
const indexed=xs=>obj(xs)||!Array.isArray(xs)?undefined:
  xs.every(x=>obj(x)&&typeof x.id==='string'&&x.id&&!forbidden.has(x.id))&&new Set(xs.map(x=>x.id)).size===xs.length
  ?Object.fromEntries(xs.map(x=>[x.id,x])):undefined;
export function mergeSyncDocuments(local,remote,baseline=empty,choice){
 const conflicts=[];
 function merge(a,b,c,path){
  if(same(a,b))return a;
  if(same(a,c))return b;
  if(same(b,c))return a;
  if(obj(a)&&obj(b)&&(c===undefined||obj(c)))return Object.fromEntries(keys(a,b,c).flatMap(key=>{
   const out=merge(a[key],b[key],c?.[key],[...path,key]);
   return out===undefined?[]:[[key,out]];
  }));
  const [ai,bi,ci]=[a,b,c].map(indexed);
  if(ai&&bi&&(ci||c===undefined))return Object.values(merge(ai,bi,ci,path));
  if(path.length===1&&path[0].startsWith(entryPrefix)&&[a,b].every(Array.isArray)&&(c===undefined||Array.isArray(c))){
   // A log or undo on either device is reflected; concurrent new log times are kept.
   return [...new Set([...a,...b])].filter(t=>!c?.includes(t)||(a.includes(t)&&b.includes(t))).sort();
  }
  conflicts.push(path.join(' › '));
  return choice==='cloud'?b:a;
 }
 const records={};
 for(const key of keys(local?.records,remote?.records,baseline?.records)){
  if(!isSyncKey(key))continue;
  const out=merge(parse(local?.records[key]),parse(remote?.records[key]),parse(baseline?.records[key]),[key]);
  if(out!==undefined)records[key]=JSON.stringify(out);
 }
 return {document:{version:1,records},conflicts};
}
export function equalSyncDocuments(a,b){
 return keys(a?.records,b?.records).every(key=>same(parse(a?.records[key]),parse(b?.records[key])));
}
