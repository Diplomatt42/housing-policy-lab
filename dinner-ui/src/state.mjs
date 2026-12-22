import states from '../../data/states.json' with {type:'json'};
import anchors from '../../data/empirical_anchors.json' with {type:'json'};
import tiers from '../../data/state_tier_evidence.json' with {type:'json'};
import coverage from '../../maps-v3/src/beyond-reported.json' with {type:'json'};
import {historyMiss} from '../../maps-v3/src/cases.mjs';
import {runScenario, stateDefaults, validateScenario, POLICY_KEYS, PRESETS} from '../../model/engine.mjs';
import {POLICY_META as meta,lawNotes} from './tooltips.mjs';

export const POLICY_ORDER = POLICY_KEYS;
export const POLICY_META = meta;
// These six guardrails screen local replacement observations in the UI.
// Model parameters below use the unchanged engine bounds and cross-input checks.
export const observationLimits = {
  annualPermits:{min:1,max:1000000,whole:true}, singleFamilyStock:{min:1,max:20000000,whole:true},
  majorTransitStops:{min:0,max:20000,whole:true}, medianHomeValue:{min:10000,max:5000000},
  medianRent:{min:100,max:20000}, vacancyRate:{min:0,max:.9}
};
const local = ['constructionCost','baselineFee','aduEligibleShare','middleEligibleShare','parkingAffectedShare','todUnitsPerStop','requiredParking','parkingCost'];
const latest = st => st.permits.reduce((a,b)=>a.year>b.year?a:b);

