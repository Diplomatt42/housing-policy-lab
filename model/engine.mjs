/** Housing Policy Lab: deterministic, auditable scenario accounting.
 * No policy coefficient in this file is an empirically fitted causal estimate.
 * Gross permit units are not completions or net housing-stock additions.
 */
import { formatCalculationTrace } from './calculation-trace.mjs';

import anchors from '../data/empirical_anchors.json' with { type: 'json' };
import { constructionContext, stateMarketFeasibility, aduScope } from './market-feasibility.mjs';

export const MODEL_VERSION = '1.3.0';
export const POLICY_KEYS = Object.freeze(['adu','middle','tod','parking','fees']);

export const DEFAULTS = Object.freeze({
  preset: 'adu', horizon: 5, startYear: 2027,
  adu: true, middle: false, tod: false, parking: false, fees: false,
  baselineMethod: 'latest-year', marketMode: 'state', aduScopeDiagnostic: false, costPinned: false,
  ...Object.fromEntries(Object.entries(anchors.parameters).map(([key,p]) => [key,p.defaultValue])),
});

export function stateDefaults(state) {
  return {...DEFAULTS, constructionCost: constructionContext(state).costAnchor};
}

const policy = (...enabled) => Object.freeze(Object.fromEntries(POLICY_KEYS.map(key => [key, enabled.includes(key)])));
export const PRESETS = Object.freeze({
  baseline: {label: 'Current-policy baseline', description: 'Recent observed statewide permit production projected under unchanged rules and shared economic assumptions. This is a trend reference, not a fully estimated current-law forecast.', policies: policy()},
  adu: {label: 'ADU benchmark', description: 'Allow one ADU on parcels with existing single-family buildings; detached and semi-detached units of at least 600 sq ft; no additional parking. Only the assumed residual newly eligible share contributes an effect.', policies: policy('adu')},
  middle: {label: 'Missing-middle benchmark', description: 'Allow 2–6 dwellings on parcels restricted to single-family use, up to 3 stories; setbacks and lot coverage assumed nonbinding. Representative projects use the selected unit count, within the full legal 2–6 range.', policies: policy('middle')},
  tod: {label: 'Transit-oriented density (#3)', description: 'Allow greater height or floor area within a half mile of a qualifying rail or bus rapid transit station site reported to NTD. Service frequency and unreported boarding locations fall outside this count. Units per stop represent newly developable units above current law, with shared station areas assigned once.', policies: policy('tod')},
  parking: {label: 'Parking benchmark', description: 'Eliminate parking minimums for new residential development. Developers still provide voluntary parking, controlled separately; only the assumed share with binding current mandates is affected.', policies: policy('parking')},
  fees: {label: 'Development fee reduction (#5)', description: 'Reduce planning, environmental review, building and impact fees across all major categories. The Handbook benchmark cuts $50,000 per unit by 50%.', policies: policy('fees')},
  package: {label: 'Combined package', description: 'Joint ADU, missing-middle, transit-oriented density, parking and development fee analysis. A custom package, not a separate official benchmark. Shared sites and production capacity prevent simple addition of stand-alone effects.', policies: policy(...POLICY_KEYS)},
});

