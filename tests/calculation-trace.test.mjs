import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, PRESETS, runScenario, traceScenario } from '../model/engine.mjs';

const state = {
  id: 'FIX', transit: {majorTransitStops: 10}, name: 'Illustrative data', dataVersion: 'fixture',
  permits: [2025, 2023, 2024].map(year => ({ year, total: 1000 })),
  singleFamilyStock: { value: 10000, vintage: 'synthetic' },
};
const simple = {
  baselineMethod: 'mean-last-three',
  preset: 'custom', adu: false, middle: false, parking: false, lagYears: 0,
  displacement: 0, responseScale: 1, marketFactor: 1, annualGrowth: 0, capacityCap: 1,
};
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

test('a mixed package traces stock, sites, parking cost, requests, delivered units and displacement in order', () => {
  const trace = traceScenario(state, {
    ...simple, adu: true, middle: true, parking: true, aduEligibleShare: 0.5, middleEligibleShare: 0.5,
    aduUptake: 0.01, middleUptake: 0.01, middleUnits: 4, capacityCap: 0.05, displacement: 1.25,
    requiredParking: 2, voluntaryParking: 1, parkingCost: 10000, constructionCost: 100000,
    parkingAffectedShare: 0.5, costElasticity: 1,
  });
  assert.deepEqual(trace.observations.baselineYears.map(r => r.year), [2023, 2024, 2025]);
  assert.equal(trace.observations.stockUnits, 10000);
  const m = trace.mechanisms;
  near(m.sharedEligible, 5000);
  near(m.middleSites, 50);
  near(m.overlappingSitesRemoved, 50);
  near(m.remainingAduPool, 4950);
  near(m.aduSites, 49.5);
  near(m.parkingSavingPerUnit, 10000);
  near(m.parkingSavingFraction, 0.1);
  const scale = 50 / 99.9;
  for (const year of trace.annual) {
    near(year.requestedAdu, 9.9);
    near(year.requestedMiddle, 40);
    near(year.requestedParking, 50);
    near(year.requestedGross, 99.9);
    near(year.capacityCeiling, 50);
    near(year.capacityScale, scale);
    near(year.deliveredAdu, 9.9 * scale);
    near(year.deliveredMiddle, 40 * scale);
    near(year.deliveredParking, 50 * scale);
    near(year.deliveredGross, 50);
    near(year.capForegone, 49.9);
    near(year.displaced, 62.5);
    near(year.difference, -12.5);
    near(year.demolitionProxy, 10 * scale);
  }
  near(trace.totals.reform, 4937.5);
  near(trace.totals.demolitionProxy, 50 * scale);
  // The demolition proxy remains a distinct stock measure.
  assert.notEqual(trace.units.demolitionProxy, trace.units.displaced);
});

test('fractional delay allocates a shared active-time adjustment once and leaves the disabled channels at zero', () => {
  const trace = traceScenario(state, { ...simple, adu: true, lagYears: 1.5, aduEligibleShare: 1, aduUptake: 0.01 });
  near(trace.mechanisms.activeYears, 3.5);
  near(trace.mechanisms.aduRate, 0.007);
  near(trace.mechanisms.aduSites, 70);
  assert.deepEqual(trace.annual.map(r => r.activeFraction), [0, 0.5, 1, 1, 1]);
  trace.annual.map(r => r.requestedAdu).forEach((value, i) => near(value, [0, 10, 20, 20, 20][i]));
  near(trace.mechanisms.middleRate, 0);
  near(trace.mechanisms.parkingSavingFraction, 0);
  near(trace.annual[0].capacityScale, 0);
  near(trace.totals.difference, 70);
});

test('maximum supported stock rate stays below saturation and displacement is limited to baseline', () => {
  const trace = traceScenario(state, {
    ...simple, adu: true, middle: true, marketFactor: 2, responseScale: 3,
    middleUptake: 0.05, aduUptake: 0.05, aduEligibleShare: 1, middleEligibleShare: 1,
    middleUnits: 6, displacement: 1.5,
  });
  for (const key of ['aduRate', 'aduUncappedRate', 'middleRate', 'middleUncappedRate']) near(trace.mechanisms[key], 0.3);
  for (const year of trace.annual) {
    near(year.baseline, 2000);
    near(year.displaced, 2000);
    near(year.deliveredGross, 2000);
    near(year.difference, 0);
    assert.ok(year.reform >= 0);
  }
});

test('inactive stock exposure stays distinct from missing stock or observed zero', () => {
  const noStock = { ...state, singleFamilyStock: null };
  for (const parking of [true, false]) {
    const report = traceScenario(noStock, { ...simple, parking });
    assert.equal(report.observations.stockUnits, null);
    near(report.mechanisms.aduPool, 0);
    near(report.mechanisms.middlePool, 0);
  }
  near(traceScenario(state, simple).observations.stockUnits, 10000);
  near(traceScenario({ ...state, singleFamilyStock: { value: 0 } }, DEFAULTS).observations.stockUnits, 0);
  assert.throws(() => traceScenario(noStock, DEFAULTS), /stock input/);
});

test('all trace totals reconcile with the existing public result and all numeric quantities have units', () => {
  const annualKeys = ['year', 'baseline', 'reform', 'difference', 'grossInduced', 'displaced', 'capForegone', 'activeFraction'];
  for (const [preset, config] of Object.entries(PRESETS)) {
    const inputs = { ...DEFAULTS, ...config.policies, preset };
    const result = runScenario(state, inputs);
    const trace = traceScenario(state, inputs);
    assert.deepEqual(Object.keys(result.annual[0]), annualKeys);
    for (const key of ['baseline', 'reform', 'difference']) near(trace.totals[key], result[key]);
    near(trace.totals.deliveredGross, result.accounting.grossInduced);
    near(trace.totals.requestedGross - trace.totals.deliveredGross, result.accounting.capForegone);
    for (const key of ['displaced', 'capForegone', 'demolitionProxy']) near(trace.totals[key], result.accounting[key]);
    for (const group of [trace.inputs, trace.mechanisms, trace.annual[0], trace.totals, trace.observations, trace.observations.baselineYears[0]]) {
      for (const [key, value] of Object.entries(group)) {
        if (typeof value === 'number') assert.ok(trace.units[key], `No unit for ${key}`);
      }
    }
  }
});
