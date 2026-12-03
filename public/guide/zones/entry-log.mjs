// Manual trade journal only. A timestamp is when it was logged, not a broker fill time.
export const ENTRY_LOG_PREFIX = 'risk-desk-zone-entries-v1:';
export function zoneEntryKey(chart,id,price) {
 if(typeof chart!=='string'||!chart.trim()||typeof id!=='string'||!id.trim()||typeof price==='boolean'
  ||!Number.isFinite(Number(price))||Number(price)<=0)return null;
 return ENTRY_LOG_PREFIX+JSON.stringify([chart,id,Number(price)]);
}
export function savedZoneId(setup,index) {
 return setup.plan.zones[index]?.zoneId || 'archived-'+setup.id+'-'+index;
}
export function readZoneEntries(storage,key) {
 if(!key||!storage)return [];
 try {
  const log=JSON.parse(storage.getItem(key));
  return Array.isArray(log)?log.filter(value=>typeof value==='string'&&Number.isFinite(Date.parse(value))):[];
 } catch { return []; }
}
export function updateZoneEntries(storage,key,action,now=new Date()) {
 if(!key||!['log','undo'].includes(action))return null;
 const current=readZoneEntries(storage,key);
 if(action==='undo'){
  if(!current.length)return current;
  current.pop();
 } else {
  if(!(now instanceof Date)||!Number.isFinite(now.getTime()))return null;
  current.push(now.toISOString());
 }
 try { storage.setItem(key,JSON.stringify(current));return current; } catch { return null; }
}