function parameter(key,label,unit,min,max,step,description) {
  return Object.freeze({key,label,unit,min,max,step,description,...anchors.parameters[key]});
}
export const PARAMETERS = Object.freeze([
  parameter('baselineFee','Development fees before reform','USD/unit',0,100000,1000,'All major fee categories per unit, treated as part of the all-in development cost.'),
  parameter('feeReductionShare','Development fee cut','percent',0,1,0.01,'Fraction of the baseline fee eliminated.'),
  parameter('rentHurdle','Required gross rental yield on cost','percent',0.01,0.20,0.005,'Annual gross rent after assumed vacancy divided by project cost, before operating expenses and debt.'),
  parameter('valueWeight','Ownership weight in market adjustment','percent',0,1,0.05,'Weight on value divided by cost. The remaining weight goes to the rental yield test.'),
  parameter('trendWeight','Weight on historical annual price growth','percent',0,1,0.05,'Zero ignores momentum. One applies one year of the annualized trailing five-year HPI change to the feasibility score.'),
  parameter('aduNonBpsShare','Assumed ADUs omitted from BPS','percent',0,0.99,0.01,'Assumed share of all-form ADUs built as additions or conversions. Used only in the optional scope diagnostic.'),
  parameter('annualGrowth','Annual baseline growth','percent',-0.15,0.15,0.005,'Annual permit-flow growth applied to both baseline and reform. Zero carries forward the selected permit anchor.'),
  parameter('marketFactor','Shared market level','multiplier',0.25,2,0.05,'Scales baseline production and policy realization together. Not a calibrated economic forecast.'),
  parameter('aduEligibleShare','Residual ADU opportunity','percent',0,1,0.01,'Share of single-family housing-unit stock newly eligible under the benchmark, after existing laws. This is an unmeasured proxy, not a parcel/zoning inventory.'),
  parameter('middleEligibleShare','Residual middle-housing opportunity','percent',0,1,0.01,'Share of single-family stock on parcels still legally restricted to single-family use. Parcels already permitting duplexes or triplexes are outside this benchmark target, even if they permit fewer than six homes. This parcel share is unmeasured.'),
  parameter('aduUptake','ADU realization over five years','percent',0,0.05,0.0005,'Assumed fraction of newly eligible opportunities receiving a new-construction ADU permit over five fully active years, before market, response and delay adjustments. Not an estimated adoption rate.'),
  parameter('middleUptake','Middle-housing realization over five years','percent',0,0.05,0.0005,'Assumed fraction of newly eligible opportunities redeveloped over five fully active years. Not an estimated response to zoning.'),
  parameter('todUnitsPerStop','Newly developable station-area units','units/stop',0,2000,1,'Average additional capacity per major station from higher height or floor area ratio within a half mile. Assign overlapping station areas once.'),
  parameter('todUptake','TOD realization over five years','percent',0,1,0.01,'Share of additional developable units receiving permits over five fully active years before feasibility and delay.'),
  parameter('todOverlapShare','TOD requests shared with ADUs or missing middle','percent',0,1,0.05,'Remove this share of TOD requests in a joint package, up to the number already requested by the other two zoning channels.'),
  parameter('middleUnits','Mean units per middle-housing project','units/project',2,6,0.01,'Mean realized project size; fractional values describe a mix of whole-unit projects. Legal benchmark still allows the full 2–6 units and up to three stories. One existing unit per redevelopment site is counted separately as a demolition proxy.'),
  parameter('parkingAffectedShare','Baseline production with binding parking mandates','percent',0,1,0.01,'Assumed share of baseline permit production subject to a binding parking minimum, excluding jurisdictions that have already removed it.'),
  parameter('requiredParking','Current required parking','spaces/unit',0,3,0.1,'Representative current minimum for the affected share. Baseline cost includes this parking assumption.'),
  parameter('voluntaryParking','Parking developers still provide','spaces/unit',0,3,0.1,'Voluntary provision after eliminating mandates. Savings are zero when voluntary parking meets or exceeds the current mandate.'),
  parameter('parkingCost','Marginal cost per parking space','USD/space',0,100000,1000,'Assumed avoided development cost per unbuilt parking space. Not a measured statewide average.'),
  parameter('constructionCost','Total baseline development cost','USD/unit',100000,1000000,10000,'Assumed all-in baseline development cost per unit, including baseline fees and mandated parking. Denominator for proportional cost savings.'),
  parameter('costElasticity','Permit response to proportional cost savings','elasticity',0,3,0.1,'Assumed proportional response: affected permits × cost saving fraction × elasticity. This simplified local response is not calibrated or a general-equilibrium estimate.'),
  parameter('displacement','Displacement of other permit production','percent',0,1.5,0.05,'Baseline permits foregone per gross policy-induced permit. 20% means one in five offsets another project; over 100% allows a negative stress case. This is not demolition.'),
  parameter('lagYears','Implementation delay','years',0,5,0.5,'Years after scenario start before incremental production begins; fractional years are supported. Baseline continues throughout.'),
  parameter('capacityCap','Annual additional-production ceiling','percent',0,1,0.05,'Gross policy-induced permits are capped as a share of each annual baseline flow. Opportunities above the cap are foregone in this scenario, not automatically deferred.'),
  parameter('responseScale','Policy realization multiplier','multiplier',0,3,0.1,'Scales ADU/middle/TOD uptake and cost-channel responses together. Zero provides a no-realization case. This assumption is not a probability.'),
]);

