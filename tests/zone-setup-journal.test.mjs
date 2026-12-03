import test from 'node:test';
import assert from 'node:assert/strict';
import {SETUP_JOURNAL_KEY, SETUP_OUTCOMES, readSetupJournal, writeSetupJournal} from '../public/guide/zones/setup-journal.mjs';

const memory = () => {
  const data = new Map();
  return {getItem(key){return data.get(key) ?? null;}, setItem(key, value){data.set(key, value);}};
};
const sample = {
  id: 'idea-1', name: 'Daily short / 4H retracement', createdAt: '2026-12-03T01:00:00.000Z', outcome: 'open', notes: '',
  plan: {
    chart: 'f-mes', mainTimeframe: 'daily', anchor: '7322.25', invalidation: '7674.50', buffer: '2', wick: '',
    zones: [{entry:'7400.00',local:'7420',target:'7350',open:true}],
    contexts: {'4h': {direction:'long',status:'confirmed',anchor:'7400.00',invalidation:'7350',open:true}},
    references: {high0:'7674.50',low0:'7322.25'},
  },
};

test('journal saves and restores only chart inputs, with no risk or account snapshot', () => {
  const storage = memory();
  assert.equal(writeSetupJournal(storage, [{...sample, selectedAccounts: ['mine'],
    plan: {...sample.plan, tradeRisk: 100, balances: {account:5000},
      contexts: {...sample.plan.contexts, '4h': {...sample.plan.contexts['4h'], account:'mine'}}},
  }]), true);
  const records = readSetupJournal(storage);
  assert.deepEqual(records, [sample]);
  assert.doesNotMatch(storage.getItem(SETUP_JOURNAL_KEY), /balances|tradeRisk|mine/);
  records[0].plan.zones[0].entry = '';
  assert.equal(readSetupJournal(storage)[0].plan.zones[0].entry, '7400.00');
});

test('played out and invalidated outcomes round trip without changing the chart map', () => {
  const storage = memory();
  for (const outcome of SETUP_OUTCOMES) {
    const updated = {...sample, outcome, notes: 'Reviewed after the session.'};
    assert.equal(writeSetupJournal(storage, [updated]), true);
    assert.deepEqual(readSetupJournal(storage), [updated]);
  }
});

test('partial plans can be saved and numeric field values survive as form strings', () => {
  const storage = memory();
  assert.equal(writeSetupJournal(storage, [{...sample, createdAt: 0, plan:{chart:'f-mes', anchor: 7322.25, references: {high0:7600}}}]), true);
  const [idea] = readSetupJournal(storage);
  assert.equal(idea.createdAt, 0);
  assert.equal(idea.plan.anchor, '7322.25');
  assert.equal(idea.plan.invalidation, '');
  assert.deepEqual(idea.plan.references, {high0: '7600'});
});

test('corrupt or denied storage does not crash, and invalid writes do not overwrite saved ideas', () => {
  const storage = memory();
  storage.setItem(SETUP_JOURNAL_KEY, '{oops');
  assert.deepEqual(readSetupJournal(storage), []);
  assert.equal(writeSetupJournal(storage, [sample]), true);
  assert.equal(writeSetupJournal(storage, [sample, {...sample}]), false);
  assert.equal(writeSetupJournal(storage, [null]), false);
  assert.deepEqual(readSetupJournal(storage), [sample]);
  assert.deepEqual(readSetupJournal(undefined), []);
  assert.equal(writeSetupJournal({setItem(){throw Error('blocked');}}, [sample]), false);
});
