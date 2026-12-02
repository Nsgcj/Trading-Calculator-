export const modes = ['fundamental', 'cm'];
export const steps = ['Account & rules', 'Idea', 'Entry & Targets', 'Risk', 'Review'];
export const horizons = Object.freeze({
 scalp: 'Scalp: define the execution window and a time exit. Do not turn it into a swing.',
 intraday: 'Intraday: define the session, first target and same-day flat deadline.',
 swing: 'Swing: record the event and gap risks, and verify overnight permission.',
 holding: 'Stock holding: record the thesis horizon, event gaps, overnight permission and review date.'
});
export const defaults = {step: 0, account: '', horizon: '', rules: '', ruleSource: '', verified: false, exposure: '', remaining: '', daily: '', reserve: '', symbol: '', market: '', session: '', why: '', invalidates: '', bias: '', structure: '', direction: '', map: '', zone: '', proofFrame: '', entry2Proof: '', conflict: '', trigger: '', clock: '', clockState: '', play: '', playState: '', compass: '', side: '', entry: '', entry2: '', stop: '', target: '', target2: '', exitPlan: '', ideaCap: '', pointValue: '', tickSize: '', min: '', lotStep: '', quantity: '', quantity2: '', costPerUnit: '', realized: '', minReward: '', specVerified: false};
export const storageKey = 'risk-desk-sop-guide-v1';
export function hydrate(raw) {
 const fresh = {mode:'fundamental', plans:{fundamental:{...defaults},cm:{...defaults}}};
 try {
  const saved = JSON.parse(raw);
  if (!saved || typeof saved !== 'object') return fresh;
  if (modes.includes(saved.mode)) fresh.mode = saved.mode;
  for (const mode of modes) for (const [key, value] of Object.entries(defaults)) {
   const incoming = saved.plans?.[mode]?.[key];
   if (typeof incoming === typeof value && (key !== 'step' || steps[incoming])) fresh.plans[mode][key] = incoming;
  }
 } catch {}
 return fresh;
}
const isText = (s) => typeof s === 'string' && !!s.trim();
const n = (v) => v === '' || v == null ? NaN : Number(v);
const pos = (v) => Number.isFinite(v) && v > 0;
const nonneg = (v) => Number.isFinite(v) && v >= 0;
const inc = (v, step) => pos(step) && Math.abs(v / step - Math.round(v / step)) < 1e-7;
const aligned = (q, min, step) => q >= min && inc(q-min, step);
const near = 1e-8;
export function assess(plan, mode) {
 const p = {...defaults,...plan}, cm = mode === 'cm';
 const checks = Array.from({length:4}, () => []);
 const block = (i, text, hard=false) => checks[i].push({text, hard});
 if (!['prop','perp','live'].includes(p.account) || !Object.hasOwn(horizons,p.horizon)) block(0,'Choose account type and trade horizon.');
 if (!isText(p.rules) || !isText(p.ruleSource) || !p.verified) block(0,'Record and confirm the current account rules and their source.');
 const remaining=n(p.remaining), daily=n(p.daily), exposure=n(p.exposure), reserve=n(p.reserve);
 if (![remaining,daily,exposure,reserve].every(nonneg)) block(0,'Enter both remaining loss limits, unaccounted open risk and reserve. Enter 0 only where it actually applies.');
 const headroom = [remaining,daily,exposure,reserve].every(nonneg) ? Math.max(0,Math.min(remaining,daily)-exposure-reserve) : null;
 if(headroom===0) block(0,'No loss headroom remains after other exposure and reserve.',true);
 if (!isText(p.symbol) || !isText(p.market) || !isText(p.session) || !isText(p.why) || !isText(p.invalidates) || !p.bias) block(1,'Identify the market, reason for the move, conditional bias and what changes the idea.');
 if (!isText(p.structure)) block(1,'Record the confirmed hourly or higher-timeframe structure.');
 if (cm) {
  if (!['aligned','neutral','approved'].includes(p.conflict)) block(1,'Resolve the research/structure conflict under your approved CM rules.');
  if (!['long','short'].includes(p.direction)) block(1,'Record a confirmed Blueprint direction; unclear structure does not authorize a trade.');
  if (p.direction && p.side && p.direction !== p.side) block(2,'Trade side disagrees with Blueprint.',true);
  if (!isText(p.clock) || !['pass','blocked'].includes(p.clockState)) block(2,'Record the session/news window and verify the Clock gate.');
  if (p.clockState==='blocked') block(2,'Clock gate blocked.',true);
  if (!/^P[1-8]$/.test(p.play) || !['pass','failed'].includes(p.playState)) block(2,'Pick an existing P1–P8 and confirm its exact approved rules.');
  if (p.play==='N0' || p.playState==='failed') block(2,'No qualifying Chicken Man play.',true);
  if (p.entry2!=='' || p.quantity2!=='') block(2,'Standalone scaling is not available in Chicken Man mode.',true);
 } else if (!isText(p.map) || !['bull','bear','poc'].includes(p.zone) || !['30m','45m','60m'].includes(p.proofFrame)) {
  block(2,'Record the preset profile boundaries, selected zone and one completed confirmation timeframe.');
 }
 if (!['long','short'].includes(p.side) || !isText(p.trigger) || !isText(p.exitPlan)) block(2,'Record side, observed proof and the exit/management plan.');
 const entry=n(p.entry), entry2=n(p.entry2), stop=n(p.stop), target=n(p.target), target2=n(p.target2);
 const hasSecond=!cm&&p.entry2!=='', sign=p.side==='long'?1:-1;
 if (![entry,stop,target].every(pos) || (hasSecond&&!pos(entry2)) || (p.target2!==''&&!pos(target2))) block(2,'Enter positive prices for entry, stop and first target (and optional prices if used).');
 if (hasSecond&&!isText(p.entry2Proof)) block(2,'The second leg requires its own preplanned fresh confirmation.');
 const geometry=[entry,stop,target].every(pos)&&(!hasSecond||pos(entry2))&&['long','short'].includes(p.side);
 const validGeometry=geometry && [entry,...(hasSecond?[entry2]:[])].every(e=>sign*(e-stop)>0&&sign*(target-e)>0) && (p.target2===''||(pos(target2)&&sign*(target2-target)>0));
 if (geometry&&!validGeometry) block(2,'The stop must be on the loss side of every entry, and targets must be in the profit direction.',true);
 const cap=n(p.ideaCap), value=n(p.pointValue), tick=n(p.tickSize), min=n(p.min), lot=n(p.lotStep), qty=n(p.quantity), qty2=n(p.quantity2), cost=n(p.costPerUnit), realized=n(p.realized), minR=n(p.minReward);
 if (![cap,value,tick,min,lot,qty,minR].every(pos)||![cost,realized].every(nonneg)) block(3,'Provide a risk cap, verified USD price-unit value, tick size, order size and increment, intended size, costs, prior losses and minimum reward/risk.');
 if (!p.specVerified) block(3,'Verify contract and quantity specifications; inverse or unsupported contracts must use the appropriate calculator.');
 if (hasSecond&&!pos(qty2)) block(3,'Enter intended size for the second leg.');
 if (!hasSecond&&p.quantity2!=='') block(3,'Remove second-leg size or enter its price.');
 const allowed = pos(cap)&&headroom!==null&&nonneg(realized) ? Math.min(cap,headroom+realized) : null;
 const legs = [{price:entry,q:qty},...(hasSecond?[{price:entry2,q:qty2}]:[])];
 const prices=[entry,stop,target,...(hasSecond?[entry2]:[]),...(p.target2!==''?[target2]:[])];
 if (pos(tick)&&prices.some(price=>pos(price)&&!inc(price,tick))) block(3,'Every price must align to the verified price tick.',true);
 if (pos(min)&&pos(lot)&&legs.some(({q})=>pos(q)&&!aligned(q,min,lot))) block(3,'The intended size must meet the platform minimum and valid quantity increments.',true);
 let risk=null, reward=null, rewardR=null, maxFirst=null;
 if(validGeometry&&pos(value)&&nonneg(cost)&&nonneg(realized)) {
  const perUnit = (e) => Math.abs(e-stop)*value+cost;
  const otherLegRisk = hasSecond ? (pos(qty2)?perUnit(entry2)*qty2:null) : 0;
  if (allowed!==null&&pos(min)&&pos(lot)&&otherLegRisk!==null) {
   const raw=(allowed-realized-otherLegRisk)/perUnit(entry);
   maxFirst=raw+near<min?0:Number((min+Math.floor((raw-min+near)/lot)*lot).toPrecision(12));
   if (!maxFirst) block(3,'The minimum first order cannot fit within the remaining setup budget.',true);
  }
  if(legs.every(({q})=>pos(q))) {
   risk=realized+legs.reduce((sum,{price,q})=>sum+perUnit(price)*q,0);
   reward=legs.reduce((sum,{price,q})=>sum+(Math.abs(target-price)*value-cost)*q,0)-realized;
   rewardR=reward/risk;
   if (allowed!==null&&risk>allowed+near) block(3,'Total setup loss exceeds the usable account or idea cap.',true);
   if ((pos(minR)&&rewardR<minR)||reward<=0) block(3,'The first target does not meet your net reward/risk rule.',true);
  }
 }
 const issues=checks.flat();
 return {checks,issues,headroom,allowed,risk,reward,rewardR,maxFirst,status:issues.some(x=>x.hard)?'NO TRADE':issues.length?'WAIT':'PLAN COMPLETE'};
}