const parameterMap = new Map(PARAMETERS.map(p=>[p.key,p]));

export function validateScenario(scenario = {}) {
  const s={...DEFAULTS,...scenario};
  const errors=[];
  if (!Object.hasOwn(PRESETS,s.preset) && s.preset !== 'custom') errors.push('Unknown preset.');
  if (!['latest-year','mean-last-three'].includes(s.baselineMethod)) errors.push('Unknown baseline method.');
  if (!['state','neutral'].includes(s.marketMode)) errors.push('Unknown market economics mode.');
  for (const key of [...POLICY_KEYS,'aduScopeDiagnostic','costPinned']) if (typeof s[key] !== 'boolean') errors.push(`${key} must be true or false.`);
  if (s.horizon !== 5) errors.push('The benchmark horizon must be five years.');
  if (!Number.isInteger(s.startYear) || s.startYear<2020 || s.startYear>2100) errors.push('startYear must be an integer from 2020 to 2100.');
  for (const [key,p] of parameterMap) {
    if (typeof s[key] !== 'number' || !Number.isFinite(s[key]) || s[key]<p.min || s[key]>p.max) errors.push(`${p.label} must be between ${p.min} and ${p.max}.`);
  }
  if (Math.max(0,s.requiredParking-s.voluntaryParking)*s.parkingCost>s.constructionCost) errors.push('Avoided parking costs cannot exceed total baseline development cost.');
  return errors;
}

function validateState(state, needsStock) {
  if (!state || typeof state !== 'object') throw new Error('A state dataset is required.');
  if (!Array.isArray(state.permits) || state.permits.length<3) throw new Error('At least three complete annual permit observations are required.');
  const rows=state.permits.map(r=>({...r})).sort((a,b)=>a.year-b.year);
  const years=new Set();
  for (const row of rows) {
    if (!Number.isInteger(row.year) || years.has(row.year)) throw new Error('Permit data contain an invalid or duplicate year.');
    years.add(row.year);
    if (typeof row.total!=='number' || !Number.isFinite(row.total) || row.total<0) throw new Error(`Missing or invalid permit total in ${row.year}; missing values are not zero.`);
  }
  const recent=rows.slice(-3);
  if (recent[2].year-recent[0].year!==2) throw new Error('The latest three permit years must be consecutive.');
  if (needsStock && (typeof state.singleFamilyStock?.value!=='number' || !Number.isFinite(state.singleFamilyStock.value) || state.singleFamilyStock.value<0)) throw new Error('ADU and missing-middle analysis requires an observed single-family housing-stock input; it is missing. Parking and baseline remain available.');
  return {rows,recent};
}

