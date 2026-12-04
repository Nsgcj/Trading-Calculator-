import {compoundPresets, computeSheet} from './compound-sheet.mjs';
export const compoundHorizonDays = [30, 60, 90];
export const standardDays = [7, 14, 21, ...compoundHorizonDays];
const finite = Number.isFinite;
const probability = x => Math.min(1, Math.max(0, x));

// When planning a claim, the selected profit goal is the desired net reward.
export function profitNeeded({room, goal, earned=0, split=1, reserve=0, cutoff=0}={}) {
  if (![room,goal,earned,split,reserve,cutoff].every(finite)
    || room <= 0 || goal <= 0 || split <= 0 || split > 1 || reserve < 0 || cutoff < 0) return null;
  if (split === 1 && reserve === 0) return Math.max(0, goal - earned);
  const grossClaim = goal / split;
  const after = Math.max(reserve,cutoff + .01);
  return Math.max(0, grossClaim - earned, grossClaim + after - room);
}

export function modelCompoundOdds({room, goal, win, reward, pace, streak=5, cutoff=0, survival=.9, capStyle='fixed', customDays, minimum}={}) {
  if (!finite(room) || room <= 0 || !finite(goal) || goal <= 0 || !finite(win) || win < 0 || win > 1
    || !finite(reward) || reward <= 0 || reward > 100 || !Number.isInteger(pace) || pace < 1 || pace > 21
    || !finite(cutoff) || cutoff < 0 || cutoff >= room || !finite(survival) || survival < 0 || survival > 1
    || (minimum != null && (!finite(minimum) || minimum < 0))
    || (customDays != null && (!Number.isInteger(customDays) || customDays < 1 || customDays > 180))) return null;
  if (!finite(room + goal) || room > 1e12 || goal > 1e12) return null;
  const days = [...new Set([...standardDays, ...(customDays == null ? [] : [customDays])])].sort((a,b)=>a-b);
  const windows = days.map(days=>({days, trades:Math.floor(days * pace / 7), rows:[]}));
  const count = windows.at(-1).trades;
  const riskStreak = Number.isSafeInteger(streak) && streak >= 5 ? streak : 5;
  for (const preset of compoundPresets(riskStreak)) {
    const risk = computeSheet({room, basis:'room', amount:preset.riskPercent, losses:riskStreak, keep:preset.keep}).risk;
    if (risk <= 0 || (minimum > 0 && minimum - risk > 1e-9)) {
      for (const window of windows) window.rows.push({
        label: preset.label, risk, blocked: true, need: null, active: null, joint: null, hit: null,
      });
      continue;
    }
    const compound = capStyle === 'compound' && risk > 0;
    const portion = risk / room;
    const stepWin = compound ? Math.log1p(portion * reward) : risk * reward;
    const stepLoss = compound ? Math.log1p(-portion) : -risk;
    const gate = compound ? Math.log(cutoff / room) : cutoff - room;
    const target = compound ? Math.log1p(goal / room) : goal;
    const valueAt = (i,w) => w * stepWin + (i-w) * stepLoss;
    let current = new Float64Array(count+1); current[0]=1;
    let pending = new Float64Array(count+1); pending[0] = 1;
    let touchedGoal = 0;
    const atGoal = level => level >= target - 1e-10*Math.min(target,1);
    const results = new Map();
    function capture(i) {
      let active=0, joint=0, need=null;
      for (let w=0;w<=i;w++) {
        const level=valueAt(i,w);
        active+=current[w];
        if (atGoal(level)) {joint+=current[w]; need??=w;}
      }
      results.set(i,{label:preset.label,risk,active:probability(active),joint:probability(joint),hit:probability(touchedGoal),need});
    }
    const checkpoints=new Set(windows.map(w=>w.trades));
    if(checkpoints.has(0)) capture(0);
    for(let i=1;i<=count;i++) {
      const next=new Float64Array(count+1);
      const nextPending=new Float64Array(count+1);
      for(let w=0;w<=i;w++) {
        const level=valueAt(i,w);
        if (level <= gate + 1e-12*Math.min(Math.abs(gate),1)) continue;
        next[w]=(w>0?current[w-1]*win:0)+current[w]*(1-win);
        const firstHitMass=(w>0?pending[w-1]*win:0)+pending[w]*(1-win);
        if(atGoal(level)) touchedGoal += firstHitMass;
        else nextPending[w] = firstHitMass;
      }
      current=next;
      pending=nextPending;
      if(checkpoints.has(i)) capture(i);
    }
    for(const window of windows) window.rows.push(results.get(window.trades));
  }
  for(const window of windows) {
    window.best = window.rows.filter(row=>row.active >= survival - 1e-12 && row.joint > 0)
      .sort((a,b)=>b.joint-a.joint||b.active-a.active||a.risk-b.risk)[0] ?? null;
    window.requiredAverage = window.trades ? goal/window.trades : null;
  }
  return {windows, goal, capStyle};
}
