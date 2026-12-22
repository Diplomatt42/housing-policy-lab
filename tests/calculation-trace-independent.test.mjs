import assert from 'node:assert/strict';
import test from 'node:test';
import { runScenario, traceScenario } from '../model/engine.mjs';

const observed = {
  id: 'TEST', version: 'fixture',
  permits: [2024, 2025, 2023].map(year => ({ year, total: 100 })),
  singleFamilyStock: { value: 1000, vintage: 'synthetic' },
};
const mixed = {
  baselineMethod: 'mean-last-three',
  preset: 'custom', adu: true, middle: true, parking: true,
  aduEligibleShare: 0.5, middleEligibleShare: 0.25, aduUptake: 0.05, middleUptake: 0.04,
  middleUnits: 4, parkingAffectedShare: 0.5, requiredParking: 2, voluntaryParking: 1,
  parkingCost: 10000, constructionCost: 100000, costElasticity: 1,
  lagYears: 1.5, capacityCap: 0.1, displacement: 1.2, responseScale: 1, marketFactor: 1,
};
function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `Expected ${expected}, received ${actual}`);
}
function checkFields(actual, values) {
  for (const [key, value] of Object.entries(values)) close(actual[key], value);
}

test('fractional-delay package splits a shared cap across all three requested channels each year', () => {
  const trace = traceScenario(observed, mixed);
  const result = runScenario(observed, mixed);
  const numericSections = [trace.inputs, trace.mechanisms, trace.observations, ...trace.observations.baselineYears,
    ...trace.annual, trace.totals];
  for (const section of numericSections) {
    for (const [key, value] of Object.entries(section)) {
      if (typeof value === 'number') assert.ok(trace.units[key], `Trace does not name a unit for ${key}`);
    }
  }
  assert.deepEqual(trace.observations.baselineYears, [2023, 2024, 2025].map(year => ({ year, total: 100 })));
  checkFields(trace.observations, { baselineAnnualMean: 100, stockUnits: 1000 });
  // Middle has 250 sites × .04 × 3.5/5 = 7. All are in the 500-site ADU pool.
  checkFields(trace.mechanisms, {
    activeYears: 3.5, middlePool: 250, aduPool: 500, sharedEligible: 250,
    middleRate: 0.028, middleSites: 7, overlappingSitesRemoved: 7, remainingAduPool: 493,
    aduRate: 0.035, aduSites: 17.255, middleUnitsPerProject: 4,
    parkingSpacesSavedPerUnit: 1, parkingSavingPerUnit: 10000, parkingSavingFraction: 0.1,
  });
  const expectedTotals = { requestedGross: 62.755, deliveredGross: 38.965, capForegone: 23.79,
    displaced: 46.758, baseline: 500, reform: 492.207, difference: -7.793 };
  checkFields(trace.totals, expectedTotals);
  const active = [0, 0.5, 1, 1, 1];
  for (const [i, row] of trace.annual.entries()) {
    const f = active[i];
    // Per full active year, the three requests are 17.255/3.5 = 4.93 ADUs,
    // 7 projects × 4 / 3.5 = 8 middle units and 100 × .5 × .1 = 5 parking units.
    const requested = 17.93 * f;
    const delivered = Math.min(requested, 10);
    const scale = requested > 0 ? delivered / requested : 0;
    checkFields(row, {
      year: 2027 + i, activeFraction: f, requestedAdu: 4.93 * f,
      requestedMiddle: 8 * f, requestedParking: 5 * f, requestedGross: requested,
      capacityCeiling: 10, capacityScale: scale, deliveredAdu: 4.93 * f * scale,
      deliveredMiddle: 8 * f * scale, deliveredParking: 5 * f * scale,
      deliveredGross: delivered, capForegone: requested - delivered,
      displaced: 1.2 * delivered, demolitionProxy: 2 * f * scale,
      difference: delivered * -0.2, reform: 100 - 0.2 * delivered,
    });
    close(row.reform, result.annual[i].reform);
    close(row.deliveredMiddle / 4, row.demolitionProxy);
  }
  for (const key of Object.keys(trace.totals)) {
    close(trace.totals[key], trace.annual.reduce((sum, item) => sum + item[key], 0));
  }
  close(trace.totals.displaced, result.accounting.displaced);
  close(trace.totals.demolitionProxy, result.accounting.demolitionProxy);
});

test('maximum permitted uptake reaches thirty percent, and complete delay produces no active requests', () => {
  const setup = { ...mixed, lagYears: 0, responseScale: 3, marketFactor: 2, middleUptake: 0.05 };
  const full = traceScenario(observed, setup);
  // .05 × 3 × 2 × 5/5 = .30. Saturating the rate at 1 is unreachable under model bounds.
  checkFields(full.mechanisms, { aduUncappedRate: 0.3, aduRate: 0.3,
    middleUncappedRate: 0.3, middleRate: 0.3, middleSites: 75, aduSites: 127.5 });
  const delayed = traceScenario(observed, { ...setup, lagYears: 5 });
  checkFields(delayed.mechanisms, { activeYears: 0, aduRate: 0, middleRate: 0 });
  for (const row of delayed.annual) {
    checkFields(row, { activeFraction: 0, baseline: 200, reform: 200,
      requestedGross: 0, deliveredGross: 0, capForegone: 0, displaced: 0, demolitionProxy: 0 });
  }
});

test('parking-only needs no stock and the maximum displaced production is the annual baseline', () => {
  const noStock = { ...observed, singleFamilyStock: null };
  const trace = traceScenario(noStock, {
    ...mixed, adu: false, middle: false, lagYears: 0, parkingAffectedShare: 1,
    requiredParking: 1, voluntaryParking: 0, parkingCost: 100000, costElasticity: 2,
    displacement: 1.5, capacityCap: 0.9,
  });
  assert.equal(trace.observations.stockUnits, null);
  for (const row of trace.annual) {
    checkFields(row, { requestedAdu: 0, requestedMiddle: 0, requestedParking: 200,
      deliveredParking: 90, capForegone: 110, displaced: 100, demolitionProxy: 0,
      baseline: 100, difference: -10, reform: 90 });
  }
  const none = traceScenario(noStock, { ...mixed, adu: false, middle: false, parking: false });
  checkFields(none.mechanisms, { aduRate: 0, middleRate: 0, parkingSavingPerUnit: 0 });
  checkFields(none.totals, { requestedGross: 0, deliveredGross: 0, difference: 0, reform: 500 });
  const withStock = traceScenario(observed, { ...mixed, adu: false, middle: false });
  assert.equal(withStock.observations.stockUnits, 1000);
  checkFields(withStock.mechanisms, { middleRate: 0, aduRate: 0, aduPool: 0, middlePool: 0 });
});