function evaluate(state, inputs, annualAnchor, includeTrace = false) {
  // 1. Baseline. Carry the same observed production path into both scenarios.
  const annualBaseline = Array.from({length: inputs.horizon}, (_, yearIndex) =>
    annualAnchor * inputs.marketFactor * (1 + inputs.annualGrowth) ** (yearIndex + 1)); // housing units/year
  const activeFractions = annualBaseline.map((_, index) => Math.max(0, Math.min(1, index + 1 - inputs.lagYears)));
  const activeYears = activeFractions.reduce((total, years) => total + years, 0); // years

  // 2. Legal opportunity. Stock and stations are observed. Added permissions are assumed.
  const stock = inputs.adu || inputs.middle ? state.singleFamilyStock.value : 0; // one-unit homes
  const aduPool = inputs.adu ? stock * inputs.aduEligibleShare : 0; // modeled sites
  const middlePool = inputs.middle ? stock * inputs.middleEligibleShare : 0; // modeled sites
  const todCapacity = inputs.tod ? state.transit.majorTransitStops * inputs.todUnitsPerStop : 0; // additional legal units

  // 3. Economic feasibility and timing. A site or legal unit can realize at most once.
  const market = stateMarketFeasibility(state.market, inputs);
  const realization = inputs.responseScale * market.multiplier; // dimensionless
  const activeUptakeFactor = realization * inputs.marketFactor * activeYears / inputs.horizon;
  const middleUncappedRate = inputs.middleUptake * activeUptakeFactor;
  const middleRate = Math.min(1, middleUncappedRate);
  const middleSites = middlePool * middleRate; // redevelopment sites
  const aduUncappedRate = inputs.aduUptake * activeUptakeFactor;
  const aduRate = Math.min(1, aduUncappedRate);
  const todRate = Math.min(1, inputs.todUptake * activeUptakeFactor);
  const todBeforeOverlap = todCapacity * todRate; // housing units over the horizon
  const parkingSpacesSaved = Math.max(0, inputs.requiredParking - inputs.voluntaryParking); // spaces/unit
  const parkingSaving = parkingSpacesSaved * inputs.parkingCost; // USD/unit
  const feeSaving = inputs.baselineFee * inputs.feeReductionShare; // USD/unit
  const feeSavingFraction = feeSaving / inputs.constructionCost;
  const parkingSavingFraction = parkingSaving / inputs.constructionCost;
  const effectiveParkingSaving = Math.min(parkingSaving, inputs.constructionCost - (inputs.fees ? feeSaving : 0)); // USD/unit
  const effectiveParkingSavingFraction = effectiveParkingSaving / inputs.constructionCost;

  // 4. Overlap and shared capacity. Assign middle sites first, then ADUs, then distinct TOD units.
  const sharedEligible = Math.min(aduPool, middlePool); // sites in assumed nested pools
  const overlapSites = middlePool > 0 ? middleSites * (sharedEligible / middlePool) : 0; // sites
  const remainingAduPool = Math.max(0, aduPool - overlapSites);
  const aduSites = remainingAduPool * aduRate; // one new housing unit/site
  const middleUnitsRequested = middleSites * inputs.middleUnits; // housing units
  const todOverlapUnits = Math.min(todBeforeOverlap * inputs.todOverlapShare, aduSites + middleUnitsRequested);
  const distinctTodUnits = todBeforeOverlap - todOverlapUnits; // housing units
  const annual = [];
  const annualTrace = includeTrace ? [] : undefined;
  let deliveredAdu = 0, deliveredMiddle = 0, deliveredTod = 0, deliveredParking = 0, deliveredFees = 0;
  let foregone = 0, capForegone = 0, demolitions = 0;

  for (const [index, baseline] of annualBaseline.entries()) {
    const activeFraction = activeFractions[index];
    const shareOfActiveYears = activeYears > 0 ? activeFraction / activeYears : 0;
    const requestedAdu = aduSites * shareOfActiveYears; // housing units/year
    const requestedMiddle = middleUnitsRequested * shareOfActiveYears;
    const requestedTod = distinctTodUnits * shareOfActiveYears;
    const costResponse = baseline * inputs.costElasticity * realization * activeFraction;
    const requestedParking = inputs.parking ? costResponse * inputs.parkingAffectedShare * effectiveParkingSavingFraction : 0;
    const requestedFees = inputs.fees ? costResponse * feeSavingFraction : 0;
    const requestedGross = requestedAdu + requestedMiddle + requestedTod + requestedParking + requestedFees;
    const capacityCeiling = baseline * inputs.capacityCap; // housing units/year
    const deliveredGross = Math.min(requestedGross, capacityCeiling);
    const capacityScale = requestedGross > 0 ? deliveredGross / requestedGross : 0;
    const adu = requestedAdu * capacityScale, middle = requestedMiddle * capacityScale;
    const tod = requestedTod * capacityScale, parking = requestedParking * capacityScale, fees = requestedFees * capacityScale;

    // 5. Displacement. Deduct other permits once. Keep physical stock losses separate.
    const displaced = Math.min(baseline, deliveredGross * inputs.displacement); // baseline housing units/year
    const difference = deliveredGross - displaced; // additional authorizations/year
    const demolitionProxy = middleSites * shareOfActiveYears * capacityScale; // existing units assumed removed
    const row = {year: inputs.startYear + index, baseline, reform: baseline + difference, difference,
      grossInduced: deliveredGross, displaced, capForegone: requestedGross - deliveredGross, activeFraction};
    annual.push(row);
    if (includeTrace) annualTrace.push({year: row.year, activeFraction, baseline, requestedAdu, requestedMiddle,
      requestedTod, requestedParking, requestedFees, requestedGross, capacityCeiling, capacityScale,
      deliveredAdu: adu, deliveredMiddle: middle, deliveredTod: tod, deliveredParking: parking, deliveredFees: fees,
      deliveredGross, capForegone: row.capForegone, displaced, demolitionProxy, difference, reform: row.reform});
    deliveredAdu += adu;
    deliveredMiddle += middle;
    deliveredTod += tod;
    deliveredParking += parking;
    deliveredFees += fees;
    demolitions += demolitionProxy;
    foregone += displaced;
    capForegone += row.capForegone;
  }
  const baseline = annual.reduce((total, year) => total + year.baseline, 0);
  const difference = annual.reduce((total, year) => total + year.difference, 0);
  return {
    baseline, reform: baseline + difference, difference, annual, annualTrace,
    marketFeasibility: market, aduScopeDiagnostic: aduScope(deliveredAdu, inputs),
    mechanics: {
      mean: annualAnchor, stock, aduPool, middlePool, sharedEligible, overlapSites, remainingAduPool,
      aduUncappedRate, aduRate, aduSites, middleUncappedRate, middleRate, middleSites, activeYears,
      todCapacity, todRate, todBeforeOverlap, todOverlapUnits, deliveredTod,
      parkingSpacesSaved, parkingSaving, parkingSavingFraction, effectiveParkingSaving, effectiveParkingSavingFraction,
      feeSaving, feeSavingFraction, deliveredAdu, deliveredMiddle, deliveredParking, deliveredFees,
      foregone, capForegone, demolitions,
    },
  };
}

