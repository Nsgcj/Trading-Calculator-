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
