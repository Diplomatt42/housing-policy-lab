// Starting values only. Bounds and numerical defaults come from the frozen engine.
// Keep these rationales in sync with the source notes in data/empirical_anchors.json.
export const tooltips = {
  "aduEligibleShare": "We start at 60% to leave room for existing rights, but no statewide lot count establishes how many one-unit homes would newly qualify.",
  "aduUptake": "Three permits per 1,000 newly eligible existing homes over five fully active years tests modest participation in a large pool that local counts cannot measure directly.",
  "aduNonBpsShare": "We start at zero because the share of additions and conversions outside the survey is unknown, then show any estimate separately.",
  "middleEligibleShare": "We use 70% as a broad test of single-family-only zoning and exclude sites that already allow duplexes from the intended pool.",
  "middleUptake": "One rebuild per 1,000 newly eligible sites over five active years tests lower participation because redevelopment can require replacing a house.",
  "middleUnits": "Three is a rounded example based on 225 units in 87 Minneapolis buildings with two to four units, a narrower mix than the two-to-six benchmark.",
  "todUnitsPerStop": "We start with 100 extra legal units per reported station as an illustration because the inventory records stations without measuring new zoning rights.",
  "todUptake": "Five percent tests five permits per 100 additional legal units over five fully active years before adjusting for local economics and delay.",
  "todOverlapShare": "A quarter is a test of shared sites with the other two zoning reforms because we cannot match individual projects.",
  "parkingAffectedShare": "Half is a midpoint for testing which new units face a binding parking rule when actual exposure is unknown.",
  "requiredParking": "We use 1.5 spaces per affected home to illustrate the range of former Saint Paul rules, which varied by bedroom count.",
  "voluntaryParking": "We use 0.6 spaces per unit from a Minneapolis rental example because builders may still provide parking when rules end.",
  "parkingCost": "A 2024 Minneapolis study used $32,000 per stall, but a project may save less if its garage still has to be built.",
  "baselineFee": "The challenge sets $50,000 per unit across major development fees so teams can compare the same starting case.",
  "feeReductionShare": "The challenge halves the starting fee to test the same policy across teams, saving $25,000 per unit at the original fee.",
  "costElasticity": "A response of 0.5 tests half the percentage savings as extra affected units before other adjustments because the permit response is uncertain.",
  "constructionCost": "We borrow a Minneapolis apartment budget and adjust only 30% for state wages to keep the unmeasured part of the cost transparent.",
  "capacityCap": "A quarter of baseline units per year tests a shared limit on crews, financing and infrastructure when spare capacity is unknown.",
  "lagYears": "One year allows time for rules and project plans to change, leaving four active years for additional permits.",
  "displacement": "We test one displaced project unit per five induced units because crews and financing can shift between projects.",
  "responseScale": "The 1× starting point leaves uptake and cost responses unchanged so you can compare them with a half or one-and-a-half response.",
  "annualGrowth": "Zero holds the chosen permit pace flat because we have no basis here for choosing a future growth rate.",
  "marketFactor": "A value of 1× keeps the original market level on both paths so a boom or slowdown is a deliberate test.",
  "rentHurdle": "Six percent is an illustrative annual gross rent target after vacancy for comparing rental revenue with cost, before expenses and debt.",
  "valueWeight": "A 50% weight gives owner values and rental yields equal influence because the eventual mix of new projects is unknown.",
  "trendWeight": "We start at zero so past home price growth does not automatically carry into the feasibility of new housing."
};

export const POLICY_META = {
  adu:     { id: 'adu', label: 'Backyard homes (ADUs)', short: 'ADUs', color: '#1b6d6c' },
  middle:  { id: 'middle', label: 'Allow 2–6 homes on a lot', short: '2–6 homes', color: '#2c5aa0' },
  tod:     { id: 'tod', label: 'Transit-area homes', short: 'Transit area', color: '#7a4b9e' },
  parking: { id: 'parking', label: 'Remove parking minimums', short: 'Parking reform', color: '#b5651d' },
  fees:    { id: 'fees', label: 'Cut development fees', short: 'Lower fees', color: '#9b3d4c' }
};

// Housing reform reference, policy_events.csv. Only effective/enacted state records.
// These are review prompts. Coverage and timing vary, so never change eligibility automatically.
export const lawNotes = {
  AZ:'Backyard homes and small multifamily buildings in covered areas (House Bills 2720, 2928 and 2721).',
  CA:'Backyard homes, qualifying duplexes and parking near transit (Senate Bill 9 and Assembly Bill 2097 among others).',
  CO:'Backyard homes and parking relief for qualifying projects (House Bills 1152 and 1304).',
  CT:'Parking protections for small projects, with exceptions (Public Acts 25-01 and 26-129).',
  IA:'Statewide backyard home rights since July 2025 (Senate File 592). Check which homes already qualify.',
  IL:'Parking relief near transit since June 2026 (Public Act 104-0457).',
  MA:'One qualifying backyard home by right since February 2025 (Chapter 150).',
  ME:'Backyard and small multifamily rights. Check July 2027 changes including parking (Legislative Document 2173).',
  MT:'Selected records flag backyard homes and duplexes on qualifying lots. Verify local coverage.',
  NC:'Enacted parking and backyard home changes take effect January 1 and 15, 2027 respectively.',
  NH:'Parking requirements limited to one space per home (Senate Bill 284 and Chapter 329).',
  OR:'Backyard homes, duplexes and parking relief in covered areas. Check local dates.',
  TX:'Parking limits for qualifying subdivisions and commercial sites (Senate Bills 15 and 840).',
  VT:'Duplexes and certain larger buildings allowed under Act 47.',
  WA:'Backyard homes, small multifamily buildings and parking changes in covered areas.'
};

export function packageExplanation(name,active) {
  return `<p>The model sets aside shared lots for 2–6 homes first. It then removes transit requests that may repeat either housing reform. Combined fee and parking savings cannot exceed the starting budget.</p>
    <p>The annual limit is <b>${active?'binding':'not binding'} in ${name}</b> for this package. Excess requests drop out. Each run also subtracts units shifted from other projects, up to that year’s baseline.</p>
    <p>Lower fees or fewer required spaces might help a new transit or small apartment project get financed. The model adds no bonus for this possibility because its size is unknown.</p>`;
}