function sensitivity(state,s,mean) {
  // Deliberate diagnostic cases, not probability distributions or guaranteed bounds.
  const configs=[
    {label:'No policy realization',overrides:{responseScale:0}},
    {label:'Slower / lower response',overrides:{responseScale:s.responseScale*0.5,lagYears:Math.min(5,s.lagYears+1),marketFactor:Math.max(0.25,s.marketFactor*0.8)}},
    {label:'Selected assumptions',overrides:{}},
    {label:'Faster / higher response',overrides:{responseScale:Math.min(3,s.responseScale*1.5),lagYears:Math.max(0,s.lagYears-1),marketFactor:Math.min(2,s.marketFactor*1.2)}},
    {label:'Crowd-out stress',overrides:{displacement:Math.max(s.displacement,1.25)}},
  ];
  const cases=configs.map(c=>{
    const inputs={...s,...c.overrides};
    const r=evaluate(state,inputs,mean);
    return {label:c.label,baseline:r.baseline,reform:r.reform,difference:r.difference,overrides:c.overrides,inputs};
  });
  return {low:Math.min(...cases.map(c=>c.difference)),high:Math.max(...cases.map(c=>c.difference)),type:'Explicit sensitivity cases; not a confidence or prediction interval',cases,exclusions:['No probability weights or empirical coverage claim','Not exhaustive bounds on future outcomes','Measurement error, local law coverage, financing and equilibrium responses not statistically propagated']};
}

