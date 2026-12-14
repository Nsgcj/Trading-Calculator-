const positive = value => Number.isFinite(value) && value > 0;
const cents = (value, up) => {
  if(!Number.isFinite(value)||value<0||value>Number.MAX_SAFE_INTEGER/100)return null;
  const scaled=value*100;
  return up ? Math.ceil(scaled-1e-7) : Math.floor(scaled+1e-7);
};

// Fixed effects from the same rounded ticket. No assumed win rate, drawdown path, or fills.
export function planGoalRoadmap({goal,reward,loss,room}={}) {
  const g=cents(goal,true);
  if(g===null||g<=0)return null;
  const w=cents(reward,false), l=cents(loss,true), r=cents(room,false);
  if(!w||!l||!r||l>r)return {goal:g/100,kind:'waiting'};
  const required=(n)=>Math.ceil((g+n*l)/w);
  const wins=required(0), covers=w>=g;
  const scenarios=[0,1,3].map(losses=>({losses,wins:required(losses),lossCost:l*losses/100,
    upfrontBlocked:losses*l>=r}));
  return {kind:covers?'covered':'roadmap',goal:g/100,reward:w/100,loss:l/100,remainingIfWin:Math.max(0,g-w)/100,
    wins,scenarios,windows:[30,60,90].map(days=>({days,wins,weeklyWins:wins*7/days}))};
}
