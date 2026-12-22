// Starting values only. Bounds and numerical defaults come from the frozen engine.
// Keep these rationales in sync with the source notes in data/empirical_anchors.json.
export const tooltips = {
  "aduEligibleShare": "The model assumes 60% of one-unit homes would newly qualify, leaving room for existing rights. We lack a statewide lot count to verify that share.",
  "aduUptake": "Assume three permits per 1,000 newly eligible homes over five fully active years. Local counts alone can’t tell us how many owners would participate.",
  "aduNonBpsShare": "The survey misses some additions and conversions. Their share is unknown, so the default is zero. Any estimate appears separately.",
  "middleEligibleShare": "The 70% assumption covers lots where zoning allows only one home. Leave out lots that already allow duplexes.",
  "middleUptake": "Replacing an existing home can deter owners. The example assumes one rebuild per 1,000 newly eligible sites over five active years.",
  "middleUnits": "In Minneapolis, 87 buildings contained 225 units, or about three each. Those buildings had two to four units. The benchmark allows two to six.",
  "todUnitsPerStop": "The inventory counts stations. Local zoning determines how many more homes each area could allow. The example adds 100 per reported site.",
  "todUptake": "At 5%, builders get permits for five of every 100 newly allowed units over five fully active years, before adjustments for local markets and delays.",
  "todOverlapShare": "A quarter of transit requests may overlap with the other two zoning reforms. That’s an assumption because we can’t match individual projects.",
  "parkingAffectedShare": "A minimum matters only when it requires more spaces than builders would provide. Half is a midpoint to try until local records show how often that happens.",
  "requiredParking": "Saint Paul’s former rules varied by bedroom count. The example of 1.5 spaces per affected home falls within that range.",
  "voluntaryParking": "Builders may still provide parking after minimums end. A Minneapolis rental example includes 0.6 spaces per unit.",
  "parkingCost": "A 2024 Minneapolis study used $32,000 per space. Builders may save less if they still need a garage.",
  "baselineFee": "The challenge sets major development fees at $50,000 per unit so teams can compare results from the same starting point.",
  "feeReductionShare": "The challenge benchmark cuts fees in half. At the original fee, that saves $25,000 per unit.",
  "costElasticity": "At 0.5, a 1% cost saving translates to 0.5% more units among affected projects before other adjustments. The actual response is uncertain.",
  "constructionCost": "Only 30% of a Minneapolis apartment budget varies with state wages in this example. The rest stays fixed even where land and financing costs differ.",
  "capacityCap": "All five reforms compete for crews, financing and infrastructure. With spare capacity unknown, the model limits extra units to a quarter of each year’s baseline.",
  "lagYears": "A year for rule changes and project planning leaves four active years for additional permits.",
  "displacement": "Crews and financing can shift between projects. For every five extra units, assume one fewer unit gets a permit elsewhere.",
  "responseScale": "At 1×, builders use new zoning rights and respond to savings at the assumed rates. Try 0.5× or 1.5× for a weaker or stronger response.",
  "annualGrowth": "Zero keeps the permit pace flat. The available data give little guidance on future growth.",
  "marketFactor": "At 1×, market conditions stay unchanged in both scenarios. Raise it to test a boom or lower it to test a slowdown.",
  "rentHurdle": "The example targets annual rent equal to 6% of development cost after allowing for vacancies, before expenses and debt payments.",
  "valueWeight": "The mix of future projects is uncertain. A 50% weight gives home values and rental yields equal influence.",
  "trendWeight": "At zero, past home price growth has no direct effect on whether new projects look financially feasible."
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
  return `<p>On shared lots, the model counts projects with 2–6 homes before backyard homes. It removes likely duplicates near transit and caps combined fee and parking savings at the starting budget.</p>
    <p>Requests for this package <b>${active?'exceed':'fit within'} the annual limit in ${name}</b>. Requests above the limit drop out. The model then subtracts units that shift from other projects, up to that year’s baseline.</p>
    <p>In practice, cutting fees or parking minimums can also help borderline transit or missing-middle projects pencil out. The model leaves that extra synergy out rather than guessing its size.</p>`;
}
