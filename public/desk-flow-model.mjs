import { calculateRiskReward } from './risk-reward.mjs';
import { sizePosition } from './engine.mjs';
import { computeSheet } from './compound-sheet.mjs';

const present = value => value !== undefined && value !== null && value !== '';
const amount = value => present(value) ? Number(value) : undefined;
const ok = (value, min = 0) => Number.isFinite(value) && value >= min;
const types = new Set(['prop', 'perp', 'personal']);

export function allocation(input = {}) {
  const {type} = input;
  const {equity, room, percent, dollars, daily, goal, maxQty} = Object.fromEntries(
    ['equity','room','percent','dollars','daily','goal','maxQty'].map(key => [key, amount(input[key])]));
  if (!types.has(type)) return {issue:'Choose Prop, Perpetuals, or Personally funded.'};
  if (!ok(equity,0.000001)) return {issue:'Enter current equity above zero.'};
  if (!ok(room) || room > equity || (room > 0 && equity-room===equity)) return {issue:'Enter remaining drawdown between zero and your current equity.'};
  if (percent !== undefined && (!ok(percent) || percent > 100)) return {issue:'Enter a risk percentage from 0 to 100.'};
  if (dollars !== undefined && !ok(dollars)) return {issue:'Enter a nonnegative dollar risk cap.'};
  if (daily !== undefined && !ok(daily)) return {issue:'Enter nonnegative remaining daily loss room.'};
  if (goal !== undefined && !ok(goal)) return {issue:'Enter a nonnegative profit goal.'};
  if (maxQty !== undefined && !ok(maxQty)) return {issue:'Enter a nonnegative maximum quantity.'};
  if (percent === undefined && dollars === undefined) return {issue:'Enter a risk percentage or a dollar cap.'};
  const cap = Math.min(room, daily ?? Infinity, dollars ?? Infinity, percent === undefined ? Infinity : equity * (percent / 100));
  return {cap, goal, account:{equity, floor:equity-room, reserve:0, dailyRemaining:daily, maxQuantity:maxQty, stage:type==='personal'?'personal':undefined, verified:false}};
}

export function planSize(input, levels, instrument, costs = {}) {
  const model = allocation(input);
  if (model.issue) return model;
  if (!model.cap || model.account.maxQuantity === 0) return {...model, issue:'No trade: there is no risk room or position capacity.'};
  const rr = calculateRiskReward(levels);
  if (rr.status !== 'calculated') return {...model, issue:rr.message};
  if (!instrument?.id) return {...model, issue:'Choose an instrument in the Trade Planner.'};
  const result = sizePosition({
    ...costs, account:model.account, instrument, side:rr.side, riskFraction:Math.min(1,model.cap/(model.account.equity-model.account.floor)), dollarCap:model.cap,
    entry:levels.entry, stopMode:'price', stopInput:levels.stop, targetMode:'none',
  });
  // Show reward at the exact entered target for the modeled quantity, using the same cost estimate as the stop.
  const raw = rr.reward * Number(instrument.pointValueQuote) * Number(instrument.quoteToUSD) * result.quantity;
  return {...model, result, reward:raw-result.roundTripCosts};
}

export function sheetChoices(library) {
  if (!Array.isArray(library?.sheets)) return [];
  return library.sheets.flatMap((sheet, sheetIndex) => {
    if (sheet.values?.compoundMode === 'vest' || !Array.isArray(sheet.accounts)) return [];
    return sheet.accounts.flatMap((account, rowIndex) => {
      const equity=amount(account.equity), room=amount(account.room), goal=amount(account.target);
      if (!ok(equity,0.000001) || !ok(room) || room>equity) return [];
      const report=computeSheet({equity,room,goal,earned:amount(account.earned), basis:account.basis || 'room',
        amount:amount(account.risk), minimum:amount(account.minimum), losses:amount(sheet.values?.sheetLosses), keep:amount(sheet.values?.sheetKeep)});
      if (!ok(report.risk,0.000001) || report.blocked) return [];
      const label=[sheet.batch?.name,sheet.name||'Sheet '+(sheetIndex+1),account.name||'Account '+(rowIndex+1)].filter(Boolean).join(' · ');
      return [{label,equity,room,goal,dollars:report.risk}];
    });
  });
}
