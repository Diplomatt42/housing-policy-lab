import {constructionContext} from './market-feasibility.mjs';
const authorized = 'housing units authorized';
const sites = 'modeled sites';
const siteRate = 'fraction of eligible sites over the active part of the scenario';
const quantityUnits = {
  year: 'calendar year', total: authorized, baselineAnnualMean: 'housing units authorized per year',
  stockUnits: 'observed housing units in one-unit detached or attached structures', stockVintage: 'source year or vintage label',
  activeYears: 'years',
  aduPool: sites, middlePool: sites, sharedEligible: sites, overlappingSitesRemoved: sites, remainingAduPool: sites,
  middleUncappedRate: siteRate, middleRate: siteRate, middleSites: sites, middleUnitsPerProject: 'housing units per project',
  aduUncappedRate: siteRate, aduRate: siteRate, aduSites: sites,
  parkingSpacesSavedPerUnit: 'parking spaces per affected housing unit', parkingSavingPerUnit: 'USD per affected housing unit',
  feeSavingPerUnit:'USD per baseline housing unit', feeSavingFraction:'fraction of baseline development cost', effectiveParkingSavingFraction:'fraction of baseline development cost per affected unit after fee relief', effectiveParkingSavingPerUnit:'USD per affected unit after overlapping fee savings',
  majorTransitStops: 'reported stations', todCapacity: 'additional developable housing units', todRate: 'fraction of legal units realized',
  todBeforeOverlap: authorized, todOverlapUnits: authorized, requestedTod: authorized, deliveredTod: authorized,
  requestedFees:authorized, deliveredFees:authorized,
  parkingSavingFraction: 'fraction of baseline development cost per affected unit',
  activeFraction: 'fraction of this year active', capacityScale: 'fraction of requested units allowed by capacity',
  requestedAdu: authorized, requestedMiddle: authorized, requestedParking: authorized, requestedGross: authorized,
  deliveredAdu: authorized, deliveredMiddle: authorized, deliveredParking: authorized, deliveredGross: authorized,
  capacityCeiling: authorized, capForegone: authorized, displaced: authorized, difference: authorized,
  baseline: authorized, reform: authorized, demolitionProxy: 'existing housing units assumed removed',
};

// Translate recorded values into a public trace. Policy equations stay in engine.evaluate.
export function formatCalculationTrace(state, inputs, recent, result, modelVersion, parameters) {
  const m = result.mechanics;
  const annual = result.annualTrace;
  const stock = state.singleFamilyStock?.value;
  const hasStock = Number.isFinite(stock) && stock >= 0;
  const sumAnnual = key => annual.reduce((total, row) => total + row[key], 0);
  const inputUnits = Object.fromEntries(parameters.map(parameter =>
    [parameter.key, parameter.unit === 'percent' ? 'fraction (1 = 100%)' : parameter.unit]));
  return {
    modelVersion, stateId: state.id, dataVersion: state.dataVersion ?? state.version ?? 'see dataset manifest', inputs,
    constructionCostReference: constructionContext(state),
    marketFeasibility:result.marketFeasibility, aduScopeDiagnostic:result.aduScopeDiagnostic,
    observations: {
      baselineYears: recent.map(({ year, total }) => ({ year, total })), baselineAnnualMean: m.mean,
      majorTransitStops: state.transit?.majorTransitStops ?? null,
      stockUnits: hasStock ? stock : null, stockVintage: hasStock ? state.singleFamilyStock.vintage ?? null : null,
    },
    mechanisms: {
      todCapacity: m.todCapacity, todRate: inputs.tod ? m.todRate : 0,
      todBeforeOverlap: m.todBeforeOverlap, todOverlapUnits: m.todOverlapUnits,
      activeYears: m.activeYears, aduPool: m.aduPool, middlePool: m.middlePool, sharedEligible: m.sharedEligible,
      overlappingSitesRemoved: m.overlapSites, remainingAduPool: m.remainingAduPool,
      middleUncappedRate: inputs.middle ? m.middleUncappedRate : 0, middleRate: inputs.middle ? m.middleRate : 0,
      middleSites: m.middleSites, middleUnitsPerProject: inputs.middleUnits,
      aduUncappedRate: inputs.adu ? m.aduUncappedRate : 0, aduRate: inputs.adu ? m.aduRate : 0, aduSites: m.aduSites,
      parkingSpacesSavedPerUnit: inputs.parking ? m.parkingSpacesSaved : 0,
      parkingSavingPerUnit: inputs.parking ? m.parkingSaving : 0,
      feeSavingPerUnit: inputs.fees ? m.feeSaving : 0, feeSavingFraction: inputs.fees ? m.feeSavingFraction : 0,
      effectiveParkingSavingFraction: inputs.parking ? m.effectiveParkingSavingFraction : 0,
      effectiveParkingSavingPerUnit: inputs.parking ? m.effectiveParkingSaving : 0,
      parkingSavingFraction: inputs.parking ? m.parkingSavingFraction : 0,
    },
    annual,
    totals: {
      baseline: result.baseline, reform: result.reform, difference: result.difference,
      requestedAdu: sumAnnual('requestedAdu'), requestedMiddle: sumAnnual('requestedMiddle'),
      requestedTod: sumAnnual('requestedTod'), deliveredTod: m.deliveredTod,
      requestedFees:sumAnnual('requestedFees'), deliveredFees:m.deliveredFees,
      requestedParking: sumAnnual('requestedParking'), requestedGross: sumAnnual('requestedGross'),
      deliveredAdu: m.deliveredAdu, deliveredMiddle: m.deliveredMiddle, deliveredParking: m.deliveredParking,
      deliveredGross: sumAnnual('deliveredGross'), capForegone: m.capForegone, displaced: m.foregone, demolitionProxy: m.demolitions,
    },
    units: { ...inputUnits, horizon: 'years', startYear: 'calendar year', ...quantityUnits },
    disclosures: [
      'Requested units are the authorizations the model calculates before annual capacity limits. Delivered units are modeled authorizations after those limits. Both can be fractional.',
      'The observed stock is a proxy for potential sites. The eligibility shares and realization rates are assumptions. A missing stock value stays blank for policies that do not require it.',
      'Middle-housing sites come first in the assumed nested pools. They are removed from ADU opportunities before ADU uptake. If a later annual capacity limit reduces delivery, the model does not reassign those removed opportunities to ADUs.',
      'Each year shares one capacity ceiling across all requested channels. A zero capacity scale with zero requests means there was nothing to allocate.',
      'Displacement offsets other baseline authorizations after the ceiling. The demolition proxy describes existing stock separately. The ADU channel covers new structures only.',
    ],
  };
}
