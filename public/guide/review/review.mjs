import {SETUP_JOURNAL_KEY,readSetupJournal,writeSetupJournal} from '../zones/setup-journal.mjs';
import {ENTRY_LOG_PREFIX} from '../zones/entry-log.mjs';
import {savedProfiles} from '../zones/one-setup.mjs';
import {appendReviewTemplate,entriesForSetup,groupReviewSetups,matchingSetups,outcomeLabels,reviewEdits} from './model.mjs';

const $=id=>document.getElementById(id);
const elem=(tag,text)=>{
 const node=document.createElement(tag);
 if(text!==undefined)node.textContent=text;
 return node;
};
let storage;
try{storage=window.localStorage;}catch{}
const {instruments}=savedProfiles(storage);
const chartLabel=id=>instruments.find(item=>item.id===id)?.symbol ?? id;
const entryLabel=count=>count+' '+(count===1?'entry':'entries');
const frameLabel=frame=>({monthly:'Monthly',weekly:'Weekly',daily:'Daily'}[frame]??frame.toUpperCase());
const date=value=>new Date(value).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'});
const list=$('reviewList'),detail=$('reviewDetail'),notice=$('reviewStatus');
const fields={outcome:$('reviewOutcome'),notes:$('reviewNotes')};
const drafts=new Map();
const snapshot=record=>({outcome:record.outcome,notes:record.notes});
let records=[],active=null;
let confirmation='';
function buildDraft(record){
 const saved=snapshot(record);
 return {...saved,base:saved};
}
function currentRecord(){
 return records.find(record=>record.id===active);
}
function currentDraft(){
 const record=currentRecord();
 if(!drafts.has(active)&&record)drafts.set(active,buildDraft(record));
 return drafts.get(active);
}
function updateFields(){
 const draft=currentDraft();
 if(!draft)return;
 for(const [key,input] of Object.entries(fields)){
  if(input.value!==draft[key])input.value=draft[key];
 }
}
function paintGroup(group,items,rows){
 group.hidden=!rows.length;
 items.replaceChildren(...rows.map(record=>{
  const li=elem('li'),button=elem('button');
  button.type='button';
  button.dataset.setup=record.id;
  if(record.id===active)button.setAttribute('aria-current','true');
  const {total}=entriesForSetup(record,storage);
  button.append(elem('strong',record.name),elem('span',
   [chartLabel(record.plan.chart),frameLabel(record.plan.mainTimeframe),date(record.createdAt),outcomeLabels[record.outcome],entryLabel(total)]
    .filter(Boolean).join(' · ')));
  li.append(button);
  return li;
 }));
}
function paintList(){
 const filtered=matchingSetups(records,$('reviewSearch').value,$('reviewFilter').value,chartLabel);
 const {open,history}=groupReviewSetups(filtered);
 paintGroup($('reviewOpenGroup'),$('reviewOpenList'),open);
 paintGroup($('reviewHistoryGroup'),$('reviewHistoryList'),history);
 $('reviewEmpty').textContent=filtered.length?'':records.length?'No saved setups match these filters.':'No saved setups yet. Save a chart map in the Zone Planner, then come back to review it.';
}
function paintDetail(){
 const record=currentRecord();
 if(!record){
  const draft=drafts.get(active);
  detail.hidden=!draft;
  if(draft){
   $('reviewMapLink').hidden=true;
   $('reviewSave').disabled=true;
   $('reviewEntryList').replaceChildren();
   $('reviewEntryTotal').textContent='';
   notice.textContent='This setup was removed elsewhere. Your unsaved notes are still here to copy.';
  }
  return;
 }
 detail.hidden=false;
 $('reviewSave').disabled=false;
 $('reviewTitle').textContent=record.name;
 $('reviewMeta').textContent=[chartLabel(record.plan.chart),frameLabel(record.plan.mainTimeframe),date(record.createdAt)].filter(Boolean).join(' · ');
 const link=$('reviewMapLink');
 link.hidden=false;
 link.href='../zones/?reviewSetup='+encodeURIComponent(record.id);
 const {levels,total}=entriesForSetup(record,storage);
 $('reviewEntryTotal').textContent=entryLabel(total);
 $('reviewEntryList').replaceChildren(...(levels.length?levels.map(row=>elem('li',
  'Level '+row.number+' · '+row.price+' · '+entryLabel(row.count))):[elem('li','No entry levels were saved for this setup.')]));
 updateFields();
}
function refresh(){
 records=readSetupJournal(storage);
 for(const [id,draft] of drafts){
  const record=records.find(row=>row.id===id);
  if(!record){
   if(Object.keys(fields).every(key=>draft[key]===draft.base[key]))drafts.delete(id);
   continue;
  }
  // Refresh any unedited field, but never discard unsaved notes or outcome edits.
  for(const key of Object.keys(fields)){
   if(draft[key]===draft.base[key])draft[key]=draft.base[key]=record[key];
  }
 }
 if(!active||(!currentRecord()&&!drafts.has(active))){
  const {open,history}=groupReviewSetups(records);
  active=(open[0]??history[0])?.id??null;
 }
 paintList();
 paintDetail();
}
list.addEventListener('click',event=>{
 const button=event.target.closest('button[data-setup]');
 if(!button)return;
 active=button.dataset.setup;
 confirmation='';
 notice.textContent='';
 paintList();
 paintDetail();
 $('reviewTitle').focus();
});
for(const id of ['reviewSearch','reviewFilter'])$(id).addEventListener('input',paintList);
for(const [key,input] of Object.entries(fields))input.addEventListener('input',()=>{
 const draft=currentDraft();
 if(!draft)return;
 draft[key]=input.value;
 confirmation='';
 notice.textContent='Unsaved changes.';
});
$('reviewAddTemplate').addEventListener('click',()=>{
 const input=fields.notes,draft=currentDraft();
 if(!draft||!currentRecord())return;
 const next=appendReviewTemplate(input.value,input.maxLength);
 if(next===null){
  notice.textContent='The review template is already present or there is not enough space. Your notes are unchanged.';
  return;
 }
 const start=input.value.trim()?input.value.length+2:input.value.length;
 input.value=next;
 input.dispatchEvent(new Event('input'));
 input.focus();
 input.setSelectionRange(start,start);
});
$('reviewForm').addEventListener('submit',event=>{
 event.preventDefault();
 const latest=readSetupJournal(storage),record=latest.find(row=>row.id===active),draft=currentDraft();
 if(!record||!draft){
  refresh();
  return;
 }
 const {edited,conflicts}=reviewEdits(record,draft);
 const newConfirmation=JSON.stringify([record.id,...conflicts.map(key=>[key,record[key],edited[key]])]);
 if(conflicts.length&&confirmation!==newConfirmation){
  confirmation=newConfirmation;
  notice.textContent='A review changed elsewhere. Your edits are still here. To replace the conflicting '+conflicts.join(' and ')+', press Save again.';
  return;
 }
 if(!writeSetupJournal(storage,latest.map(row=>row.id===active?{...row,...edited}:row))){
  notice.textContent='Could not save. Your edits are still here; keep this page open and try again.';
  return;
 }
 const hasEdits=Object.keys(edited).length>0;
 confirmation='';
 drafts.set(active,buildDraft({...record,...edited}));
 refresh();
 notice.textContent=hasEdits?'Review saved.':'No changes to save.';
});
window.addEventListener('storage',event=>{
 if(event.key===null||event.key===SETUP_JOURNAL_KEY||event.key?.startsWith(ENTRY_LOG_PREFIX))refresh();
});
window.addEventListener('pageshow',refresh);
document.addEventListener('riskdesk:sync-applied',refresh);
window.addEventListener('riskdesk:sync-applied',refresh);
refresh();