function prepareScenario(state, scenario) {
  const s={...stateDefaults(state),...scenario};
  const errors=validateScenario(s);
  if (errors.length) throw new Error(errors.join(' '));
  if (s.tod && (!Number.isSafeInteger(state?.transit?.majorTransitStops) || state.transit.majorTransitStops < 0))
    throw new Error('TOD requires a reported nonnegative integer station count. Missing station data cannot establish zero opportunity.');
  const {recent}=validateState(state,s.adu||s.middle);
  if (s.startYear<=recent.at(-1).year) throw new Error('Scenario start must be later than the latest observed permit year.');
  const observations=s.baselineMethod==='latest-year'?recent.slice(-1):recent;
  const mean=observations.reduce((sum,r)=>sum+r.total,0)/observations.length;
  return {s,recent:observations,mean};
}

export function runScenario(state, scenario = {}) {
  const {s,recent,mean}=prepareScenario(state,scenario);
  const result=evaluate(state,s,mean);
  const m=result.mechanics;
  const presetDefinition=PRESETS[s.preset];
  const defaults = stateDefaults(state);
  const isCustomScenario=s.preset==='custom'||s.preset==='package'||
    POLICY_KEYS.some(key=>presetDefinition?.policies[key]!==s[key])||
    PARAMETERS.some(p=>s[p.key]!==defaults[p.key]) || s.baselineMethod!==DEFAULTS.baselineMethod || s.marketMode!==DEFAULTS.marketMode || s.startYear!==DEFAULTS.startYear;
  // Scope is documented once in the explorer. Flag conditions specific to this run.
  const warnings=[];
  if (!constructionContext(state).indexed) warnings.push('The BLS state wage index is unavailable. Minnesota supplies the default cost reference. The selected all-in cost remains editable.');
  if (s.marketMode==='state'&&!result.marketFeasibility.available) warnings.push('State market inputs are incomplete. A neutral feasibility multiplier of one was used.');
  if (s.tod && state.transit.majorTransitStops === 0) warnings.push('The NTD inventory has zero qualifying rail or BRT stations in this state. The scenario therefore assigns zero TOD authorizations. Regular bus routes and unreported stops fall outside this inventory.');
  if (m.capForegone>0) warnings.push('The shared production ceiling binds. Excess opportunities are foregone in this five-year scenario rather than automatically deferred.');
  if (s.displacement>1) warnings.push('Displacement exceeds 100% in this stress case; the permit effect can be negative. This is a structural assumption, not an estimated effect.');
  return {
    baseline:result.baseline,reform:result.reform,difference:result.difference,annual:result.annual,
    marketFeasibility:result.marketFeasibility, aduScopeDiagnostic:result.aduScopeDiagnostic,
    sensitivity:sensitivity(state,s,mean),
    drivers:[
      {label:'New ADU permits',value:m.deliveredAdu,description:'Residual SF stock × assumed uptake × active-time and market adjustments, after shared-site and production constraints.'},
      {label:'New middle-housing permits',value:m.deliveredMiddle,description:'Realized redevelopment sites × representative units per project, after the shared production constraint. Gross permits, before stock losses.'},
      {label:'Transit-oriented permits',value:m.deliveredTod,description:'New station-area capacity × adjusted uptake, after deducting duplicate units and sharing annual production capacity.'},
      {label:'Parking-induced permits',value:m.deliveredParking,description:'Affected baseline permit flow × proportional parking cost saving × assumed response, after the shared production constraint.'},
      {label:'Fee-induced permits',value:m.deliveredFees,description:'Baseline production × fee cut / total unit cost × assumed response and feasibility, after delay and shared capacity.'},
      {label:'Other permits displaced',value:0 - m.foregone,description:'Assumed offset elsewhere in baseline production; counted once across all policy channels.'},
    ],
    accounting:summarizeAccounting(m),
    warnings,
    metadata: {
      modelVersion: MODEL_VERSION, dataVersion: state.dataVersion ?? state.version ?? 'see dataset manifest',
      state: state.id, stateName: state.name, dataTier: state.dataTier ?? null,
      metric: 'Gross housing units authorized by building permits',
      grossNetStatus: 'Gross permit authorizations; not net housing-stock additions',
      horizon: s.horizon, startYear: s.startYear, endYear: s.startYear + s.horizon - 1,
      baselineMethod: s.baselineMethod, baselineAnnualAnchor: m.mean, baselineYears: recent.map(row => row.year),
      baselineAnnualMean: m.mean, // Historical API field for the selected starting level.
      stockVintage: state.singleFamilyStock?.vintage ?? null, stockSourceId: state.singleFamilyStock?.source_id ?? null,
      isCustomScenario, presetLabel: presetDefinition?.label ?? 'Custom scenario',
      policyDefinition: presetDefinition?.description ?? 'Custom combination; inspect policy flags and assumptions',
      uncertaintyType: 'Deterministic sensitivity cases', randomSeed: null,
      calibrationStatus: 'Policy responses are assumptions. The historical backtest evaluates the production baseline.',
      parameterEvidence: PARAMETERS.map(({key,evidenceClass,sourceId,plausibleRange,transferLimit}) =>
        ({key,evidenceClass,sourceId,plausibleRange,transferLimit})),
      formulas: {
        baseline: 'selected annual permit anchor × marketFactor × (1 + annualGrowth)^(year index + 1)',
        adu: 'remaining ADU pool after middle-site overlap × min(1, five-year uptake × response × shared market × state feasibility × activeYears/5)',
        middle: 'stock × residual eligibility × min(1, five-year uptake × response × shared market × state feasibility × activeYears/5) × units/project',
        tod: 'reported rail/BRT stations × incremental units per stop × capped adjusted five-year uptake, less duplicate ADU/middle units before shared capacity',
        parking: 'annual baseline × binding share × effective avoided parking cost / all-in cost × elasticity × response × state feasibility × active fraction',
        fees: 'annual baseline × baseline fee × reduction share / all-in cost × elasticity × response × state feasibility × active fraction',
        difference: 'gross induced permits after the shared annual cap − min(baseline, capped permits × displacement)',
      },
    },
    inputs:{...s},
  };
}

