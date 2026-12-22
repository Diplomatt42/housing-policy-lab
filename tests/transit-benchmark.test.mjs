import test from 'node:test';
import assert from 'node:assert/strict';
import dataset from '../data/states.json' with {type:'json'};
import {PRESETS, runScenario, traceScenario, stateDefaults, comparePresets} from '../model/engine.mjs';
import {createScenarioFile, restoreScenarioFile} from '../model/scenario-file.mjs';
import {createComparisonFile, restoreComparisonFile} from '../model/scenario-comparison.mjs';

const close = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-7, `${value} != ${expected}`);
const fixture = {id:'test', transit:{majorTransitStops:10}, singleFamilyStock:{value:1000},
  permits:[2023,2024,2025].map(year=>({year,total:100}))};
const settings = {...PRESETS.tod.policies, preset:'tod', todUnitsPerStop:50, todUptake:.20,
  responseScale:1, marketFactor:1, marketMode:'neutral', lagYears:1.5, capacityCap:1, displacement:.20};

test('ten stations at fifty incremental units and 20% uptake yield 70 requests in 3.5 active years',()=>{
  const {totals,annual,mechanisms} = traceScenario(fixture,settings);
  close(mechanisms.todCapacity,500);
  close(mechanisms.todBeforeOverlap,70);
  close(totals.requestedTod,70);
  close(totals.deliveredTod,70);
  close(totals.difference,56);
  annual.forEach((row,i)=>close(row.requestedTod,[0,10,20,20,20][i]));
});

test('joint zoning deducts only realized duplicate units before one cap and displacement',()=>{
  const inputs = {...settings, ...PRESETS.package.policies, lagYears:0, aduEligibleShare:1,
    middleEligibleShare:1, aduUptake:.01, middleUptake:.01, middleUnits:2,
    todOverlapShare:.50, requiredParking:0, feeReductionShare:0, capacityCap:.1};
  // Ten middle sites yield twenty units. The remaining 990 sites yield 9.9 ADUs.
  // Of 100 TOD requests, at most 29.9 are duplicates, even at a 50% overlap assumption.
  const {totals,mechanisms,annual} = traceScenario(fixture,inputs);
  close(mechanisms.todOverlapUnits,29.9);
  close(totals.requestedTod,70.1);
  close(totals.requestedGross,100);
  close(totals.capForegone,50);
  close(totals.displaced,10);
  close(totals.difference,40);
  for(const row of annual) close(row.deliveredTod,7.01);
  const independent = traceScenario(fixture,{...inputs,todOverlapShare:0});
  close(independent.totals.requestedGross,129.9);
  close(independent.totals.difference,40);
});

test('missing, invalid and zero stations are distinct; saturation, delay and a closed cap are bounded',()=>{
  for(const count of [null,-1,1.1,NaN,'0',undefined]) {
    const state = {...fixture,transit:{majorTransitStops:count}};
    assert.throws(()=>runScenario(state,settings),/station count/);
    assert.equal(runScenario(state,{...settings,tod:false}).difference,0);
  }
  assert.throws(()=>runScenario(fixture,{...settings,costPinned:'yes'}),/true or false/);
  const zero = runScenario({...fixture,transit:{majorTransitStops:0}},settings);
  assert.equal(zero.difference,0);
  assert.ok(zero.warnings.some(w=>w.includes('zero qualifying')));
  for(const change of [{todUptake:0},{todUnitsPerStop:0},{responseScale:0},{lagYears:5},{capacityCap:0}])
    close(runScenario(fixture,{...settings,...change}).difference,0);
  const saturated=traceScenario(fixture,{...settings,todUptake:1,responseScale:3,marketFactor:2,lagYears:0});
  close(saturated.mechanisms.todRate,1);
  close(saturated.totals.requestedTod,500);
});

test('all five benchmarks and their package share one state cost anchor and one annual capacity budget',()=>{
  for(const state of dataset.states){
    const expectedCost = Math.round(314048 * (.7 + .3 * state.constructionLabor.medianHourlyWage / 34.9));
    assert.equal(stateDefaults(state).constructionCost,expectedCost);
    close(state.constructionLabor.workforceShare,state.constructionLabor.employment / state.constructionLabor.totalEmployment);
    assert.ok(Number.isSafeInteger(state.transit.majorTransitStops) && state.transit.majorTransitStops>=0);
    const runs=comparePresets(state);
    assert.deepEqual(runs.map(r=>r.id),['baseline','adu','middle','tod','parking','fees','package']);
    const combined=runs.at(-1);
    assert.ok(combined.difference <= runs.slice(1,-1).reduce((sum,r)=>sum+r.difference,0)+1e-7);
    for(const result of runs){
      assert.equal(result.inputs.constructionCost,expectedCost);
      close(result.reform,result.baseline+result.difference);
      close(result.drivers.reduce((total,driver)=>total+driver.value,0),result.difference);
      for(const row of result.annual) assert.ok(row.grossInduced<=row.baseline*result.inputs.capacityCap+1e-7 && row.reform>=0);
    }
  }
});

test('reported zero states, comparison saves, TOD sensitivity and explicit cost overrides replay',()=>{
  for(const id of ['MN','CA','TX','WY','ND','IA']){
    const state=dataset.states.find(s=>s.id===id);
    const inputs={...PRESETS.tod.policies,preset:'tod'};
    const file=JSON.parse(JSON.stringify(createScenarioFile(dataset,state,inputs)));
    const restored=restoreScenarioFile(file,dataset,state);
    assert.equal(restored.preset,'tod');
    assert.equal(restored.constructionCost,stateDefaults(state).constructionCost);
    const sensitivity=file.assumptionSensitivity.rows;
    assert.ok(sensitivity.some(r=>r.key==='todUptake') && sensitivity.some(r=>r.key==='todUnitsPerStop'));
    assert.equal(runScenario(state,restored).difference,file.result.difference);
    if(['WY','ND','IA'].includes(id)){
      assert.equal(state.transit.majorTransitStops,0);
      assert.ok(sensitivity.every(r=>r.lower.difference===0 && r.upper.difference===0));
    }else assert.ok(file.result.difference>0);
    const pinned=createScenarioFile(dataset,state,{...inputs,costPinned:true,constructionCost:stateDefaults(state).constructionCost});
    assert.equal(restoreScenarioFile(pinned,dataset,state).costPinned,true);
    const entries=[{label:'Indexed',scenario:inputs},{label:'Quoted',scenario:{...inputs,constructionCost:420000}}];
    const saved=createComparisonFile(dataset,state,entries);
    assert.equal(restoreComparisonFile(saved,dataset,state)[1].scenario.constructionCost,420000);
  }
});
