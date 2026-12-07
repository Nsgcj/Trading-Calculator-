import {readZoneEntries,savedZoneId,zoneEntryKey} from '../zones/entry-log.mjs';

export const outcomeLabels={open:'Open','played-out':'Played out',invalidated:'Invalidated'};

export function entriesForSetup(record,storage){
 const seen=new Set();
 const levels=record.plan.zones.flatMap((zone,index)=>{
  const key=zoneEntryKey(record.plan.chart,savedZoneId(record,index),zone.entry);
  if(!key||seen.has(key))return [];
  seen.add(key);
  const entries=readZoneEntries(storage,key);
  return [{number:index+1,price:zone.entry,count:entries.length}];
 });
 return {levels,total:levels.reduce((sum,row)=>sum+row.count,0)};
}

export function matchingSetups(records,query,outcome,chartLabel){
 const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 return records.filter(record=>{
  if(outcome&&record.outcome!==outcome)return false;
  const searchable=[record.name,record.plan.chart,chartLabel(record.plan.chart),record.plan.mainTimeframe].join(' ').toLowerCase();
  return words.every(word=>searchable.includes(word));
 });
}

export function groupReviewSetups(records){
 const newestFirst=(a,b)=>new Date(b.createdAt)-new Date(a.createdAt) ||
  (a.id<b.id?-1:a.id>b.id?1:0);
 return {
  open:records.filter(record=>record.outcome==='open').sort(newestFirst),
  history:records.filter(record=>record.outcome!=='open').sort(newestFirst),
 };
}

export function reviewEdits(record,draft){
 const edited={};
 for(const field of ['outcome','notes']){
  if(draft[field]!==draft.base[field]&&draft[field]!==record[field])edited[field]=draft[field];
 }
 const conflicts=Object.keys(edited).filter(field=>record[field]!==draft.base[field]);
 return {edited,conflicts};
}

const reviewTemplate = `Plan vs. actual
Mode (paper / live):
Session and intended hold (scalp / intraday / swing):
Planned exit and invalidation:
Unfilled entry expires at (time and time zone):
If filled, expected follow-through and review time (not an exit order):
Actual exit and reason:
Followed the plan? What differed?
Gross P&L:
Total costs not already included:
Net P&L (leave blank if costs are unknown):
One thing to repeat or change:`;

export function appendReviewTemplate(notes, limit = 4000){
 if(typeof notes !== 'string' || /^Plan vs\. actual$/m.test(notes)) return null;
 const next = notes+(notes.trim() ? '\n\n' : '')+reviewTemplate;
 return next.length<=limit ? next : null;
}
