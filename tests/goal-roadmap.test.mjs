import test from 'node:test';
import assert from 'node:assert/strict';
import {planGoalRoadmap} from '../public/goal-roadmap.mjs';
import {positionCompoundAccount} from '../public/compound-sheet.mjs';

test('the target covers the optional goal only at a valid bounded size and conservative cents',()=>{
 assert.equal(planGoalRoadmap({goal:0,reward:79,loss:5,room:100}),null);
 assert.equal(planGoalRoadmap({goal:70,reward:79,loss:5,room:100}).kind,'covered');
 assert.equal(planGoalRoadmap({goal:79,reward:78.999,loss:5,room:100}).kind,'roadmap');
 assert.equal(planGoalRoadmap({goal:75,reward:79,loss:5,room:4}).kind,'waiting');
 assert.equal(planGoalRoadmap({goal:75,reward:-1,loss:5,room:100}).kind,'waiting');
});
test('chart counts the current target only hypothetically and the scenarios retain losses and required pace',()=>{
 const x=planGoalRoadmap({goal:200,reward:79,loss:5,room:15});
 assert.equal(x.remainingIfWin,121);
 assert.equal(x.wins,3);
 assert.deepEqual(x.windows.map(w=>[w.days,w.wins,w.weeklyWins]),[[30,3,.7],[60,3,.35],[90,3,21/90]]);
 assert.deepEqual(x.scenarios.map(s=>s.upfrontBlocked),[false,false,true]);
 assert.equal(planGoalRoadmap({goal:157,reward:79,loss:5,room:100}).scenarios[1].wins,3);
});
test('compound handoff preserves optional model but rejects losses above the original cap',()=>{
 const data={equity:2500,room:100,risk:5,goal:200,minimum:0.02,createdAt:1,
  ticket:{type:'perp',instrument:'BTC-PERP',tier:'medium',loss:4.99,reward:79,costsIncluded:false}};
 assert.deepEqual(positionCompoundAccount(data),data);
 assert.equal(positionCompoundAccount({...data,ticket:{...data.ticket,loss:5.01}}),null);
});
