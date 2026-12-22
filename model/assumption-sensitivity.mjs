import { MODEL_VERSION, PARAMETERS, runScenario, validateScenario } from './engine.mjs';

const parametersByKey = new Map(PARAMETERS.map(parameter => [parameter.key, parameter]));
const policyParameters = {
  adu: ['aduEligibleShare', 'aduUptake'],
  middle: ['middleEligibleShare', 'middleUptake', 'middleUnits'],
  tod: ['todUnitsPerStop', 'todUptake'],
  fees: ['baselineFee', 'feeReductionShare', 'costElasticity'],
  parking: ['parkingAffectedShare', 'requiredParking', 'voluntaryParking', 'parkingCost', 'costElasticity'],
};

function summarize(result) {
  const { grossInduced, displaced, capForegone, overlappingSitesRemoved } = result.accounting;
  return {
    baseline: result.baseline, reform: result.reform, difference: result.difference,
    grossInduced, displaced, capForegone, overlappingSitesRemoved,
  };
}

function perturbation(key, selected) {
  if (key === 'lagYears') {
    return { rule: 'Subtract or add one year', lower: selected - 1, upper: selected + 1 };
  }
  if (key === 'displacement') {
    return { rule: 'Subtract or add 20 percentage points', lower: selected - 0.2, upper: selected + 0.2 };
  }
  return { rule: 'Multiply by 0.5 or 1.5', lower: selected * 0.5, upper: selected * 1.5 };
}

/** Rerun the public engine, changing one selected input per endpoint. */
export function analyzeAssumptions(state, scenario = {}) {
  const original = runScenario(state, scenario);
  const selected = summarize(original);
  const inputs = original.inputs;
  const keys = [...new Set(Object.entries(policyParameters).flatMap(([policy, keys]) => inputs[policy] ? keys : []))];
  if (inputs.tod && (inputs.middle || inputs.adu)) keys.push('todOverlapShare');
  if (keys.length) {
    keys.push('lagYears', 'displacement', 'responseScale', 'capacityCap');
    const stateScreen = inputs.marketMode === 'state' && original.marketFeasibility.available;
    if (stateScreen || inputs.fees || inputs.parking) keys.push('constructionCost');
    if (stateScreen) keys.push('rentHurdle', 'valueWeight', 'trendWeight');
  }

  function withChange(key, value) {
    const summary = summarize(runScenario(state, { ...inputs, [key]: value }));
    return { value, ...summary, change: summary.difference - selected.difference };
  }

  const rows = keys.map(key => {
    const { label, unit, min, max } = parametersByKey.get(key);
    const selectedValue = inputs[key];
    const { rule, lower, upper } = perturbation(key, selectedValue);
    function endpoint(requested) {
      let value = Math.max(min, Math.min(max, requested));
      // A permitted slider value may still violate the all-in parking budget in
      // combination with the other inputs. Stop at the nearest valid endpoint.
      if (validateScenario({...inputs, [key]:value}).length) {
        let valid = selectedValue, invalid = value;
        for (let i = 0; i < 52; i++) {
          const midpoint = (valid + invalid) / 2;
          if (validateScenario({...inputs, [key]:midpoint}).length) invalid = midpoint;
          else valid = midpoint;
        }
        value = valid;
      }
      return { ...withChange(key, value), clipped: value !== requested };
    }
    return { key, label, unit, rule, selectedValue, lower: endpoint(lower), upper: endpoint(upper) };
  });
  const analysis = {
    modelVersion: MODEL_VERSION, dataVersion: original.metadata.dataVersion, inputs, selected, rows,
    zeroRealization: withChange('responseScale', 0),
    disclosures: [
      'Each endpoint changes one input and holds the selected baseline assumptions fixed. Lower and higher refer to input values.',
      'The variations are illustrative choices. Their sizes affect the comparison and carry no probability or empirical range.',
      'Inputs stop at their model limits. Multiplying a selected zero by either factor leaves it at zero.',
      'Each difference counts additional housing units authorized over five years, after capacity limits and displacement. The ADU channel covers only new structures.',
    ],
  };
  if (keys.length && original.marketFeasibility.available) {
    const alternateMode = inputs.marketMode === 'state' ? 'neutral' : 'state';
    analysis.marketComparison = {mode:alternateMode, ...withChange('marketMode',alternateMode)};
  }
  if (inputs.parking) {
    // Retaining more parking can eliminate the saving while the other reforms still operate.
    const retainedSpaces = Math.max(inputs.voluntaryParking, inputs.requiredParking);
    analysis.parkingRetention = { key: 'voluntaryParking', ...withChange('voluntaryParking', retainedSpaces) };
  }
  return analysis;
}
