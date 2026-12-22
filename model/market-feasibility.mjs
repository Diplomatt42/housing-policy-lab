import anchors from '../data/empirical_anchors.json' with { type: 'json' };

export function constructionContext(state) {
  const labor = state?.constructionLabor;
  const wageIndex = labor?.wageIndex;
  const indexed = Number.isFinite(wageIndex) && wageIndex > 0;
  const referenceCost = anchors.parameters.constructionCost.defaultValue; // USD/unit in Minnesota
  const laborShare = anchors.constructionLaborCostShare.value; // assumed fraction of all-in cost
  const costAnchor = indexed ? Math.round(referenceCost * (1 + laborShare * (wageIndex - 1))) : referenceCost;
  const history = Array.isArray(state?.permits) ? state.permits : [];
  const latest = history.reduce((last, row) => !last || row.year > last.year ? row : last, null);
  const permitsPer100Jobs = Number.isFinite(latest?.total) && labor?.employment > 0 ? 100 * latest.total / labor.employment : null;
  return { indexed, referenceCost, laborShare, costAnchor, permitsPer100Jobs };
}

/** A gross project screen. State medians cover existing homes of different tenures. */
export function stateMarketFeasibility(observations = {}, s) {
  const m = observations ?? {};
  const positive = n => Number.isFinite(n) && n > 0;
  const medianHomeValue = positive(m.medianHomeValue) ? m.medianHomeValue : null;
  const medianGrossRent = positive(m.medianGrossRent) ? m.medianGrossRent : null;
  const vacancyRate = Number.isFinite(m.vacancyRate) && m.vacancyRate >= 0 && m.vacancyRate <= 1 ? m.vacancyRate : null;
  const hpiFiveYearChange = Number.isFinite(m.hpiFiveYearChange) && m.hpiFiveYearChange > -1 ? m.hpiFiveYearChange : null;
  const annualHpiGrowth = hpiFiveYearChange === null ? null : (1 + hpiFiveYearChange) ** (1/5) - 1;
  const annualRent = medianGrossRent === null ? null : 12 * medianGrossRent;
  const grossRentYield = annualRent !== null && medianHomeValue !== null ? annualRent / medianHomeValue : null;
  const valueToCostRatio = medianHomeValue === null ? null : medianHomeValue / s.constructionCost;
  const rentToCostYield = annualRent !== null && vacancyRate !== null ? annualRent * (1 - vacancyRate) / s.constructionCost : null;
  const yieldRatio = rentToCostYield === null ? null : rentToCostYield / s.rentHurdle;
  const rentalWeight = 1 - s.valueWeight;
  const available = (s.valueWeight === 0 || valueToCostRatio !== null)
    && (rentalWeight === 0 || yieldRatio !== null) && (s.trendWeight === 0 || annualHpiGrowth !== null);
  const score = available ? (s.valueWeight * (valueToCostRatio ?? 0) + rentalWeight * (yieldRatio ?? 0))
    * (1 + s.trendWeight * (annualHpiGrowth ?? 0)) : null;
  return {mode:s.marketMode, available, medianHomeValue, medianGrossRent, annualRent, vacancyRate, hpiFiveYearChange,
    annualHpiGrowth, valueToCostRatio, grossRentYield, rentToCostYield, yieldRatio, score,
    multiplier:s.marketMode === 'state' && available ? score : 1};
}

/** Extrapolate delivered new-structure ADUs separately from the permit-accounting result. */
export function aduScope(coveredUnits, s) {
  const enabled = s.adu && s.aduScopeDiagnostic;
  const allFormUnits = enabled ? coveredUnits / (1 - s.aduNonBpsShare) : null;
  return {enabled, coveredUnits, excludedShare:s.aduNonBpsShare,
    additionalUnits:enabled ? allFormUnits - coveredUnits : null, allFormUnits};
}
