import test from 'node:test';
import assert from 'node:assert/strict';
import {decisionCard} from '../public/guide/decision-card.mjs';
import {assess} from '../public/guide/model.mjs';

test('CM never substitutes a planned side or research bias for selected Blueprint evidence',()=>{
 const draft={side:'long',direction:'short',bias:'bullish'};
 assert.equal(decisionCard(draft,assess(draft,'cm'),'cm').direction,'Not recorded in selected fields');
 draft.structure='1H closed below protected swing';
 const card=decisionCard(draft,assess(draft,'cm'),'cm',{text:'Fill an optional detail'});
 assert.equal(card.direction,'Short');
 assert.equal(card.status,'NO TRADE');
 assert.match(card.next,/disagrees with Blueprint/);
});

test('fundamental direction is only the planned side and incomplete evidence stays WAIT',()=>{
 const draft={side:'long',bias:'bearish'};
 const card=decisionCard(draft,assess(draft,'fundamental'),'fundamental',{text:'Check the account rules'});
 assert.equal(card.direction,'Long');
 assert.equal(card.status,'WAIT');
 assert.equal(card.next,'Check the account rules');
 assert.match(card.source,/Planned side/);
});

test('a complete plan does not turn into live authorization',()=>{
 const card=decisionCard({}, {status:'PLAN COMPLETE',issues:[]},'fundamental');
 assert.equal(card.status,'PLAN COMPLETE');
 assert.match(card.next,/independently/);
});