export function comparePresets(state, assumptions = {}) {
  return Object.entries(PRESETS).map(([id,p])=>({id,label:p.label,...runScenario(state,{...assumptions,...p.policies,preset:id})}));
}

// Capture intermediate quantities from the same calculation that produces the displayed permit total.
export function traceScenario(state, scenario = {}) {
  const {s,recent,mean}=prepareScenario(state,scenario);
  const result=evaluate(state,s,mean,true);
  return formatCalculationTrace(state,s,recent,result,MODEL_VERSION,PARAMETERS);
}

function summarizeAccounting(mechanics) {
  return {
    grossInduced: mechanics.deliveredAdu + mechanics.deliveredMiddle + mechanics.deliveredTod + mechanics.deliveredParking + mechanics.deliveredFees,
    displaced: mechanics.foregone,
    demolitionProxy: mechanics.demolitions,
    capForegone: mechanics.capForegone,
    overlappingSitesRemoved: mechanics.overlapSites,
    duplicateTodUnitsRemoved: mechanics.todOverlapUnits,
  };
}

// Reuse one validated scenario to compare two observed annual starting levels.
export function compareBaselineReferences(state, scenario = {}) {
  function branch(settings) {
    const {s,recent,mean} = prepareScenario(state,settings);
    const r = evaluate(state,s,mean);
    return {method:s.baselineMethod, label:s.baselineMethod==='latest-year'?'Latest observed year':'Latest three-year mean',
      anchor:mean, years:recent.map(row=>row.year), baseline:r.baseline, reform:r.reform,
      difference:r.difference, annual:r.annual, accounting:summarizeAccounting(r.mechanics)};
  }
  const inputs={...stateDefaults(state),...scenario};
  const selected=branch(inputs);
  const alternative=branch({...inputs,baselineMethod:inputs.baselineMethod==='latest-year'?'mean-last-three':'latest-year'});
  return {
    modelVersion:MODEL_VERSION, stateId:state.id, dataVersion:state.dataVersion??state.version??'see dataset manifest', inputs,
    selected, alternative, lastObservation:selected.method==='latest-year'?selected:alternative,
    change:{baseline:alternative.baseline-selected.baseline,reform:alternative.reform-selected.reform,
      difference:alternative.difference-selected.difference},
    disclosures: [
      'Both paths use the same five-year policy, market and growth assumptions. Only the observed starting level for annual authorizations changes.',
      'Baseline production sets the parking opportunity and annual capacity ceiling. Stock-based uptake can be unaffected while the ceiling is slack.',
      'The comparison illustrates a modeling choice. Historical prediction errors describe those holdouts and supply no policy-response calibration.',
    ],
  };
}

