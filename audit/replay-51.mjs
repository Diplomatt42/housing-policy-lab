// From the repository root run node audit/replay-51.mjs [--check].
// Refuse a changed vintage or an incomplete state inventory. No network or packages.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {MODEL_VERSION, PARAMETERS, PRESETS, POLICY_KEYS, runScenario, traceScenario} from '../model/engine.mjs';
import dataset from '../data/states.json' with {type:'json'};
import beyond from '../maps-v3/src/beyond-reported.json' with {type:'json'};
import {historyMiss} from '../maps-v3/src/cases.mjs';
import {groups} from '../maps/src/catalog.mjs';

const rows=[], close=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-7, x+' vs '+y);
assert.equal(MODEL_VERSION,'1.3.0');
assert.equal(dataset.version,'federal-2025-v3');
assert.equal(PARAMETERS.length,26);
assert.deepEqual(groups.flatMap(g=>g[1]).sort(),PARAMETERS.map(p=>p.key).sort());
assert.equal(dataset.states.length,51);
assert.equal(new Set(dataset.states.map(s=>s.id)).size,51);
for(const state of dataset.states.toSorted((a,b)=>a.id.localeCompare(b.id,'en-US'))){
  const run=(name,edits={})=>runScenario(state,{preset:name,...PRESETS[name].policies,...edits});
  const base=run('baseline'), pkg=run('package'), q=state.transit.majorTransitStops;
  assert.ok(Number.isSafeInteger(q)&&q>=0);
  const trace=traceScenario(state,pkg.inputs), m=trace.mechanisms,t=trace.totals;
  const singles=POLICY_KEYS.map(k=>run(k)),[adu,middle,tod,parking,fees]=singles;
  const sum=singles.reduce((s,r)=>s+r.difference,0);
  const latest=state.permits.find(r=>r.year===2025), f=pkg.marketFeasibility.multiplier;
  const cost=pkg.inputs.constructionCost;
  const home=state.market.medianHomeValue,rent=state.market.medianGrossRent,vacant=state.market.vacancyRate;
  const simple=(home+12*rent*(1-vacant)/.06)/(2*cost);
  close(simple,f);
  close(cost,Math.round(314048*(.7+.3*state.constructionLabor.medianHourlyWage/34.90)));
  close(base.baseline,latest.total*5);
  close(base.difference,0);
  close(tod.difference,Math.min(q*100*.05*f*4/5,latest.total*.25*4)*.8);
  close(totals(t),pkg.difference);
  close(t.baseline+t.difference,t.reform);
  close(adu.difference*7/6,middle.difference);
  close(fees.difference*.576,parking.difference);
  close(sum-pkg.difference,(m.overlappingSitesRemoved*m.aduRate+m.todOverlapUnits+t.capForegone)*.8);
  const history=historyMiss(state,'latest-year');
  assert.equal(history.count,8);
  const byCapacity=n=>run('tod',{todUnitsPerStop:n}).difference;
  const fivefold=byCapacity(500);
  close(fivefold,run('tod',{todUnitsPerStop:250,todUptake:.1}).difference);
  const row={id:state.id,sites2025:q,permitUnits2025:latest.total,singleFamilyUnits:state.singleFamilyStock.value,
    attachedPct:100*state.singleFamilyStock.attached/state.singleFamilyStock.value,
    estimatedBeyondReportedPct:100*beyond[state.id]/latest.total,historyMissPct:100*history.relative,
    wagePerHour:state.constructionLabor.medianHourlyWage,borrowedUSDperUnit:cost,feasibility:f,
    baseline5yr:base.baseline,aduAlone:adu.difference,middleAlone:middle.difference,
    transitAlone:tod.difference,parkingAlone:parking.difference,feesAlone:fees.difference,
    transitHalfResponse:run('tod',{responseScale:.5}).difference,
    transit500units:fivefold,transit1000units:byCapacity(1000),
    transitAddedLast:pkg.difference-run('package',{tod:false}).difference,
    transitAllocatedGross:t.deliveredTod,sumAlone:sum,sharedSitesRemoved:m.overlappingSitesRemoved,
    aduGrossOverlap:m.overlappingSitesRemoved*m.aduRate,transitGrossOverlap:m.todOverlapUnits,
    requested:t.requestedGross,capacityLoss:t.capForegone,gross:t.deliveredGross,displaced:t.displaced,
    packageAdded:t.difference,packageTotal:t.reform,sumMinusPackage:sum-t.difference,packagePct:100*t.difference/t.baseline,
    packageHalfResponse:run('package',{responseScale:.5}).difference,package1_5response:run('package',{responseScale:1.5}).difference,
    teardownProxy:t.demolitionProxy,packageAt600k:run('package',{constructionCost:600000}).difference};
  for(const [k,v] of Object.entries(row))if(k!=='id')assert.ok(Number.isFinite(v),row.id+' '+k);
  rows.push(row);
}
function totals(t){close(t.requestedGross-t.capForegone,t.deliveredGross);return t.deliveredGross-t.displaced;}
const row=id=>rows.find(r=>r.id===id);
const total=k=>rows.reduce((s,r)=>s+r[k],0);
assert.equal(total('sites2025'),4128);
assert.equal(rows.filter(r=>!r.sites2025&&r.transitAlone===0).length,15);
assert.equal(row('MN').baseline5yr,104735);
for(const [id,key,v] of [['MN','packageAdded',8700.43],['MN','transitAlone',165.64],['CA','packageAdded',83084.8],['CA','packageAt600k',35440.15],['WY','transitAlone',0],['WY','sites2025',0]]){
  assert.equal(+row(id)[key].toFixed(2),v);
}
const wy=structuredClone(dataset.states.find(s=>s.id==='WY'));
delete wy.transit.majorTransitStops;
assert.throws(()=>runScenario(wy,PRESETS.tod.policies),/Missing station/);
const columns=Object.keys(rows[0]);
const csv=[columns.join(','),...rows.map(r=>columns.map(k=>{
  const v=r[k];return typeof v==='string'||Number.isInteger(v)?v:+v.toFixed(8);
}).join(','))].join('\n')+'\n';
// Reconcile an earlier sensitivity table at full precision. This is a control
// check on the previous report, never a choice of a replacement default.
for(const [units,uptake,first,soloLimits,jointLimits,expected] of [
  [100,.05,0,0,5,16688.99],[500,.05,6,0,8,83444.95],[250,.1,6,0,8,83444.95],
  [1000,.05,11,2,13,162555.56],[1000,.1,21,5,13,277687.87]
]) {
  let largest=0, solo=0, joint=0, transit=0;
  for(const st of dataset.states){
    const run=name=>runScenario(st,{...PRESETS[name].policies,todUnitsPerStop:units,todUptake:uptake});
    const toy=run('tod'), all=run('package');
    transit+=toy.difference;
    largest+=Number(POLICY_KEYS.filter(k=>k!=='tod').every(k=>toy.difference>run(k).difference));
    solo+=Number(toy.accounting.capForegone>0);
    joint+=Number(all.accounting.capForegone>0);
  }
  assert.deepEqual([largest,solo,joint,+transit.toFixed(2)],[first,soloLimits,jointLimits,expected]);
}
assert.equal(rows.filter(r=>r.historyMissPct>r.packagePct).length,46);
const target=new URL('JURISDICTIONS_51.csv',import.meta.url);
if(process.argv.includes('--check'))assert.equal(readFileSync(target,'utf8').replaceAll('\r\n','\n'),csv);
else writeFileSync(target,csv);
console.log('51 rows, '+columns.length+' columns. SHA-256 '+createHash('sha256').update(csv).digest('hex'));
console.log({sites:total('sites2025'),baseline:total('baseline5yr'),transit:total('transitAlone'),zero:rows.filter(r=>!r.sites2025).map(r=>r.id),capped:rows.filter(r=>r.capacityLoss>0).map(r=>r.id)});
console.table(['MN','CA','WY','NY','MA','DC'].map(id=>Object.fromEntries(['id','sites2025','feasibility','transitAlone','transitHalfResponse','transitAddedLast','sumAlone','capacityLoss','gross','displaced','packageAdded','teardownProxy'].map(k=>[k,row(id)[k]]))));
