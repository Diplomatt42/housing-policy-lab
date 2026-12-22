// Every entry is a runnable view. Its ordinal also selects the corresponding layout.
export const designs = [
  ['atlas', 'Policy atlas', 'Pick a policy and compare it with the other options in one state.'],
  ['mix', 'Policy mix', 'Switch individual reforms on and off to build your own package.'],
  ['brief', 'State brief', 'Read the answer in a sentence, then see the two totals behind it.'],
  ['compare', 'Side by side', 'Compare two policies on the same scale, state by state.'],
  ['neighbors', 'State finder', 'Find states with similar results or jump to the largest changes.'],
  ['swipe', 'Map swipe', 'Drag a divider across the country to see where two policies differ.'],
  ['towers', 'Permit skyline', 'Compare the scale of the change with a column over each state.'],
  ['time', 'Five years', 'Move through the five years to see when the policy starts to matter.'],
  ['target', 'Target test', 'Move a target and see which states clear it under the selected policy.'],
  ['leaders', 'Policy leaders', 'Find which individual reform adds the most in each state.']
].map(([slug, name, description], i) => {
  const number = String(i + 1).padStart(2,'0');
  return {id:i+1, name, slug, description, number, file:number + '-' + slug + '.html'};
});

export const policies = {
  package: {label:'All five policies', short:'All five', verb:'adopted all five reforms', icon:'layers',
    text:'The model counts shared projects once and limits how much builders can add each year.'},
  fees: {label:'Cut development fees', short:'Lower fees', verb:'cut development fees', icon:'receipt',
    text:'Lower the fees charged for each home. A smaller upfront bill can make more projects viable.'},
  middle: {label:'Allow 2–6 homes per lot', short:'2–6 per lot', verb:'allowed 2–6 homes per lot', icon:'multi',
    text:'Allow duplexes and small apartments on lots that otherwise allow only one home.'},
  adu: {label:'Allow backyard homes', short:'Backyard homes', verb:'allowed backyard homes', icon:'home',
    text:'Allow an accessory dwelling unit (ADU) at an existing home without requiring more parking.'},
  parking: {label:'End parking minimums', short:'Parking reform', verb:'ended parking minimums', icon:'car',
    text:'Let builders choose how much parking to provide. Projects save money where they would build fewer spaces.'},
  tod: {label:'Allow more near transit', short:'Transit density', verb:'allowed more homes near transit', icon:'train',
    text:'Allow taller or larger buildings near qualifying rail and bus rapid transit stations.'},
  baseline: {label:'No policy change', short:'No change', verb:'kept current rules', icon:'history',
    text:'Carry recent permit activity forward under the same market assumptions, without any new reforms.'}
};

export const singles = ['fees','middle','adu','parking','tod'];
export const menu = ['package',...singles,'baseline'];
export const measures = {change:'Added units', rate:'% change', total:'Total units'};
export const leaders = {fees:'#176b69',middle:'#ac452b',adu:'#594b99',parking:'#9b6600',tod:'#215da3',tie:'#676e76'};
export const themes = {
  atlas:    ['#d9e5ef','#a4d3f0','#428fd5','#125baf','#062d66'],
  mix:      ['#d4e4da','#a8d6bc','#50a88e','#18766b','#064c43'],
  brief:    ['#f1ddce','#f8b997','#ec7c57','#c34a30','#772518'],
  compare:  ['#dee4f4','#bac9f0','#788fea','#435fcc','#172b79'],
  neighbors:['#e6def2','#cebaf3','#9d83de','#684bb4','#35256d'],
  swipe:    ['#344558','#386880','#3098ab','#53d5c2','#d5ffe4'],
  towers:   ['#eadfd2','#f8bd87','#f28443','#c6491a','#79280e'],
  time:     ['#384762','#5266ab','#7985e9','#f1b575','#fff3b3'],
  target:   ['#f4eada','#fec782','#cfe2d8','#279d8d','#00675c'],
  leaders:  ['#edeeee','#89ced2','#53969f','#156667','#12312f']
};
export const groups = [
  ['Response, timing & capacity',['responseScale','lagYears','capacityCap','displacement']],
  ['Baseline & market',['annualGrowth','marketFactor','constructionCost','rentHurdle','valueWeight','trendWeight']],
  ['Fees & parking',['baselineFee','feeReductionShare','parkingAffectedShare','requiredParking','voluntaryParking','parkingCost','costElasticity']],
  ['Backyard homes',['aduEligibleShare','aduUptake','aduNonBpsShare']],
  ['Two to six homes per lot',['middleEligibleShare','middleUptake','middleUnits']],
  ['Development near transit',['todUnitsPerStop','todUptake','todOverlapShare']]
];