export function createAppStore({statesData=states, anchorsData=anchors, tierEvidence=tiers, beyondReported=coverage}={}) {
  const records = new Map((statesData.states??statesData).map(row=>[row.id,row]));
  const listeners = new Set();
  const issued=new WeakMap();
  const results=new Map();
  let atlas;
  const initial = () => ({stateId:'MN', resetVersion:0, policies:{...PRESETS.package.policies}, params:{}, costPinned:false,
    baselineMethod:'latest-year', metric:'total', mapMode:'columns', view:'national', activeDrawer:null, stateOverrides:{}, stateExamples:{}});
  let s = initial();
  function raw(id=s.stateId) {
    if (!records.has(id)) throw Error('Unknown state '+id);
    return records.get(id);
  }
  function effective(id=s.stateId) {
    const st=structuredClone(raw(id)), o=s.stateOverrides[id]??{};
    if ('annualPermits' in o) latest(st).total=o.annualPermits;
    if ('singleFamilyStock' in o) st.singleFamilyStock.value=o.singleFamilyStock;
    if ('majorTransitStops' in o) st.transit.majorTransitStops=o.majorTransitStops;
    if ('medianHomeValue' in o) st.market.medianHomeValue=o.medianHomeValue;
    if ('medianRent' in o) st.market.medianGrossRent=o.medianRent;
    if ('vacancyRate' in o) st.market.vacancyRate=o.vacancyRate;
    return st;
  }
  function inputs(id=s.stateId, snap=s) {
    const o=snap.stateOverrides[id]??{};
    const p={...stateDefaults(raw(id)), ...snap.params, ...snap.policies, preset:'custom',
      baselineMethod:snap.baselineMethod, costPinned:'constructionCost' in o};
    for(const key of local) if(key in o) p[key]=o[key];
    p.aduScopeDiagnostic=p.aduNonBpsShare>0;
    return p;
  }
  // Keep state-specific cost pins out of the shared national parameter object.
  function snapshot() {
    const copy=structuredClone(s);
    if(s.costPinned) copy.params.constructionCost=inputs().constructionCost;
    issued.set(copy,s);
    return copy;
  }
  function change(patch,validate=false) {
    const next={...s,...patch};
    if(validate) for(const id of records.keys()) {
      const problem=validateScenario(inputs(id,next))[0];
      if(problem) throw RangeError(raw(id).name+' — '+problem);
    }
    next.costPinned=inputs(next.stateId,next).costPinned;
    if(['policies','params','baselineMethod','stateOverrides'].some(key=>s[key]!==next[key])) {
      results.clear();
      atlas=undefined;
    }
    s=next;
    for(const fn of listeners) fn(snapshot());
  }
  function override(id,patch,exampleValues={}) {
    raw(id);
    const stateOverrides={...s.stateOverrides}, values={...stateOverrides[id]};
    const stateExamples={...s.stateExamples}, marked=new Set(stateExamples[id]);
    if(!patch||typeof patch!=='object'||Array.isArray(patch)) throw Error('Expected a set of local numbers.');
    for(const [key,value] of Object.entries(patch)) {
      const observed=Object.hasOwn(observationLimits,key);
      if(!observed&&!local.includes(key)) throw Error('Unknown local input '+key);
      if(value==null||value==='') {delete values[key];marked.delete(key);continue;}
      if(!Number.isFinite(value)) throw RangeError('Check '+key+' and enter a number.');
      if(observed){
        const {min,max,whole}=observationLimits[key];
        if(value<min||value>max||(whole&&!Number.isSafeInteger(value)))
          throw RangeError('Check '+key+' ('+min+' to '+max+(whole?', whole numbers':'')+').');
      }
      // A changed field loses its example tag, even if another field from
      // the same example survives. Undo restores both values and provenance.
      if(exampleValues[key]===value) marked.add(key);
      else if(values[key]!==value) marked.delete(key);
      values[key]=value;
    }
    if(Object.keys(values).length) stateOverrides[id]=values;
    else delete stateOverrides[id];
    if(marked.size) stateExamples[id]=[...marked];
    else delete stateExamples[id];
    change({stateOverrides,stateExamples},true);
  }
  const keys=(id=s.stateId)=>new Set(Object.keys(s.stateOverrides[id]??{}));
  function setParam(key,value) {
    if(!Object.hasOwn(anchorsData.parameters,key)) throw Error('Unknown setting '+key);
    if(key==='constructionCost'||keys().has(key)) return override(s.stateId,{[key]:value});
    change({params:{...s.params,[key]:value}},true);
  }
  function evaluate(id=s.stateId) {
    if(results.has(id)) return results.get(id);
    const state=effective(id), original=raw(id), p=inputs(id);
    const pkg=runScenario(state,p);
    const singles=Object.fromEntries(POLICY_ORDER.map(k=>[k,runScenario(state,{...p,...PRESETS[k].policies})]));
    // As in the national comparison, move only the response input at each endpoint.
    const singleRanges=Object.fromEntries(POLICY_ORDER.map(k=>{
      const at=responseScale=>runScenario(state,{...singles[k].inputs,responseScale});
      return [k,{slower:at(.5),faster:at(1.5)}];
    }));
    const pace=responseScale=>runScenario(state,{...p,responseScale});
    const slower=pace(.5), baselinePace=pace(1), faster=pace(1.5);
    const allFiveSum=POLICY_ORDER.reduce((n,k)=>n+(p[k]?singles[k].difference:0),0);
    const capActive=pkg.accounting.capForegone>0;
    const count=beyondReported[id], share=count/latest(original).total;
    const evaluation={state,rawState:original,inputs:p,pkg,singles,singleRanges,slower,baselinePace,faster,allFiveSum,
      gapVsSum:allFiveSum-pkg.difference,capActive,fasterPinnedByCap:faster.accounting.capForegone>0&&baselinePace.accounting.capForegone>0&&Math.round(faster.difference)===Math.round(baselinePace.difference),
      tierInfo:{...tierEvidence.states[id],lawNote:lawNotes[id]??'',tier:original.dataTier},
      beyondReported:{count,share},historyMiss:historyMiss(original,p.baselineMethod).relative,
      threeYrBaseline:state.permits.toSorted((a,b)=>b.year-a.year).slice(0,3).reduce((n,r)=>n+r.total,0)*5/3,
      recentPeakAnnual:Math.max(...original.permits.map(r=>r.total)),userSuppliedKeys:keys(id),exampleKeys:new Set(s.stateExamples[id])};
    results.set(id,evaluation);
    return evaluation;
  }
  function evaluateAllStates() {
    if(atlas) return atlas;
    atlas=new Map([...records.keys()].map(id=>{
      const r=runScenario(s.stateOverrides[id]?effective(id):raw(id),inputs(id));
      return [id,{id,baseline:r.baseline,difference:r.difference,total:r.reform,pct:r.baseline?r.difference/r.baseline:0,
        capActive:r.accounting.capForegone>0,hasOverrides:keys(id).size>0}];
    }));
    return atlas;
  }
  const choice=(key,allowed)=>value=>{
    if(!allowed.includes(value)) throw Error('Invalid '+key);
    change({[key]:value});
  };
  return {
    getState:snapshot, subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);},
    setStateId:choice('stateId',[...records.keys()]),
    togglePolicy(k,v=!s.policies[k]){
      if(!POLICY_ORDER.includes(k)||typeof v!=='boolean') throw Error('Invalid reform');
      change({policies:{...s.policies,[k]:v}});
    },
    setParam, restoreBorrowedCost:()=>override(s.stateId,{constructionCost:null}),
    setResponsePreset:key=>setParam('responseScale',{slower:.5,baseline:1,faster:1.5}[key]),
    setBaselineMethod:choice('baselineMethod',['latest-year','mean-last-three']),
    setMetric:choice('metric',['total','added','pct']),setMapMode:choice('mapMode',['columns','shaded']),
    setView:choice('view',['national','state']),openDrawer:choice('activeDrawer',[null,'uncertainty','assumptions']),
    setStateOverrides:override,clearStateOverrideKey:(id,key)=>override(id,{[key]:null}),
    clearAllStateOverrides:id=>override(id,Object.fromEntries([...keys(id)].map(k=>[k,null]))),
    resetAll(){
      const stateOverrides={...s.stateOverrides};
      const stateExamples={...s.stateExamples};
      delete stateOverrides[s.stateId];
      delete stateExamples[s.stateId];
      change({...initial(),resetVersion:s.resetVersion+1,stateId:s.stateId,view:s.view,stateOverrides,stateExamples},true);
    },
    restoreSnapshot(before){
      // Restore the internally issued version in one transaction. A costly local
      // override must never leak into the shared parameter object during undo.
      const saved=issued.get(before);
      if(!saved||saved.stateId!==s.stateId) throw Error('This undo belongs to a different scenario.');
      change({...saved,view:s.view,activeDrawer:null,resetVersion:s.resetVersion+1},true);
    },
    getRawState:raw,getEffectiveState:effective,getEffectiveInputs:inputs,getUserSuppliedKeys:keys,evaluate,evaluateAllStates
  };
}
