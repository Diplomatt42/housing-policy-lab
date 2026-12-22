import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULTS,PRESETS,PARAMETERS,runScenario,comparePresets,backtest,validateScenario} from '../model/engine.mjs';

const fixture=()=>({id:'TEST',name:'Synthetic test fixture',version:'fixture-1',transit:{majorTransitStops:2},permits:[2021,2022,2023,2024,2025].map(year=>({year,total:1000})),singleFamilyStock:{value:10000,vintage:2024,source_id:'synthetic'}});
const plain={...DEFAULTS,adu:false,middle:false,parking:false,preset:'baseline',lagYears:0,displacement:0,capacityCap:1,marketFactor:1,annualGrowth:0};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);

test('no policy change exactly reproduces baseline; five annual flows aggregate',()=>{
 const r=runScenario(fixture(),plain); assert.equal(r.baseline,5000); assert.equal(r.reform,5000); assert.equal(r.difference,0); assert.equal(r.annual.length,5); assert.equal(r.annual[0].year,2027); assert.equal(r.annual[4].year,2031); assert.equal(r.sensitivity.low,0); assert.equal(r.sensitivity.high,0);
 near(r.annual.reduce((s,a)=>s+a.reform,0),r.reform);
});
test('independent ADU hand calculation: 10k × 50% × 1% = 50 permits',()=>{
 const r=runScenario(fixture(),{...plain,adu:true,preset:'adu',aduEligibleShare:.5,aduUptake:.01});
 near(r.difference,50); near(r.accounting.grossInduced,50); assert.equal(r.accounting.demolitionProxy,0);
});
test('middle gross authorizations and replacement losses remain distinct',()=>{
 const r=runScenario(fixture(),{...plain,middle:true,preset:'middle',middleEligibleShare:.5,middleUptake:.01,middleUnits:4});
 near(r.difference,200); near(r.accounting.demolitionProxy,50); assert.match(r.metadata.grossNetStatus,/not net/);
});
test('shared sites: middle takes 50 sites, ADU realizes 1% of remaining 4950',()=>{
 const r=runScenario(fixture(),{...plain,adu:true,middle:true,preset:'package',aduEligibleShare:.5,middleEligibleShare:.5,aduUptake:.01,middleUptake:.01,middleUnits:4});
 near(r.accounting.overlappingSitesRemoved,50); near(r.difference,249.5);
 const a=runScenario(fixture(),{...r.inputs,middle:false}).difference;
 const m=runScenario(fixture(),{...r.inputs,adu:false}).difference;
 assert.ok(r.difference<a+m);
});
test('unequal eligibility pools use intersection share, not whole middle pool',()=>{
 const r=runScenario(fixture(),{...plain,adu:true,middle:true,aduEligibleShare:.2,middleEligibleShare:.8,aduUptake:.01,middleUptake:.01,middleUnits:2});
 near(r.accounting.overlappingSitesRemoved,20); near(r.difference,179.8);
});
test('parking hand calculation: 5000 × 50% × (1 space × $20k / $200k) × 1 = 250',()=>{
 const r=runScenario(fixture(),{...plain,parking:true,preset:'parking',parkingAffectedShare:.5,requiredParking:2,voluntaryParking:1,parkingCost:20000,constructionCost:200000,costElasticity:1}); near(r.difference,250);
 const zero=runScenario(fixture(),{...r.inputs,voluntaryParking:2});assert.equal(zero.difference,0);
 const excess=runScenario(fixture(),{...r.inputs,voluntaryParking:3});assert.equal(excess.difference,0);
});
test('parking channel is calculated only on baseline, not new ADU or middle units',()=>{
 const settings={...plain,parking:true,aduEligibleShare:.5,aduUptake:.01,middleEligibleShare:.5,middleUptake:.01};
 const only=runScenario(fixture(),settings);const combined=runScenario(fixture(),{...settings,adu:true,middle:true});
 near(only.drivers[2].value,combined.drivers[2].value);
});
test('delay fractions apply only to policy increment; five-year delay means zero',()=>{
 const settings={...plain,adu:true,aduEligibleShare:1,aduUptake:.01};
 const delayed=runScenario(fixture(),{...settings,lagYears:2.5});near(delayed.difference,50);assert.equal(delayed.annual[0].difference,0);near(delayed.annual[2].difference,10);
 const full=runScenario(fixture(),{...settings,lagYears:5});assert.equal(full.difference,0);assert.equal(full.baseline,5000);
});
test('shared production cap and displacement counted once; driver sum reconciles',()=>{
 const r=runScenario(fixture(),{...plain,adu:true,middle:true,aduEligibleShare:1,middleEligibleShare:1,aduUptake:.05,middleUptake:.05,middleUnits:6,capacityCap:.1,displacement:.2});
 near(r.accounting.grossInduced,500);near(r.accounting.displaced,100);near(r.difference,400);near(r.drivers.reduce((s,d)=>s+d.value,0),400);assert.ok(r.accounting.capForegone>0);
});
test('crowd-out stress permits negative difference without negative reform',()=>{
 const r=runScenario(fixture(),{...plain,adu:true,aduEligibleShare:1,aduUptake:.01,displacement:1.25});near(r.difference,-25);assert.ok(r.reform>=0);
 assert.ok(r.sensitivity.cases.some(c=>c.difference<0));
});
test('shared market assumptions affect both baseline and reform; deterministic sensitivity includes selected and no effect',()=>{
 const r=runScenario(fixture(),{...plain,adu:true,marketFactor:1.5});near(r.baseline,7500);
 assert.deepEqual(r,runScenario(fixture(),r.inputs));
 assert.ok(r.sensitivity.cases.some(c=>c.difference===0));assert.ok(r.sensitivity.low<=r.difference&&r.difference<=r.sensitivity.high);
 for(const c of r.sensitivity.cases)near(c.reform-c.baseline,c.difference);
});
test('already allowed opportunities and nonbinding mandates yield no new effect',()=>{
 const r=runScenario(fixture(),{...plain,adu:true,middle:true,parking:true,aduEligibleShare:0,middleEligibleShare:0,parkingAffectedShare:0}); assert.equal(r.difference,0);
});
test('missing stock blocks ADU/MM but baseline and parking remain runnable',()=>{
 const s=fixture();s.singleFamilyStock=null;assert.throws(()=>runScenario(s,{...plain,adu:true}),/stock input/);assert.doesNotThrow(()=>runScenario(s,plain));assert.doesNotThrow(()=>runScenario(s,{...plain,parking:true}));
});
test('data errors are explicit: nulls, duplicate years, missing latest year and negative totals',()=>{
 for(const bad of [null,NaN,-1]){const s=fixture();s.permits[0].total=bad;assert.throws(()=>runScenario(s,plain),/invalid permit/);}
 const duplicate=fixture();duplicate.permits[1].year=2021;assert.throws(()=>runScenario(duplicate,plain),/duplicate/);
 const gap=fixture();gap.permits.pop();gap.permits.push({year:2026,total:1000});assert.throws(()=>runScenario(gap,plain),/consecutive/);
});
test('invalid controls reject strings, nulls, NaN, bounds and horizon',()=>{
 for(const scenario of [{aduUptake:null},{aduUptake:NaN},{annualGrowth:'0.1'},{aduEligibleShare:1.1},{middleUnits:6.1},{horizon:4},{adu:'true'},{startYear:2025}])assert.throws(()=>runScenario(fixture(),{...plain,...scenario}));
 assert.ok(validateScenario({...plain,requiredParking:3,voluntaryParking:0,parkingCost:100000,constructionCost:100000}).length>0);
});
test('each declared parameter has valid default and benchmark definitions remain exact',()=>{
 assert.deepEqual(validateScenario(DEFAULTS),[]);for(const p of PARAMETERS){assert.ok(DEFAULTS[p.key]>=p.min&&DEFAULTS[p.key]<=p.max);assert.ok(p.evidenceClass && p.sourceId && p.plausibleRange.length===2);}
 assert.match(PRESETS.adu.description,/600/);assert.match(PRESETS.middle.description,/2–6/);assert.match(PRESETS.middle.description,/3 stories/);assert.match(PRESETS.parking.description,/voluntary/);
});
test('scenario serialization round-trips inputs and exact outputs',()=>{
 const r=runScenario(fixture(),{...plain,adu:true,parking:true,preset:'custom'});const exported=JSON.parse(JSON.stringify(r));assert.deepEqual(runScenario(fixture(),exported.inputs),r);assert.equal(exported.metadata.randomSeed,null);
});
test('preset comparison isolates policies despite incoming mixed flags',()=>{
 const results=comparePresets(fixture(),{...plain,adu:true,middle:true,parking:true});assert.equal(results.length,7);assert.equal(results[0].difference,0);assert.equal(results.find(r=>r.id==='adu').inputs.middle,false);
});
test('rolling holdout arithmetic uses only prior years and distinguishes naive comparator',()=>{
 const s=fixture();s.permits=[100,200,300,400,100].map((total,i)=>({year:2020+i,total}));
 const r=backtest(s);assert.equal(r.n,2);assert.equal(r.folds[0].predicted,200);assert.equal(r.folds[1].predicted,300);assert.equal(r.mae,200);assert.equal(r.lastObservationMae,200);near(r.mape,1.25);
 const changed=structuredClone(s);changed.permits[4].total=900;assert.equal(backtest(changed).folds[0].predicted,200);
});
test('zero actuals omit undefined percentage errors without dropping absolute errors',()=>{
 const s=fixture();s.permits[3].total=0;const r=backtest(s);assert.equal(r.n,2);assert.equal(r.folds[0].absolutePercentageError,null);assert.ok(Number.isFinite(r.mape));assert.ok(Number.isFinite(r.mae));
});
test('five-year cumulative holdout freezes training and compares aggregate errors',()=>{
 const s=fixture();s.permits=[100,200,300,400,500,600,700,800].map((total,i)=>({year:2018+i,total}));
 const r=backtest(s).fiveYear;assert.equal(r.n,1);assert.equal(r.folds[0].predicted,1000);assert.equal(r.folds[0].actual,3000);assert.equal(r.mae,2000);assert.equal(r.lastObservationMae,1500);near(r.mape,2/3);
 assert.equal(backtest(fixture()).fiveYear.n,0);assert.equal(backtest(fixture()).fiveYear.mae,null);
});
test('export flags edited assumptions or mismatched policy flags as custom',()=>{
 assert.equal(runScenario(fixture(),DEFAULTS).metadata.isCustomScenario,false);
 assert.equal(runScenario(fixture(),{...DEFAULTS,adu:false}).metadata.isCustomScenario,true);
 assert.equal(runScenario(fixture(),{...DEFAULTS,lagYears:2}).metadata.isCustomScenario,true);
});
