import anchors from '../data/empirical_anchors.json' with {type:'json'};
import {analyzeAssumptions} from './assumption-sensitivity.mjs';
import {DEFAULTS,stateDefaults,POLICY_KEYS,MODEL_VERSION,PRESETS,PARAMETERS,runScenario,compareBaselineReferences,traceScenario} from './engine.mjs';

export function normalizeScenario(input,state){
  const defaults = stateDefaults(state);
  if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('Scenario inputs must be an object.');
  const allowed=new Set(Object.keys(DEFAULTS));
  if(Object.keys(input).some(k=>!allowed.has(k)))throw new Error('Scenario contains unsupported input fields.');
  const s={...defaults,...input};
  const preset=Object.hasOwn(PRESETS,s.preset)?PRESETS[s.preset]:null;
  if(preset && POLICY_KEYS.some(k=>s[k]!==preset.policies[k]))s.preset='custom';
  if(PARAMETERS.some(p=>s[p.key]!==defaults[p.key])||s.startYear!==DEFAULTS.startYear||s.marketMode!==DEFAULTS.marketMode||s.baselineMethod!==DEFAULTS.baselineMethod)s.preset='custom';
  return s;
}
export function fingerprint(dataset){
  return dataset.sources.map(s=>({id:s.id,sha256:s.sha256})).sort((a,b)=>a.id.localeCompare(b.id));
}
export function createScenarioFile(dataset,state,inputs){
  const scenario=normalizeScenario(inputs,state),result=runScenario({...state,dataVersion:dataset.version},scenario);
  return {format:'housing-policy-lab-scenario',formatVersion:1,exportedAt:new Date().toISOString(),stateId:state.id,dataVersion:dataset.version,modelVersion:MODEL_VERSION,sourceFingerprint:fingerprint(dataset),scenario,result,assumptionSensitivity:analyzeAssumptions({...state,dataVersion:dataset.version},scenario),calculationTrace:traceScenario({...state,dataVersion:dataset.version},scenario),baselineReferences:compareBaselineReferences({...state,dataVersion:dataset.version},scenario),sources:dataset.sources,parameterAnchors:anchors,observedInputs:state,disclosure:'Conditional calculations, not causal estimates. Gross permit units are not completions or net stock. Sensitivity ranges have no probability meaning.'};
}
export function restoreScenarioFile(file,dataset,state){
  if(file?.format!=='housing-policy-lab-scenario'||file.formatVersion!==1)throw new Error('This is not a supported Housing Policy Lab scenario.');
  if(file.stateId!==state?.id)throw new Error(`The saved jurisdiction differs from the selected state dataset. Select ${file.stateId} to restore it.`);
  if(file.modelVersion!==MODEL_VERSION)throw new Error(`The model version differs (${file.modelVersion}). Restore with the original model to reproduce this file.${file.modelVersion==='1.1.0'?' The local model 1.1.0 release is Git revision 5e3a514.':file.modelVersion==='1.2.0'?' The local model 1.2.0 release is Git revision 19336e9.':''}`);
  if(file.dataVersion!==dataset.version||JSON.stringify(file.sourceFingerprint)!==JSON.stringify(fingerprint(dataset)))throw new Error('The data version or source fingerprints differ; use the original data to reproduce this file.');
  if(JSON.stringify(file.observedInputs)!==JSON.stringify(state))throw new Error('The observed inputs differ from the current data.');
  if (!file.scenario || Object.keys(DEFAULTS).some(key=>!Object.hasOwn(file.scenario,key))) throw new Error('The saved file is missing scenario inputs.');
  // Check the supplied label before the normalizer relabels edited values as custom.
  const preset=file.scenario.preset;
  if(typeof preset!=='string'||(preset!=='custom'&&!Object.hasOwn(PRESETS,preset)))throw new Error('Unknown preset.');
  const scenario=normalizeScenario(file.scenario,state);
  runScenario(state,scenario);
  return scenario;
}
