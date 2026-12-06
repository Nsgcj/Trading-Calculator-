import assert from 'node:assert/strict';
import test from 'node:test';
import { compoundPresets, computeSheet, positionCompoundAccount } from '../public/compound-sheet.mjs';

const example = { equity: 500, room: 10, goal: 100, basis: 'equity', amount: 2, losses: 5, keep: 50 };

test('equity, drawdown, and requested versus capped dollar risk stay distinct', () => {
  const report = computeSheet(example);
  assert.equal(report.requested, 10);
  assert.equal(report.risk, 1);
  assert.equal(report.afterStreak, 5);
  assert.equal(report.roomPctEquity, .02);
  assert.equal(report.riskPctEquity, .002);
  assert.equal(report.riskPctRoom, .1);
  assert.equal(computeSheet({ ...example, basis: 'room' }).risk, .2);
  assert.equal(computeSheet({ ...example, basis: 'dollars', amount: .75 }).risk, .75);
});

test('goal milestones are generated without history and do not add closed P&L twice', () => {
  const report = computeSheet({ ...example, earned: 20 });
  assert.equal(report.remaining, 80);
  assert.deepEqual(report.steps[0], { fraction: .25, added: 20, room: 30, equity: 520, requested: 10.4, ceiling: 3, risk: 3 });
  assert.equal(report.steps.at(-1).room, 90);
  assert.equal(computeSheet({ ...example, earned: -20 }).remaining, 120);
  assert.equal(computeSheet({ ...example, earned: 100 }).steps.length, 0);
});

test('partial data remains useful; zero drawdown never shows executable risk', () => {
  const partial = computeSheet({ ...example, amount: undefined });
  assert.equal(partial.risk, null);
  assert.equal(partial.roomPctEquity, .02);
  assert.equal(partial.steps.length, 4);
  assert.equal(computeSheet({ ...example, goal: undefined }).risk, 1);
  assert.equal(computeSheet({ ...example, room: 0 }).risk, 0);
  assert.equal(computeSheet({ ...example, minimum: 1.01 }).blocked, true);
});

test('guard never rounds risk up through the failure floor', () => {
  const report = computeSheet({ ...example, room: .15, keep: 0, losses: 3 });
  assert.equal(report.risk, .04);
  assert.ok(report.afterStreak >= .01);
  assert.equal(computeSheet({ ...example, room: .03, losses: 4 }).risk, 0);
});

test('nine named presets use drawdown and the loss streak, not equity or the profit target', () => {
  const presets = compoundPresets();
  assert.deepEqual(presets.map(p => p.label), ['Low 1', 'Low 2', 'Low 3', 'Normal 1', 'Normal 2', 'Normal 3', 'High 1', 'High 2', 'High 3']);
  const scenario = (p, room, goal, losses = 5) =>
    computeSheet({ ...example, room, goal, losses, basis: 'room', amount: p.riskPercent, keep: p.keep });
  assert.deepEqual(presets.map(p => scenario(p, 10, 100).risk), [.3, .4, .5, .7, 1, 1.2, 1.4, 1.6, 1.8]);
  assert.deepEqual(presets.map(p => scenario(p, 1000, 1500).risk), [30, 40, 50, 70, 100, 120, 140, 160, 180]);
  assert.equal(scenario(presets[4], 1000, 1500).afterStreak, 500);
  assert.equal(scenario(presets[4], 1000, 1500).steps[0].added, 375);
  assert.equal(scenario(presets[4], 1000, 2000).risk, 100);
  assert.ok(scenario(compoundPresets(7)[4], 1000, 1500, 7).afterStreak >= 500);
  assert.deepEqual(compoundPresets(4), []);
});

test('position to compound strips private or unrelated fields and cannot import excess risk', () => {
 const data={equity:500,room:20,risk:5,goal:60,createdAt:1,minimum:0.35,entry:40000};
 assert.deepEqual(positionCompoundAccount(data),{equity:500,room:20,risk:5,goal:60,minimum:0.35,createdAt:1});
 assert.equal(positionCompoundAccount({...data,risk:21}),null);
 assert.equal(positionCompoundAccount({...data,room:501}),null);
 assert.equal(positionCompoundAccount({...data,goal:undefined}).goal,null);
});
