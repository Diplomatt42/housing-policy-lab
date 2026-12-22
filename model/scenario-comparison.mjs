import { MODEL_VERSION, PARAMETERS, PRESETS, runScenario } from './engine.mjs';
import { fingerprint, normalizeScenario, restoreScenarioFile } from './scenario-file.mjs';

const format = 'housing-policy-lab-comparison';
const controls = [
  { key: 'adu', label: 'ADU policy', unit: 'on/off' },
  { key: 'middle', label: 'Missing-middle policy', unit: 'on/off' },
  { key: 'parking', label: 'Parking policy', unit: 'on/off' },
  { key: 'tod', label: 'Transit-oriented density', unit: 'on/off' },
  { key: 'fees', label: 'Development fee reduction', unit: 'on/off' },
  { key: 'costPinned', label: 'Retain edited cost on state switch', unit: 'on/off' },
  { key: 'baselineMethod', label: 'Observed baseline method', unit: 'method' },
  { key: 'marketMode', label: 'State market economics', unit: 'mode' },
  { key: 'aduScopeDiagnostic', label: 'ADU scope diagnostic', unit: 'on/off' },
  { key: 'startYear', label: 'First scenario year', unit: 'year' },
  { key: 'horizon', label: 'Scenario length', unit: 'years' },
  ...PARAMETERS,
];

function checkReference(entries, index) {
  if (!Number.isInteger(index) || index < 0 || index >= entries.length) {
    throw new Error('Choose a reference from the comparison entries.');
  }
}

function mapEntries(entries, transform) {
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 8) {
    throw new Error('A comparison must contain one to eight scenarios.');
  }
  return Array.from(entries, (entry, index) => {
    try {
      const raw = entry?.label;
      const label = typeof raw === 'string' ? raw.trim() : '';
      if (!label || Array.from(label).length > 80 || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(raw)) {
        throw new Error('Use a single-line name of 1 to 80 characters.');
      }
      const preset = entry.scenario?.preset;
      if (preset !== undefined && preset !== 'custom' && !Object.hasOwn(PRESETS, preset)) {
        throw new Error('Unknown preset.');
      }
      return transform(label, entry.scenario, index);
    } catch (error) {
      throw new Error(`Scenario ${index + 1}: ${error.message}`);
    }
  });
}

export function summarizeComparisons(dataset, state, entries, referenceIndex = 0) {
  const workingState = { ...state, dataVersion: dataset.version };
  const evaluated = mapEntries(entries, (label, input, index) => {
    const scenario = normalizeScenario(input,state);
    const { baseline, reform, difference } = runScenario(workingState, scenario);
    return { index, label, scenario, baseline, reform, difference };
  });
  checkReference(evaluated, referenceIndex);
  const reference = evaluated[referenceIndex];
  const base = reference.scenario;
  const rows = evaluated.map(row => {
    const s = row.scenario;
    const changedInputs = controls.filter(({ key }) => s[key] !== base[key]).map(({ key, label, unit }) =>
      ({ key, label, unit, referenceValue: base[key], value: s[key] }));
    return {
      ...row, changedInputs,
      sharedEconomicAssumptions: s.annualGrowth === base.annualGrowth && s.marketFactor === base.marketFactor && s.marketMode === base.marketMode &&
        ['constructionCost','valueWeight','trendWeight','rentHurdle','baselineMethod'].every(key => s[key] === base[key]),
      sharedHorizon: s.horizon === base.horizon && s.startYear === base.startYear,
      change: {
        baseline: row.baseline - reference.baseline,
        reform: row.reform - reference.reform,
        difference: row.difference - reference.difference,
      },
    };
  });
  return { referenceIndex, referenceLabel: reference.label, rows };
}

export function createComparisonFile(dataset, state, entries, referenceIndex = 0) {
  const { rows } = summarizeComparisons(dataset, state, entries, referenceIndex);
  return {
    format, formatVersion: 1, exportedAt: new Date().toISOString(), stateId: state.id,
    modelVersion: MODEL_VERSION, dataVersion: dataset.version, sourceFingerprint: fingerprint(dataset),
    observedInputs: state, referenceIndex, entries: rows.map(({ label, scenario }) => ({ label, scenario })),
  };
}

export function restoreComparisonFile(file, dataset, state) {
  if (file?.format !== format || file.formatVersion !== 1) {
    throw new Error('This is not a supported Housing Policy Lab comparison file.');
  }
  // Each member uses the same source identity and numerical replay checks as a single-scenario file.
  const shared = {
    format: 'housing-policy-lab-scenario', formatVersion: 1, modelVersion: file.modelVersion, stateId: file.stateId,
    dataVersion: file.dataVersion, sourceFingerprint: file.sourceFingerprint, observedInputs: file.observedInputs,
  };
  const restored = mapEntries(file.entries, (label, scenario) => {
    // The single-file verifier checks model identity before applying the current input schema.
    return { label, scenario: restoreScenarioFile({ ...shared, scenario }, dataset, state) };
  });
  checkReference(restored, file.referenceIndex === undefined ? 0 : file.referenceIndex);
  return restored;
}
