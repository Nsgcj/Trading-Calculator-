// Present existing review results without deriving a signal or a new gate.
export function decisionCard(chosen,result,mode,question){
 const cm=mode==='cm';
 const hasStructure=typeof chosen.structure==='string' && chosen.structure.trim()!=='';
 const side=cm?(hasStructure?chosen.direction:undefined):chosen.side;
 const name={long:'Long',short:'Short'};
 const direction=side==='long'||side==='short'?name[side]:'Not recorded in selected fields';
 const source=cm?'Recorded 1H+ Blueprint':'Planned side for Fundamental mode';
 const blocker=result.issues.find(i=>i.hard);
 const next=blocker?.text??question?.text??result.issues[0]?.text??
  'Before acting, verify current account rules and market, session and news conditions independently.';
 return {direction,source,status:result.status,next};
 const recorded = value => typeof value==='string' && value.trim() ? value.trim() : 'Not recorded';
 const location=cm?recorded(chosen.structure):[chosen.zone ? {bull:'Bull zone',bear:'Bear zone',poc:'POC zone'}[chosen.zone]:null,
   typeof chosen.map==='string'?chosen.map.trim():null].filter(Boolean).join(' · ')||'Not recorded';
 return {direction,source,status:result.status,next,location,trigger:recorded(chosen.trigger),
   stop:recorded(chosen.stop),target:recorded(chosen.target),cap:result.allowed??null};
}
