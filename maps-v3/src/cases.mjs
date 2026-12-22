import dataset from '../../data/states.json' with {type:'json'};
import {runScenario, stateDefaults, POLICY_KEYS, PRESETS, validateScenario} from '../../model/engine.mjs';
import {integer, plain} from '../../maps/src/format.mjs';

export const states = dataset.states.toSorted((a,b)=>a.name.localeCompare(b.name,'en-US'));
export const names = {
  baseline:'Current-policy baseline', package:'Combined package',
  adu:'ADUs', middle:'2–6 unit Missing Middle', tod:'Transit-Oriented Density',
  parking:'Eliminate Parking Minimums', fees:'Development Fee Reduction'
};
export const metrics = {change:'Added units', rate:'% change', total:'Total units'};
export const keys = Object.keys(names);
export const fmt = integer;
const signed = (n,s) => s==='0' ? s : (n<0?'−':'+')+s;
export const delta = n=>signed(n,fmt(Math.abs(n)));
export const pct = fraction=>signed(fraction,plain(100*Math.abs(fraction)))+'%';
export const value = (r,metric)=>metric==='total'?r.reform:metric==='rate'?r.difference/r.baseline:r.difference;
export const format = (v,metric)=>metric==='total'?fmt(v):metric==='rate'?pct(v):delta(v);

export function initial() {
  return {id:'MN', flags:{...PRESETS.package.policies}, metric:'total', shared:{}, costs:{}};
}

// Apply a single policy mix nationally. A local cost edit belongs to one state.
function inputsFor(state,s) {
  const base=stateDefaults(state);
  return {...base,...s.shared,...s.flags,preset:'custom',costPinned:Object.hasOwn(s.costs,state.id),
    constructionCost:s.costs[state.id]??base.constructionCost};
}
export function invalid(s) {
  for (const state of states) {
    const problem=validateScenario(inputsFor(state,s))[0];
    if (problem) return state.name+' — '+problem;
  }
  return '';
}

export function calculate(s) {
  const rows = new Map(states.map(state=>[state.id,runScenario(state,inputsFor(state,s))]));
  const state = states.find(st=>st.id===s.id);
  const result = rows.get(s.id);
  const inputs = result.inputs;
  // Hold timing, market level and all other assumptions fixed for the sensitivity brackets.
  // The engine's bundled sensitivity presets change multiple inputs at once.
  const comparisons = {};
  for (const key of keys) {
    const current=key==='package'?result:runScenario(state,{...inputs,...PRESETS[key].policies,preset:key});
    const at=responseScale=>runScenario(state,{...current.inputs,responseScale});
    comparisons[key]={current,slow:key==='baseline'?current:at(0.5),fast:key==='baseline'?current:at(1.5)};
  }
  const stress=runScenario(state,{...inputs,displacement:1.25});
  const {slow,fast}=comparisons.package;
  return {state,inputs,rows,comparisons,result,slow,fast,stress,metric:s.metric,fmt,delta,pct,
    count:POLICY_KEYS.filter(k=>inputs[k]).length};
}

// Match the 2025 → 2027 gap. Test the unedited carry-forward methods only.
export function historyMiss(state,method) {
  const p = state.permits.toSorted((a,b)=>a.year-b.year);
  const misses=[];
  for(let i=2;i+6<p.length;i++) {
    const average=method==='mean-last-three'?(p[i-2].total+p[i-1].total+p[i].total)/3:p[i].total;
    const actual=p.slice(i+2,i+7).reduce((sum,row)=>sum+row.total,0);
    const error=Math.abs(average*5-actual);
    misses.push({error,relative:error/actual});
  }
  const mean=key=>misses.reduce((sum,m)=>sum+m[key],0)/misses.length;
  return {count:misses.length,units:mean('error'),relative:mean('relative')};
}