export function backtest(state) {
  const {rows}=validateState(state,false);
  const folds=[];
  for (let i=3;i<rows.length;i++) {
    const training=rows.slice(i-3,i);
    const target=rows[i];
    if (target.year-training[0].year!==3) continue;
    const predicted=training.reduce((sum,r)=>sum+r.total,0)/3;
    const lastObservation=training[2].total;
    folds.push({cutoffYear:training[2].year,targetYear:target.year,actual:target.total,predicted,lastObservation,error:predicted-target.total,absoluteError:Math.abs(predicted-target.total),lastAbsoluteError:Math.abs(lastObservation-target.total),absolutePercentageError:target.total>0?Math.abs(predicted-target.total)/target.total:null,lastAbsolutePercentageError:target.total>0?Math.abs(lastObservation-target.total)/target.total:null});
  }
  const mean=(key)=>{const values=folds.map(f=>f[key]).filter(v=>v!==null);return values.length?values.reduce((a,b)=>a+b,0)/values.length:null;};
  const fiveYearFolds=[];
  for(let i=3;i+4<rows.length;i++) {
    const training=rows.slice(i-3,i);
    const targets=rows.slice(i,i+5);
    const window=rows.slice(i-3,i+5);
    if(window.some((r,j)=>j>0&&r.year!==window[j-1].year+1))continue;
    const predicted=training.reduce((sum,r)=>sum+r.total,0)/3*5;
    const lastObservation=training[2].total*5;
    const actual=targets.reduce((sum,r)=>sum+r.total,0);
    fiveYearFolds.push({cutoffYear:training[2].year,startYear:targets[0].year,endYear:targets[4].year,actual,predicted,lastObservation,absoluteError:Math.abs(predicted-actual),lastAbsoluteError:Math.abs(lastObservation-actual),absolutePercentageError:actual>0?Math.abs(predicted-actual)/actual:null,lastAbsolutePercentageError:actual>0?Math.abs(lastObservation-actual)/actual:null});
  }
  const fiveMean=(key)=>{const values=fiveYearFolds.map(f=>f[key]).filter(v=>v!==null);return values.length?values.reduce((a,b)=>a+b,0)/values.length:null;};
  const fiveYear={n:fiveYearFolds.length,mae:fiveMean('absoluteError'),mape:fiveMean('absolutePercentageError'),lastObservationMae:fiveMean('lastAbsoluteError'),lastObservationMape:fiveMean('lastAbsolutePercentageError'),folds:fiveYearFolds};
  return {n:folds.length,mae:mean('absoluteError'),mape:mean('absolutePercentageError'),lastObservationMae:mean('lastAbsoluteError'),lastObservationMape:mean('lastAbsolutePercentageError'),folds,fiveYear,method:'Rolling one-year and frozen-cutoff five-year cumulative holdouts: previous 3-year mean versus previous year. Zero growth; no policy terms.',limitations:['Tests baseline prediction only, not policy causality or five-year policy response.','All observations use a single current data vintage; historical revisions may leak later information into the training totals.','No interval coverage is estimated. Short histories and overlapping training and evaluation windows limit generalization.']};
}
