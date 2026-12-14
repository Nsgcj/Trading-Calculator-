import { planGoalRoadmap } from './goal-roadmap.mjs';
const usd=(n)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);
const count=n=>n.toLocaleString('en-US',{maximumFractionDigits:2});
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;};
function table(heading,labels,rows){
  const node=el('table',undefined,'goal-table');node.append(el('caption',heading));
  const thead=el('thead'), title=el('tr');
  for(const label of labels){const h=el('th',label);h.scope='col';title.append(h);}
  thead.append(title);node.append(thead);
  const body=el('tbody');
  for(const fields of rows){const row=el('tr');for(const field of fields)row.append(el('td',field));body.append(row);}
  node.append(body);return node;
}
export function renderGoalRoadmap(container,input,{costsIncluded=false}={}){
  const road=planGoalRoadmap(input);
  container.hidden=!road;
  container.replaceChildren();
  if(!road)return;
  container.append(el('h3','Profit goal check'));
  if(road.kind==='waiting'){
    container.append(el('p','Add a valid target and a position size that fits your limits to compare with your '+usd(road.goal)+' goal.'));
    return;
  }
  const label=costsIncluded?'after modeled costs':'before execution costs';
  container.append(el('p',road.kind==='covered'
    ? 'If the target fills, this trade covers your '+usd(road.goal)+' goal: '+usd(road.reward)+' '+label+'.'
    : 'If the target fills: '+usd(road.reward)+' '+label+'. Still to go: '+usd(road.remainingIfWin)+'.'));
  container.append(el('p','Nothing is booked. This is a fixed-size illustration, not a forecast or a reason to increase risk.','micro-note'));
  if(road.kind==='covered')return;
  const markers=[...new Set([1,Math.ceil(road.wins/2),road.wins])];
  const chart=el('div',undefined,'goal-chart');
  chart.setAttribute('aria-label','Hypothetical progress by number of target hits, with no losses');
  for(const wins of markers){
    const value=Math.min(road.goal,road.reward*wins);
    const row=el('div',undefined,'goal-chart-row');
    row.append(el('span',count(wins)+' '+(wins===1?'hit':'hits')));
    const progress=el('progress');progress.max=road.goal;progress.value=value;
    progress.setAttribute('aria-label','Goal progress after '+wins+' target hits');
    row.append(progress,el('span',usd(value)));chart.append(row);
  }
  container.append(chart,table('Required pace · no-loss lower bound',['Deadline','Target hits','Hits/week required'],
    road.windows.map(w=>[w.days+' days',count(w.wins),count(w.weeklyWins)])));
  const adverse=el('details',undefined,'flow-optional');
  adverse.append(el('summary','What if there are stop-outs?'),table('Same size and target each trade',['Stop-outs','Extra loss','Target hits needed'],
    road.scenarios.map(s=>[String(s.losses),usd(s.lossCost),s.upfrontBlocked?'Drawdown breached if losses come first':count(s.wins)])),
    el('p','Loss order and firm rules matter. These rows do not estimate the chance of reaching the goal.','micro-note'));
  container.append(adverse);
}
