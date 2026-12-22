// Legislator Detailed State View (Fork B). Display only: every estimate comes from Model 1.3.0.
// Uses the import and export forms the offline bundler accepts (named imports, plain functions).
import {runScenario, traceScenario, stateDefaults, PARAMETERS, DEFAULTS, MODEL_VERSION} from '../../model/engine.mjs';
import {observationLimits} from './state.mjs';

const ORDER = ['adu','middle','tod','parking','fees'];
const RESPONSES = [['slower','Slower',.5],['baseline','Baseline',1],['faster','Faster',1.5]];
const SCOPE = 'private housing units authorized by building permits';

/* ---------- Plain formatting ---------- */
const plain = (n,digits=2) => String(+n.toFixed(digits));
const magnitude = (n,digits=0) => {
  if (!n) return '0';
  if (n < .005) return '<0.01';
  return n.toLocaleString('en-US',{maximumFractionDigits:n<.5?Math.max(digits,2):digits});
};
const fmt = (n,digits=0) => (n<0?'−':'')+magnitude(Math.abs(n),digits);
const signed = (n,digits=0) => (n>0?'+':'')+fmt(n,digits);
const percent = (n,digits=1) => (n<0?'−':'')+(n && Math.abs(100*n)<.5*10**(-digits)?magnitude(Math.abs(100*n),2):Math.abs(100*n).toFixed(digits))+'%';
const signedPercent = n => (n>0?'+':'') + percent(n);
const money = n => '$'+fmt(n,2);
const esc = s => String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const list = words => words.length<2 ? words.join('') : words.slice(0,-1).join(', ')+' and '+words.at(-1);

/* ---------- Local inputs a state can replace ---------- */
const settings = new Map(PARAMETERS.map(p=>[p.key,p]));
const latest = state => state.permits.reduce((a,b)=>a.year>b.year?a:b);
const fromModel = key => ({min:settings.get(key).min, max:settings.get(key).max, start:()=>DEFAULTS[key]});
const FIELDS = [
  {key:'constructionCost', group:'costs', kind:'usd', label:'All-in development cost per unit ($)', short:'All-in cost per unit', ...fromModel('constructionCost'),
    start:raw=>stateDefaults(raw).constructionCost, source:'borrowed from a Minneapolis budget', also:['development cost','cost per unit','cost per home','total development cost']},
  {key:'baselineFee', group:'costs', kind:'usd', label:'All development fees per unit ($)', short:'Development fee', ...fromModel('baselineFee'),
    source:'the challenge’s standard test, not a local figure', also:['development fee','impact fee','fee','fees','fee per unit']},
  {key:'parkingCost', group:'costs', kind:'usd', label:'Parking stall cost ($)', short:'Parking stall cost', ...fromModel('parkingCost'),
    source:'2024 Minneapolis study', also:['cost per parking space','parking space cost','stall cost']},
  {key:'aduEligibleShare', group:'rules', kind:'share', label:'Homes newly allowed for ADUs (%)', short:'Homes newly allowed ADUs', ...fromModel('aduEligibleShare'),
    source:'our assumption', also:['adu eligible','adu share','homes newly allowed adus']},
  {key:'middleEligibleShare', group:'rules', kind:'share', label:'Lots newly allowed for 2–6 homes (%)', short:'Lots newly allowed 2–6 homes', ...fromModel('middleEligibleShare'),
    source:'our assumption', also:['middle eligible','lots newly allowed for 2 to 6 homes','missing middle share']},
  {key:'parkingAffectedShare', group:'rules', kind:'share', label:'New homes facing binding parking rules (%)', short:'Homes facing parking rules', ...fromModel('parkingAffectedShare'),
    source:'our assumption', also:['parking affected','parking share']},
  {key:'todUnitsPerStop', group:'rules', kind:'number', label:'Extra homes allowed per transit station', short:'Extra homes per station', ...fromModel('todUnitsPerStop'),
    source:'our illustration', also:['homes per station','units per stop','units per station']},
  {key:'requiredParking', group:'rules', kind:'number', label:'Parking spaces required per new home', short:'Required parking spaces', ...fromModel('requiredParking'),
    source:'hypothetical minimum informed by historical Saint Paul rules', also:['spaces per unit','spaces per home','required spaces']},
  {key:'annualPermits', group:'baseline', kind:'whole', label:'2025 units authorized by permit', short:'Annual permits', ...observationLimits.annualPermits,
    start:raw=>latest(raw).total, source:'Census, 2025', also:['permits','building permits','annual building permits']},
  {key:'singleFamilyStock', group:'baseline', kind:'whole', label:'Existing single-family homes', short:'Single-family homes', ...observationLimits.singleFamilyStock,
    start:raw=>raw.singleFamilyStock.value, source:'Census survey, 2025', also:['single family homes','single family stock']},
  {key:'majorTransitStops', group:'baseline', kind:'whole', label:'Qualifying transit stations', short:'Transit stations', ...observationLimits.majorTransitStops,
    start:raw=>raw.transit.majorTransitStops, source:'federal transit list, 2025', also:['transit stops','stations','transit stations','major transit stations']},
  {key:'medianHomeValue', group:'baseline', kind:'usd', label:'Median home value ($)', short:'Median home value', ...observationLimits.medianHomeValue,
    start:raw=>raw.market.medianHomeValue, source:'Census survey, 2025', also:['home value','home price']},
  {key:'medianRent', group:'baseline', kind:'usd', label:'Median gross rent per month ($)', short:'Median monthly rent', ...observationLimits.medianRent,
    start:raw=>raw.market.medianGrossRent, source:'Census survey, 2025', also:['median gross rent','rent','monthly rent']},
  {key:'vacancyRate', group:'baseline', kind:'share', label:'All vacant units, including seasonal (%)', short:'Vacancy rate', ...observationLimits.vacancyRate,
    start:raw=>raw.market.vacancyRate, source:'2025 Census survey including seasonal homes', also:['vacancy']}
];
const GROUPS = [
  ['costs','Local costs and fees'],
  ['rules','What local rules allow today'],
  ['baseline','State baseline and market']
];
const field = new Map(FIELDS.map(f=>[f.key,f]));
const normal = s => String(s).trim().toLowerCase().replace(/[\s_-]/g,'');
const names = new Map(FIELDS.flatMap(f=>[f.key,f.label,f.short,...f.also].map(name=>[normal(name),f.key])));
const modelOnly = new Set(PARAMETERS.filter(p=>!field.has(p.key)).map(p=>normal(p.key)));

function editable(f,value) {
  // Preserve the stored value on focus and blur, including off-grid imported amounts.
  return f.kind==='share' ? String(+(100*value).toPrecision(15)) : value.toLocaleString('en-US',{maximumFractionDigits:20});
}
function show(f,value) {
  if (value && Math.abs(value)<1e-12) return f.kind==='share'?String(value*100)+'%':(f.kind==='usd'?'$':'')+String(value);
  return (f.kind==='usd'?'$':'')+editable(f,value)+(f.kind==='share'?'%':'');
}

// A typed share uses the percent sign printed beside the field. A file must specify
// percent explicitly, or supply a fraction strictly below one. Reject stray units.
function readValue(f,input,manual=false) {
  if (typeof input!=='number' && typeof input!=='string') return {reason:'Enter a single number.'};
  let text=String(input).trim();
  const pct=text.endsWith('%');
  if (pct) text=text.slice(0,-1).trim();
  if (f.kind==='usd') text=text.replace(/^(?:US)?\$\s*/i,'').replace(/\s*USD$/i,'');
  if (!/^-?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text))
    return {reason:'Use a number with the units shown.'};
  let value=Number(text.replaceAll(',',''));
  if (!Number.isFinite(value)) return {reason:'Use a finite number.'};
  if (f.kind==='share') {
    if (!manual && !pct && value>=1) return {reason:'Give a fraction below 1 or include a % sign, such as 1% or 100%.'};
    if (pct || manual) value/=100;
  } else if (pct) return {reason:'Use a number without a percent sign.'};
  if (value<f.min || value>f.max) return {reason:`Enter a number from ${show(f,f.min)} to ${show(f,f.max)}.`};
  if (f.kind==='whole' && !Number.isSafeInteger(value)) return {reason:'Enter a whole number.'};
  return {value};
}

function editDistance(a,b) {
  let row=Array.from({length:b.length+1},(_,i)=>i);
  for (let i=1;i<=a.length;i++) {
    const next=[i];
    for (let j=1;j<=b.length;j++) next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));
    row=next;
  }
  return row[b.length];
}
function unknownReason(name) {
  const key=normal(name);
  if (modelOnly.has(key)) return 'This is a builder or timing assumption, not a local record. Change it under All 26 Underlying Assumptions.';
  const near=FIELDS.find(f=>key.length>4 && editDistance(key,normal(f.key))<=2);
  return near ? `We don’t recognize this name. Did you mean ${near.key}?` : 'We don’t recognize this name.';
}

function splitCells(text) {
  const lines=text.split('\n').filter(r=>r.trim()&&!r.trimStart().startsWith('#'));
  const sep=lines[0]?.includes('\t')?'\t':',';
  const rows=[];
  for(const line of lines) {
    const row=[];
    let cell='',quoted=false,closed=false;
    for (let i=0;i<line.length;i++) {
      const c=line[i];
      if (quoted) {
        if (c!=='"') cell+=c;
        else if (line[i+1]==='"') {cell+='"';i++;}
        else {quoted=false;closed=true;}
      } else if (c===sep) {row.push(cell.trim());cell='';closed=false;}
      else if (closed && c.trim()) return null;
      else if (c==='"') {
        if(cell.trim()) return null;
        quoted=true;cell='';
      } else cell+=c;
    }
    if (quoted) return null;
    row.push(cell.trim());
    rows.push(row);
  }
  return rows;
}

function pairsFromRows(rows) {
  const [first,second]=rows, keys=first.map(normal);
  const bad={error:'Use exactly two columns named key and value, or one row of names and one row of values. Quote amounts containing commas.'};
  if (['key','field','input','name','item'].includes(keys[0])) {
    const template=keys.join(',')==='key,value,whatitmeans,startingvalue';
    const note=keys.join(',')==='key,value,note';
    const labeled=keys.join(',')==='key,value,state';
    if (keys.join(',')!=='key,value' && !template && !note && !labeled) return bad;
    if (!second || rows.slice(1).some(r=>r.length!==first.length)) return bad;
    // An unquoted comma can turn 50,000 into a valid fee of 50 and a
    // discarded note of 000. Never commit the first half of a number.
    if ((note||template) && rows.slice(1).some(r=>r[1] && /^\d{1,3}(?!\d)/.test(r[2])))
      return {error:'A note looks like part of a number. Use 50000 or "50,000" for an amount, a period for decimals and words at the start of a note.'};
    const pairs=rows.slice(1).map(r=>r.slice(0,2));
    if (labeled) {
      const labels=new Set(rows.slice(1).map(r=>r[2].toUpperCase()));
      if (labels.size!==1 || !second[2]) return {error:'Each row must name the same state.'};
      pairs.push(['state',second[2]]);
    }
    return {format:'rows',pairs,template};
  }
  if (second && keys.every(k=>k==='state'||names.has(k))) {
    if (rows.length!==2 || second.length!==first.length) return bad;
    return {format:'columns',pairs:first.map((name,i)=>[name,second[i]])};
  }
  return rows.every(r=>r.length===2)?{format:'rows',pairs:rows}:bad;
}
// JSON.parse keeps only the last of two identical names, so read the outer names from the text itself.
function jsonNames(source) {
  const found=[];
  let depth=0;
  for (const [token,text,colon] of source.matchAll(/("[^"\\]*(?:\\.[^"\\]*)*")(\s*:)?|[{}[\]]/g)) {
    if (token==='{'||token==='[') depth++;
    else if (token==='}'||token===']') depth--;
    else if (depth===1 && colon) found.push(JSON.parse(text));
  }
  return found;
}

// One import describes one state. Return a plain reason when its labels can't settle which one.
function stateProblem(labels,count=labels.length) {
  const fix='Keep one state per import, with a single state label such as MN.';
  if (count>1) {
    const seen=labels.map(l=>typeof l==='string' && l.trim() ? `“${l.trim().slice(0,40)}”` : 'a blank');
    return `This data has more than one state label${seen.length>1?` (${list(seen.slice(0,5))})`:''}, so we can’t tell which state the numbers belong to. ${fix}`;
  }
  if (!count) return '';
  if (typeof labels[0]!=='string') return 'The state in this data must be written as text, such as "state": "MN". Correct it or delete it, then apply again.';
  return labels[0].trim() ? '' : 'The state label in this data is blank. Fill it in or delete it, then apply again.';
}

/** Validate the entire import before returning a patch. The caller also checks the
 * selected state and commits once through store.setStateOverrides for joint limits. */
export function parseLocalDataText(text) {
  const fail=error=>({patch:{},applied:[],blank:[],stateHint:null,error});
  if (typeof text!=='string'||text.length>1e6) return fail('Use a single CSV or JSON file at most 1 MB in size.');
  const source=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
  if (!source) return fail('Paste some rows or choose a file.');
  let found;
  if (/^[{[]/.test(source)) {
    let data;
    try {data=JSON.parse(source);}
    catch {return fail('Check JSON quotes, commas and brackets.');}
    if (Array.isArray(data)) return fail('Use one JSON object, such as {"constructionCost":580000}.');
    const outer=jsonNames(source);
    if (new Set(outer).size!==outer.length) return fail('A name appears twice. Keep one value per input.');
    found={format:'json',pairs:Object.entries(data)};
  } else {
    const rows=splitCells(source);
    if (!rows) return fail('Check quotation marks and keep each value on a single line.');
    if (!rows.length) return fail('Add at least one input below the comments.');
    found=pairsFromRows(rows);
    if (found.error) return fail(found.error);
  }
  const labels=found.pairs.filter(([name])=>normal(name)==='state').map(([,label])=>label);
  const problem=stateProblem(labels);
  if (problem) return fail(problem);
  const result={format:found.format,patch:{},applied:[],blank:[],stateHint:labels[0]?.trim()??null,error:null};
  const seen=new Set();
  for (const [name,raw] of found.pairs) {
    if (normal(name)==='state') continue;
    const key=names.get(normal(name)), label=String(name).slice(0,60)||'(no name)';
    if (!key) return fail(`${label} — ${unknownReason(label)}`);
    if (seen.has(key)) return fail(`${key} appears twice. Keep one value for it.`);
    seen.add(key);
    if (found.template && raw==='') {result.blank.push(key);continue;}
    const f=field.get(key), {value,reason}=readValue(f,raw);
    if (reason) return fail(`${label} — ${reason}`);
    result.patch[key]=value;
    result.applied.push({key,label:f.short,value,display:show(f,value)});
  }
  return result.applied.length ? result : fail('Add at least one value before applying the file.');
}
const csvCell = s => /[",\n]/.test(s) ? '"'+String(s).replaceAll('"','""')+'"' : String(s);
function templateCsv(raw) {
  return [
    `# Local numbers for ${raw.name}. Fill in the value column and leave the rest blank.`,
    '# Percents can be written as 60% or 0.6. Lines that start with # are skipped.',
    'key,value,what it means,starting value',
    `state,${raw.id},Two-letter state code,`,
    ...FIELDS.map(f=>[f.key,'',f.label,show(f,f.start(raw))+' ('+f.source+')'].map(csvCell).join(','))
  ].join('\n')+'\n';
}

// Research leads from housing_reform_reference/policy_events.csv (2026-11-10).
// Preserve the instrument identifiers without asserting present legal effect.
const LAWS = {
  AZ:{adu:'HB 2720, HB 2928',middle:'HB 2721'},
  CA:{adu:'AB 68, AB 976, SB 543',middle:'SB 9, SB 450',parking:'AB 2097'},
  CO:{adu:'HB24-1152',parking:'HB24-1304'}, CT:{parking:'PA 25-1, PA 26-129'},
  IL:{parking:'PA 104-0457'}, IA:{adu:'SF 592'},
  ME:{adu:'LD 2003, LD 1706, LD 2173',middle:'LD 2003, LD 1706, LD 2173',parking:'LD 427, LD 2173'},
  MA:{adu:'Chapter 150 of 2024'}, MT:{adu:'SB 528',middle:'SB 323'},
  NH:{parking:'SB 284, Chapter 329 of 2026'}, NC:{adu:'S.L. 2026-59',parking:'S.L. 2026-39'},
  OR:{adu:'HB 2001 of 2019',middle:'HB 2001, HB 2138',parking:'State land-use rules, division 12'},
  TX:{parking:'SB 15, SB 840'}, VT:{middle:'Act 47'},
  WA:{adu:'HB 1337',middle:'HB 1110, HB 2321',parking:'SB 5184'}
};
const LOCAL_LAWS={MN:'Minneapolis and Saint Paul',AK:'Anchorage',MD:'Montgomery County',NY:'Buffalo',NC:'Raleigh',VA:'Fairfax County'};
const TRANSIT_LAWS={CA:'SB 79', CO:'HB24-1313', MA:'Section 3A of the Zoning Act', WA:'HB 1491'};
const STATION_NOTES={
  MN:'Removing seven commuter rail records and matching sites again gives 48. Target Field shares a light rail address. This tests one coverage change.',
  NE:'Omaha filed 27 platforms as ordinary bus. Check whether the proposed law would count them.',
  AR:'Check Little Rock streetcar boarding sites separately.',
  LA:'Check New Orleans streetcar boarding sites separately.',
  NV:'Check private monorail sites and the service on bus corridors separately.',
  WA:'Check how agencies classify RapidRide stops before defining a corridor.'
};
/* ---------- Reform copy ---------- */
const REFORMS = {
  adu:{color:'#1b6d6c', label:'Backyard homes (ADUs)', short:'backyard homes', line:'Let homeowners add one small home on a single-family lot.',
    param:'aduUptake', slider:'Newly allowed homes that add one (5 years)'},
  middle:{color:'#2c5aa0', label:'Allow 2–6 homes on a lot', short:'2–6 homes on a lot', line:'Let a single-family lot be rebuilt with two to six homes.',
    param:'middleUptake', slider:'Newly allowed lots rebuilt (5 years)'},
  tod:{color:'#7a4b9e', label:'Transit-area homes', short:'transit-area homes', line:'Allow taller or denser housing within a half mile of rail and rapid-bus stations.',
    param:'todUnitsPerStop', slider:'Extra homes allowed per station'},
  parking:{color:'#b5651d', label:'Remove parking minimums', short:'parking minimums', line:'Let builders decide how many parking spaces to provide.',
    param:'parkingAffectedShare', slider:'New homes facing a binding parking rule'},
  fees:{color:'#9b3d4c', label:'Cut development fees', short:'development fees', line:'Lower the planning, review and impact fees charged on each new home.',
    param:'feeReductionShare', slider:'Share of fees cut'}
};
const reading=(key,value)=>field.has(key)?show(field.get(key),value):plain(100*value,4)+'%';

/* ---------- Shared settings that differ from where they start ---------- */
const SETTING_NAMES = {
  aduEligibleShare:'homes newly allowed a backyard home', aduUptake:'backyard-home uptake', aduNonBpsShare:'backyard homes outside federal permit counts',
  middleEligibleShare:'lots newly allowed 2–6 homes', middleUptake:'2–6-home rebuild uptake', middleUnits:'homes per 2–6-home project',
  todUnitsPerStop:'extra homes allowed per station', todUptake:'station-area uptake', todOverlapShare:'station-area homes shared with other reforms',
  parkingAffectedShare:'new homes facing binding parking rules', requiredParking:'required parking spaces per home',
  voluntaryParking:'parking spaces builders would keep', parkingCost:'cost per parking space',
  baselineFee:'development fee before reform', feeReductionShare:'share of fees cut', costElasticity:'builder response to cost savings',
  constructionCost:'construction cost per home', capacityCap:'annual limit on extra building', lagYears:'wait before new permits',
  responseScale:'builder response', displacement:'permits shifted from other projects', annualGrowth:'yearly growth in the current pace',
  marketFactor:'overall market strength', rentHurdle:'required rental yield', valueWeight:'weight on home values', trendWeight:'weight on past price growth'
};
function settingText(p,value) {
  if (p.unit==='percent') return plain(100*value,4)+'%';
  if (p.unit.startsWith('USD')) return money(value);
  if (p.unit==='years') return `${plain(value)} year${value===1?'':'s'}`;
  if (p.unit==='multiplier') return plain(value)+'×';
  return value.toLocaleString('en-US',{maximumFractionDigits:2});
}
// Every switch, pace or shared parameter in use that isn't at its start. Local numbers are listed separately.
function sharedChanges(ev) {
  const start=stateDefaults(ev.rawState), off=ORDER.filter(k=>!ev.inputs[k]);
  return [
    ...(off.length?[`reform${off.length>1?'s':''} switched off: ${off.map(k=>REFORMS[k].label).join(', ')}`]:[]),
    ...(ev.inputs.baselineMethod===DEFAULTS.baselineMethod?[]:['starting pace is the 3-year average, 2023–25 (starts with the 2025 pace)']),
    ...PARAMETERS.filter(p=>!ev.userSuppliedKeys.has(p.key) && Math.abs(ev.inputs[p.key]-start[p.key])>1e-9)
      .map(p=>`${SETTING_NAMES[p.key]??p.label} ${settingText(p,ev.inputs[p.key])} (starts at ${settingText(p,start[p.key])})`)
  ];
}

/* ---------- Figures derived from one evaluation ---------- */
const enabled = ev => ORDER.filter(k=>ev.inputs[k]);
const rate = ev => ev.pkg.baseline ? ev.pkg.difference/ev.pkg.baseline : 0;
const rerun = (ev,patch) => runScenario(ev.state,{...ev.pkg.inputs,...patch}).difference;
const baselineOn = (ev,baselineMethod) => runScenario(ev.state,{...ev.pkg.inputs,baselineMethod}).baseline;
const fasterIsPinned = ev => ev.faster.accounting.capForegone>0 && ev.baselinePace.accounting.capForegone>0 && Math.abs(ev.faster.difference-ev.baselinePace.difference)<1e-7;
const capBinds = ev => ev.pkg.accounting.capForegone>0;
function gapSentence(ev) {
  if (enabled(ev).length<2) return '';
  const gap=ev.pkg.difference-ev.allFiveSum;
  if (Math.abs(gap)<1e-8) return 'The combined change matches the sum of the selected reforms run separately.';
  return `The combined change is ${fmt(Math.abs(gap),2)} units ${gap<0?'below':'above'} the sum of the selected reforms run separately.`;
}
function verdict(ev,strong=s=>s) {
  const count=enabled(ev).length, n=ev.state.name, base=fmt(ev.pkg.baseline);
  if (!count) return `No reforms are on. ${n} stays at the five-year baseline of ${strong(base)} ${SCOPE}.`;
  const d=ev.pkg.difference;
  if (!d) return `The selected reforms leave ${n} at ${strong(base)} ${SCOPE}, unchanged from the baseline.`;
  return `${n} could authorize ${strong((d<0?fmt(-d):signed(d))+' '+(d<0?'fewer':'more'))} private housing units by permit over five years, ${percent(Math.abs(rate(ev)))} ${d<0?'below':'above'} the ${base} baseline.`;
}
function capExplanation(ev) {
  return `Extra requests above ${plain(100*ev.inputs.capacityCap,4)}% of each year’s baseline drop out to reflect limits on crews, financing and infrastructure.`;
}
function limitText(ev) {
  if (!capBinds(ev)) return '';
  const lost=ev.pkg.accounting.capForegone;
  return `${capExplanation(ev)} This removes ${fmt(lost,2)} units over five years before crowd-out.${fasterIsPinned(ev)?' Faster and Baseline response both reach the same result.':''}`;
}

// The allocation and the added-last test answer different questions. Derive the
// former from the recorded trace and the latter by rerunning each omission.
const suffix={adu:'Adu',middle:'Middle',tod:'Tod',parking:'Parking',fees:'Fees'};
function detail(ev) {
  const trace=traceScenario(ev.state,ev.pkg.inputs), keys=enabled(ev);
  const added=Object.fromEntries(keys.map(k=>[k,ev.pkg.difference-rerun(ev,{[k]:false})]));
  const allocation=Object.fromEntries(keys.map(k=>[k,trace.totals['delivered'+suffix[k]]]));
  const active=keys.filter(k=>allocation[k]>0).sort((a,b)=>allocation[b]-allocation[a]);
  return {trace,added,allocation,active};
}
function driverCards(ev,d) {
  const {active,added,allocation,trace}=d, i=ev.inputs, m=trace.mechanisms, t=trace.totals;
  if (!active.length) {
    const reason=!enabled(ev).length?'No reforms are on. Turn one on below to see its contribution.':
      !m.activeYears?'The delay uses all five years.':!i.responseScale?'Builder response is set to zero.':
      !i.capacityCap?'The annual limit allows no extra units.':i.tod&&!ev.state.transit.majorTransitStops&&enabled(ev).length===1?
      'Transit is the only reform on. This scenario has zero qualifying sites.':
      'No active reform generates a request here. Check eligibility, savings and uptake below.';
    return `<p class="sv-empty">${reason}</p>`;
  }
  const why={
    adu:`${fmt(m.remainingAduPool)} eligible homes remain after shared lots. The adjusted uptake is ${percent(m.aduRate,3)}.`,
    middle:`${fmt(m.middleSites)} modeled rebuilds × ${plain(i.middleUnits)} homes per project before the annual limit.`,
    tod:`${fmt(trace.observations.majorTransitStops)} sites × ${fmt(i.todUnitsPerStop,2)} additional rights. ${percent(m.todRate,2)} used before overlap.`,
    parking:`${percent(i.parkingAffectedShare,1)} of baseline production could save ${money(m.effectiveParkingSavingPerUnit)} per unit on parking.`,
    fees:`The cut saves ${money(m.feeSavingPerUnit)} per unit, ${percent(m.feeSavingFraction)} of the ${money(i.constructionCost)} budget.`
  };
  const tie=(a,b)=>Math.abs(a-b)<=1e-10*Math.max(a,b);
  const shown=active.slice(0,2), tied=active.filter(k=>tie(allocation[k],allocation[shown.at(-1)]));
  const notes=[];
  if (tied.length>1) notes.push(`Tied at ${fmt(allocation[tied[0]],2)} gross units — ${list(tied.map(k=>REFORMS[k].short))}.`);
  if (!t.difference) notes.push('The offset cancels all additional units.');
  if (t.difference<0) notes.push('The assumed loss of other approvals exceeds gross additions.');
  if (capBinds(ev)) notes.push('The annual limit reduces requests across all contributing reforms.');
  return `<div class="sv-driver-grid">${shown.map(k=>`<article style="--c:${REFORMS[k].color}">
    <div><h4>${REFORMS[k].label}</h4><b>${fmt(allocation[k])} gross units</b></div>
    <p>${why[k]}</p><div class="sv-driver-numbers"><span>Alone <b>${signed(ev.singles[k].difference)}</b></span>
    <span>Added last <b>${signed(added[k])}</b></span></div></article>`).join('')}</div>
    <p class="sv-note">${notes.join(' ')} Gross counts already reflect annual limits. “Added last” compares this package with the same package minus that reform. Both comparisons subtract the assumed shift from other projects.</p>`;
}
function paceText(ev) {
  const own=ev.userSuppliedKeys.has('annualPermits');
  const pace=ev.inputs.baselineMethod==='latest-year' ? (own?'your annual permit number':'the 2025 permit pace') : 'the 2023–25 average'+(own?', using your number for 2025':'');
  return pace;
}
function transitTests(ev) {
  return [100,500,1000].map(homes=>{
    const r=runScenario(ev.state,{...ev.singles.tod.inputs,todUnitsPerStop:homes});
    return {homes,difference:r.difference,limited:r.accounting.capForegone>0};
  });
}

/* ---------- Example data: clearly labeled test values, never presented as records ---------- */
function exampleRows(raw,minnesota) {
  const cost=stateDefaults(raw).constructionCost, id=raw.id;
  const priceRatio=raw.market.medianHomeValue/minnesota.market.medianHomeValue;
  if (id==='MN') return [['majorTransitStops',48,'Test excluding seven commuter rail records and rematching sites'],['baselineFee',30000,'Sample test fee (not agency data)']];
  const rows=[['constructionCost',id==='CA' ? 600000 : Math.round(cost*Math.min(1.9,Math.max(1.05,priceRatio))/10000)*10000,'Sample test cost (not agency data)']];
  if (id==='NE') rows.push(['majorTransitStops',27,'Omaha platforms reported as ordinary bus']);
  else rows.push(['baselineFee',priceRatio>1.2?40000:20000,'Sample test fee (not agency data)']);
  if (id==='NH') rows.push(['requiredParking',1,'Illustrative minimum']);
  if (LAWS[id]?.adu) rows.push(['aduEligibleShare','20%','Test a smaller remaining share']);
  return rows;
}
function exampleCsv(raw,minnesota) {
  return [`# Illustrative example for ${raw.name}. These are test values, not agency data.`,'key,value,note',`state,${raw.id},`,
    ...exampleRows(raw,minnesota).map(r=>r.map(csvCell).join(','))].join('\n')+'\n';
}

/* ---------- Markup ---------- */
const badge = (text,kind='local') => `<span class="sv-badge sv-badge-${kind}">${text}</span>`;
const stageHelp={
  baseline:'Five years at the chosen annual pace, with market strength and growth applied identically in both paths.',
  requestedGross:'Additional housing units requested after timing, feasibility, shared sites and limits on fee and parking savings.',
  capForegone:'Requests that exceed the annual limit drop out of the scenario. They are not queued for later years.',
  gross:'These are the extra units authorized after the annual limit, before subtracting other approvals lost.',
  displaced:'Projects elsewhere may lose approvals. The model limits that deduction to the baseline each year.',
  difference:'Gross additions minus approvals lost elsewhere. This change can be negative under a high substitution assumption.'
};
const info = (key,tooltips,label='') => {
  const help=stageHelp[key]??tooltips[key];
  const title=label?`How is ${label.toLowerCase()} calculated?`:`Why this starting value for ${settings.get(key)?.label}?`;
  return help?`<button type="button" class="sv-info" data-tip="${key}" aria-label="${esc(title)}" aria-description="${esc(help)}">ⓘ</button>`:'';
};
const jump = (target,text) => `<button type="button" class="sv-link" data-jump="${target}">${text}</button>`;
const slot = (name,tag='div',cls='') => `<${tag} data-slot="${name}"${cls?` class="${cls}"`:''}></${tag}>`;

function skeleton(states,tooltips) {
  return `
<div class="sv-toolbar">
<header class="sv-header">
  <div class="sv-header-left"><button type="button" class="sv-button" data-act="back">← Back to National View</button></div>
  <div class="sv-header-center">
    <label class="sv-hidden" for="sv-state">State</label>
    <select id="sv-state" name="state">${states.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select>
    ${slot('pill','span','sv-pill-row')}
  </div>
  <div class="sv-header-right">
    <button type="button" class="sv-button" data-act="reset">Reset</button>
    <span class="sv-scope">Private units authorized by permit · 2027–31</span>
  </div>
</header>
<div class="sv-toast" hidden>
  <span role="status" aria-live="polite"></span>
  <button type="button" data-act="undo" hidden>Undo</button>
  <button type="button" data-act="dismiss" aria-label="Dismiss message">×</button>
</div>
</div>
<div class="sv-screen">
  <p class="sv-problem" role="alert" hidden></p>
  <div class="sv-start">
    <button type="button" class="sv-button sv-tour" data-act="tour">Click here for state view tour</button>
    <nav class="sv-nav" aria-label="On this page">
      ${[['changes','State outlook'],['math','How it works'],['evidence','Evidence and limits'],['custom','Try your data'],['next','What to collect']].map(([id,text],i)=>
        `<button type="button" data-jump="#sv-sec-${id}"><span>${i+1}</span>${text}</button>`).join('')}
    </nav>
  </div>

  <section id="sv-sec-changes" aria-labelledby="sv-h-changes">
    <h2 id="sv-h-changes" tabindex="-1">Five-year outlook for ${slot('name-changes','span')} <span class="sv-period">2027–31</span></h2>
    <div class="sv-card sv-hero" id="sv-hero">
      <div class="sv-hero-main">${slot('verdict','p','sv-verdict')}${slot('limit')}</div>
      ${slot('totals','div','sv-totals')}
      <div class="sv-choice">
        <h3 id="sv-response-title">If builders respond faster or slower</h3>
        <div class="sv-options" role="group" aria-labelledby="sv-response-title">
          ${RESPONSES.map(([id,text,n])=>`<button type="button" data-response="${id}"><b>${text} (${n}×)</b>${slot('response-'+id,'span')}</button>`).join('')}
        </div>
        ${slot('range','p','sv-note')}
      </div>
      <div class="sv-choice">
        <h3 id="sv-pace-title">Starting pace</h3>
        <div class="sv-options" role="group" aria-labelledby="sv-pace-title">
          <button type="button" data-method="latest-year"><b>Use 2025 permit pace</b>${slot('pace-latest','span')}</button>
          <button type="button" data-method="mean-last-three"><b>Use 3-year average (2023–25)</b>${slot('pace-mean','span')}</button>
        </div>
        ${slot('pace-note','p','sv-note')}
      </div>
    </div>
    <section class="sv-card sv-drivers" id="sv-drivers" aria-labelledby="sv-driver-title">
      <div class="sv-card-head"><h3 id="sv-driver-title">What drives the package?</h3>
        <p>Gross units are counted before subtracting permits that might shift from other projects.</p></div>
      ${slot('drivers')}
    </section>
  </section>
  <section id="sv-sec-math" aria-labelledby="sv-h-math">
    <h2 id="sv-h-math" tabindex="-1">How these numbers were built</h2>
    <div class="sv-card" id="sv-calculation">
      ${slot('stages')}
      <details class="sv-details"><summary>See the calculation by reform and year</summary>${slot('trace')}</details>
    </div>
    <div class="sv-card" id="sv-reforms">
      <div class="sv-card-head"><h3>Each reform on its own</h3>
        <p>Switches and sliders update both views nationwide. User-supplied values stay local. Added last compares the package with and without each enabled reform. The bars show each reform alone, even when it is off.</p></div>
      <div class="sv-reform-list">${ORDER.map(k=>{
        const r=REFORMS[k];
        return `<article class="sv-reform" data-policy="${k}" style="--c:${r.color}">
          <div class="sv-reform-what">
            <label class="sv-switch"><input type="checkbox" role="switch" data-toggle="${k}"><span class="sv-track" aria-hidden="true"></span><b>${r.label}</b></label>
            <p>${r.line}</p>
          </div>
          <div class="sv-lever">
            <div><span><label for="sv-p-${r.param}">${r.slider}</label>${info(r.param,tooltips)}</span><output for="sv-p-${r.param}" data-reading="${r.param}"></output></div>
            <input id="sv-p-${r.param}" type="range" min="${settings.get(r.param).min}" max="${settings.get(r.param).max}" step="${settings.get(r.param).step}" data-param="${r.param}">
          </div>
          <div class="sv-result">${slot('result-'+k)}</div>
          ${k==='middle'||k==='tod'?slot('note-'+k,'div','sv-reform-note'):''}
        </article>`;}).join('')}</div>
      <details class="sv-details"><summary>Why combined policies can differ from adding them up</summary>${slot('combined','div','sv-combined')}</details>
    </div>
  </section>

  <section id="sv-sec-evidence" aria-labelledby="sv-h-evidence">
    <h2 id="sv-h-evidence" tabindex="-1">Data quality and key limits in ${slot('name-evidence','span')}</h2>
    <div id="sv-evidence-summary">${slot('uncertainty')}</div>
    <div class="sv-cards" id="sv-cards">
      ${['permits','homes','cost','transit','laws','census'].map(c=>slot('card-'+c,'article','sv-card')).join('')}
    </div>
  </section>

  <section id="sv-sec-custom" aria-labelledby="sv-h-custom">
    <h2 id="sv-h-custom" tabindex="-1">Try your own state data</h2>
    <div class="sv-card" id="sv-custom">
      <p class="sv-lead">Values apply only to ${slot('name-custom','span')} and stay on this device. Enter shares as percentages here. Press Enter or leave a field to apply. Clear a field to restore the shared setting or source value.</p>
      ${slot('overrides','div','sv-overrides')}
      <div class="sv-tabs" role="tablist" aria-label="How to add local data">
        <button type="button" role="tab" id="sv-tab-manual" aria-selected="true">Enter numbers directly</button>
        <button type="button" role="tab" id="sv-tab-file" aria-selected="false" tabindex="-1">Paste or upload CSV / JSON</button>
      </div>
      <div role="tabpanel" id="sv-panel-manual" aria-labelledby="sv-tab-manual">
        <form class="sv-manual" novalidate aria-label="Local numbers">
          ${GROUPS.map(([group,title])=>`<fieldset><legend>${title}</legend>${FIELDS.filter(f=>f.group===group).map(f=>`
            <div class="sv-field" data-field="${f.key}">
              <label for="sv-f-${f.key}">${f.label}</label>
              <div class="sv-entry"><input id="sv-f-${f.key}" name="${f.key}" type="text" inputmode="decimal" autocomplete="off" placeholder="Enter yours" aria-describedby="sv-d-${f.key}">
                <span>${badge('User-supplied')}<button type="button" data-clear="${f.key}" aria-label="Clear ${esc(f.short)}">×</button></span></div>
              <p class="sv-default" id="sv-d-${f.key}"></p>
              <p class="sv-error" id="sv-e-${f.key}" hidden></p>
            </div>`).join('')}</fieldset>`).join('')}
        </form>
      </div>
      <div role="tabpanel" id="sv-panel-file" aria-labelledby="sv-tab-file" hidden>
        <div class="sv-file">
          <div class="sv-file-entry">
            <label for="sv-paste">Paste rows of CSV or one JSON object</label>
            <p class="sv-default" id="sv-paste-hint">Use the template, two spreadsheet columns, or a flat JSON object such as <code>{"constructionCost":580000}</code>. For CSV amounts, write <code>50000</code> or <code>"50,000"</code>. In files use <code>0.6</code> or <code>60%</code> for shares. Write <code>100%</code> explicitly. A duplicate or invalid entry rejects the whole import. Leave unused template values blank.</p>
            <textarea id="sv-paste" rows="9" spellcheck="false" autocapitalize="none" autocomplete="off" aria-describedby="sv-paste-hint"></textarea>
            <div class="sv-actions">
              <button type="button" class="sv-button sv-primary" data-act="apply">Apply pasted data</button>
              <label class="sv-button sv-upload">Upload a file<input type="file" accept=".csv,.json,.txt"></label>
              <button type="button" class="sv-button" data-act="example">Try an illustrative example</button>
              <button type="button" class="sv-button" data-act="copy-template">Copy template CSV</button>
              <button type="button" class="sv-button" data-act="download-template">Download template CSV</button>
            </div>
          </div>
          <div class="sv-feedback" role="status" aria-live="polite">${slot('feedback')}</div>
        </div>
      </div>
    </div>
  </section>

  <section id="sv-sec-next" aria-labelledby="sv-h-next">
    <h2 id="sv-h-next" tabindex="-1">Local records that would improve this estimate for ${slot('name-next','span')}</h2>
    <div class="sv-card" id="sv-next">
      <p class="sv-lead" id="sv-priorities">Check these five records with local agencies. Match the project type, geography and effective date before using a number.</p>
      ${slot('datasets','ol','sv-datasets')}
      <div class="sv-actions sv-footer-actions">
        <button type="button" class="sv-button sv-primary" data-act="copy-summary">Copy plain-English legislative summary</button>
        <button type="button" class="sv-button sv-primary" data-act="print">Print or save legislative brief</button>
        <button type="button" class="sv-button" data-drawer="uncertainty">Explore Uncertainty &amp; Data Quality</button>
        <button type="button" class="sv-button" data-drawer="assumptions">All 26 Underlying Assumptions</button>
      </div>
      <div class="sv-manual-copy" hidden><label for="sv-copy-text">Your browser blocked copying. Select this text and copy it yourself.</label><textarea id="sv-copy-text" rows="8" readonly></textarea></div>
    </div>
  </section>
</div>
<div class="sv-tip" role="tooltip" hidden></div>
${slot('brief','article','sv-brief')}`;
}

function totals(ev) {
  const {baseline,reform}=ev.pkg, top=Math.max(baseline,reform,1);
  return [['Current pace',baseline,'now'],['With reforms',reform,'reform']].map(([text,n,cls])=>
    `<div><span>${text}</span><i class="sv-bar sv-bar-${cls}" style="width:${plain(100*n/top)}%"></i><b>${fmt(n)}</b></div>`).join('')
    +`<p class="sv-note">Counts total permitted units (a duplex counts as two). Actual completions, net housing stock, and rent changes are outside this estimate.</p>`;
}
function range(ev) {
  const other=[.5,1,1.5].includes(ev.inputs.responseScale) ? '' : ` Using ${plain(ev.inputs.responseScale)}× now.`;
  const cap=fasterIsPinned(ev)?`Baseline and Faster reach the same annual building cap. ${capExplanation(ev)} `:'';
  return `${cap}These sensitivity cases vary builder response only; they are scenario tests, not statistical forecasts.${other}`;
}
function paceNote(ev) {
  const i=ev.inputs;
  if (i.marketFactor!==1 || i.annualGrowth)
    return `Both paths apply ${plain(i.marketFactor)}× market strength and ${percent(i.annualGrowth)} annual growth from year one.`;
  const delta=latest(ev.state).total/(ev.threeYrBaseline/5)-1;
  return `The latest ${ev.userSuppliedKeys.has('annualPermits')?'local':'Census'} count is ${delta===0?'equal to':percent(Math.abs(delta))+(delta<0?' below':' above')} the three-year average. The selected pace sets the baseline.`;
}
function result(ev,k,top,d) {
  const r=ev.singles[k], on=ev.inputs[k], negative=r.difference<0;
  return `<div class="sv-impact${on?'':' sv-off'}${negative?' sv-loss':''}"><i class="sv-bar" style="width:${100*Math.abs(r.difference)/top}%"></i>
    <p><b>${signed(r.difference)} units</b> <span>alone (${signedPercent(r.difference/r.baseline)})</span></p>
    <span data-sv-marginal="${k}" data-value="${on?d.added[k]:''}">Added last <b>${on?signed(d.added[k]):'— off'}</b></span></div>`;
}
function teardownNote(ev) {
  return `<b>Assumed teardowns · ${fmt(ev.singles.middle.accounting.demolitionProxy)} alone, ${fmt(ev.pkg.accounting.demolitionProxy)} in this package</b>
    One existing home per delivered rebuild. The permit count includes replacements and leaves demolitions separate.`;
}
const zeroStations = ev => `You entered 0 transit stations for ${esc(ev.state.name)} (federal list has ${fmt(ev.rawState.transit.majorTransitStops)}). Clear or raise that number to test this reform.`;
function stationNote(ev) {
  if (ev.state.transit.majorTransitStops) return '';
  if (ev.userSuppliedKeys.has('majorTransitStops')) return `${zeroStations(ev)} ${jump('#sv-f-majorTransitStops','Change the station count')}`;
  return `<b>No qualifying stations on the federal list</b> This slider can’t change the result until ${esc(ev.state.name)} has a station count. ${jump('#sv-f-majorTransitStops','Enter a station count')}`;
}
function combined(ev,d) {
  if (enabled(ev).length<2) return '<p>Enable at least two reforms to compare the package with the sum of the same reforms run separately.</p>';
  const sum=field=>enabled(ev).reduce((n,k)=>n+ev.singles[k].accounting[field],0);
  const {totals:t,mechanisms:m}=d.trace;
  const separateRequests=sum('grossInduced')+sum('capForegone');
  const grossChange=t.requestedGross-separateRequests, capacityChange=sum('capForegone')-t.capForegone;
  const offsetChange=sum('displaced')-t.displaced;
  const row=(label,v,cls='')=>`<div class="${cls}"><dt>${label}</dt><dd>${Math.abs(v)<1e-8?'0':signed(v,2)}</dd></div>`;
  const clipped=ev.pkg.annual.some(y=>y.displaced<y.grossInduced*ev.inputs.displacement);
  return `<div class="sv-combined-grid"><dl>
    ${row('Sum of enabled changes alone',ev.allFiveSum,'sv-total')}
    ${row('Overlap &amp; combined-savings cap',grossChange)}
    ${row('Shared annual building cap',capacityChange)}
    ${row('Change in crowded-out projects',offsetChange)}
    ${row('Combined change',ev.pkg.difference,'sv-total')}
  </dl><div>
    <p>${gapSentence(ev)} All reforms share an annual building cap. ${capBinds(ev)?'The package reaches it.':'The package stays within it.'} A positive change in crowded-out projects means fewer units were lost elsewhere.</p>
    <p>Rebuilding uses ${fmt(m.overlappingSitesRemoved,2)} sites also eligible for a backyard home. We remove ${fmt(m.todOverlapUnits,2)} duplicate transit units.${m.effectiveParkingSavingPerUnit<m.parkingSavingPerUnit?' Combined savings cannot exceed total cost.':''}</p>
    <p>${clipped?'The baseline limits how many units can be lost each year.':'The same substitution rate applies to both paths, so a smaller gross addition also loses fewer units at a positive rate.'} Lower fees or parking costs could make a station project viable. We do not estimate that extra interaction.</p>
  </div></div>`;
}

// Six unit-valued stages. The workflow above each step uses separate site, rate
// and dollar denominators. Only final annual unit flows can be added together.
function stages(ev,d,tips) {
  const {totals:t}=d.trace;
  const cards=[
    ['baseline','Baseline',t.baseline],
    ['requestedGross','Requests after overlap',t.requestedGross],
    ['capForegone','Above annual limits',-t.capForegone],
    ['gross','Gross additions',t.deliveredGross],
    ['displaced','Other units lost',-t.displaced],
    ['difference','Change in approvals',t.difference]
  ];
  return `<div class="sv-stages">${cards.map(([key,title,n])=>`<div><span>${title}${info(key,tips,title)}</span>
    <strong data-sv-number="${key}" data-value="${t[key]??t.deliveredGross}">${key==='difference'?signed(n,2):fmt(n,2)}</strong></div>`).join('')}</div>
    <div class="sv-stage-total"><span>Gross additions less other units lost give the change. Add that change to the baseline.</span>
      <b data-sv-number="reform" data-value="${t.reform}">${fmt(t.reform,2)} units with reforms</b></div>`;
}
function calculation(ev,d,tips) {
  const {mechanisms:m,observations:o,totals:t,annual,marketFeasibility:f}=d.trace, i=ev.inputs;
  const row=(n,title,copy)=>`<li><b>${n}. ${title}</b><p>${copy}</p></li>`;
  const data=enabled(ev).map(k=>`<tr><th scope="row">${REFORMS[k].label}</th><td>${fmt(t['requested'+suffix[k]],2)}</td><td>${fmt(d.allocation[k],2)}</td><td>${signed(ev.singles[k].difference,2)}</td><td>${signed(d.added[k],2)}</td></tr>`).join('');
  return `<ol class="sv-mechanisms">
    ${row(1,'Start from the same production path',`${fmt(o.baselineAnnualMean,2)} units per year from ${paceText(ev)}. Scale by ${plain(i.marketFactor)}× and compound ${percent(i.annualGrowth)} each year, starting in 2027. The ${plain(i.lagYears)}-year delay leaves ${plain(m.activeYears)} active years for reforms only.${info('lagYears',tips)}`)}
    ${row(2,'Estimate new rights',`${fmt(o.stockUnits)} one-unit homes stand in for sites. With current switches, ${fmt(m.aduPool)} may add one accessory dwelling unit (ADU), ${fmt(m.middlePool)} may replace one home with 2–6. ${fmt(o.majorTransitStops)} sites yield ${fmt(m.todCapacity)} extra legal units near transit.${info('todUnitsPerStop',tips)}`)}
    ${row(3,'Test feasibility and timing',`Blend owner value relative to cost (${plain(f.valueToCostRatio,3)}×) and rent after vacancy relative to the yield reference (${plain(f.yieldRatio,3)}×), with ${percent(i.valueWeight)} on values and ${percent(i.trendWeight)} weight on annualized past price growth. The ${plain(f.multiplier,4)}× score scales ${plain(i.responseScale)}× builder response. Zoning uptake also scales by market strength and active time, up to 100%.${info('rentHurdle',tips)}`)}
    ${row(4,'Remove duplicate requests',`${fmt(m.middleSites,2)} rebuilds × ${plain(i.middleUnits)} units get priority. Remove ${fmt(m.overlappingSitesRemoved,2)} shared sites, then use ${percent(m.aduRate,3)} of remaining ADU opportunities. Of ${fmt(m.todBeforeOverlap,2)} transit requests, ${fmt(m.todOverlapUnits,2)} duplicate other zoning requests.${info('todOverlapShare',tips)}`)}
    ${row(5,'Add cost responses',`Fees save ${money(m.feeSavingPerUnit)} per baseline unit. Parking saves ${money(m.effectiveParkingSavingPerUnit)} per affected unit after fee relief, on ${percent(i.parkingAffectedShare)} of production when enabled. Multiply each saving as a share of cost by ${plain(i.costElasticity)} and the adjusted builder response, then apply to that year’s affected units and active fraction.${info('costElasticity',tips)}`)}
    ${row(6,'Apply the annual limit and substitution',`Keep up to ${percent(i.capacityCap)} of each year’s baseline in gross additions, scaling requests proportionally. Excess requests expire. Deduct ${percent(i.displacement)} of delivered additions, limited to each year’s baseline. This represents other permits lost, separate from household displacement and demolition.${info('displacement',tips)}`)}
  </ol>
  ${data?`<div class="sv-scroll"><table><caption>Five-year units by enabled reform</caption>
    <thead><tr><th>Reform</th><th>Requested</th><th>Gross after limit</th><th>Alone</th><th>Added last</th></tr></thead><tbody>${data}</tbody></table></div>
    <p class="sv-note">Only the first two numerical columns add across reforms. Alone and added last each compare two complete scenarios.</p>`:''}
  <div class="sv-scroll"><table><caption>Housing units by year</caption>
    <thead><tr><th>Year</th><th>Active</th><th>Baseline</th><th>Requests</th><th>Limit</th><th>Delivered</th><th>Lost elsewhere</th><th>Change</th></tr></thead>
    <tbody>${annual.map(y=>`<tr><th scope="row">${y.year}</th><td>${percent(y.activeFraction,0)}</td>${['baseline','requestedGross','capacityCeiling','deliveredGross','displaced'].map(k=>`<td>${fmt(y[k],2)}</td>`).join('')}<td>${signed(y.difference,2)}</td></tr>`).join('')}</tbody>
  </table></div><p class="sv-note">Figures round after calculation. Separate response tests give ${signed(ev.slower.difference,2)} at 0.5× and ${signed(ev.faster.difference,2)} at 1.5×.</p>`;
}

const facts = rows => `<dl class="sv-facts">${rows.map(([k,v,mark=''])=>`<div><dt>${k}</dt><dd>${v}${mark}</dd></div>`).join('')}</dl>`;
const caution = text => `<p class="sv-caution"><b>Worth checking:</b> ${text}</p>`;
const own = (ev,key) => ev.userSuppliedKeys.has(key) ? ' '+badge('User-supplied') : '';
const source = (ev,key) => own(ev,key) || (Math.abs(ev.inputs[key]-DEFAULTS[key])>1e-9 ? ' '+badge('Changed setting','plain') : '');

function uncertainty(ev) {
  return `<div class="sv-evidence-line"><p><b>Observed · ${fmt(latest(ev.rawState).total)} units</b>2025 federal permit estimate. Historical baseline tests missed by ${percent(ev.historyMiss)} on average.</p>
    <p><b>Borrowed · ${money(stateDefaults(ev.rawState).constructionCost)} per unit</b>Minneapolis apartment budget with a wage adjustment.${ev.inputs.costPinned?' Your cost replaces it.':''}</p>
    <p><b>Assumed · ${percent(ev.inputs.displacement)} substitution</b>Participation, capacity and new rights remain uncertain. These scenarios do not establish cause and effect.</p></div>`;
}
function permitsCard(ev) {
  const peak=ev.rawState.permits.find(r=>r.total===ev.recentPeakAnnual);
  const busiest=Math.max(...ev.pkg.annual.map(y=>y.reform));
  return `<h3>Permit activity and past errors</h3>${facts([
    ['2025 units in use',fmt(latest(ev.state).total),own(ev,'annualPermits')],
    ['Baseline using the three-year average',fmt(baselineOn(ev,'mean-last-three'))],
    [`Peak year, 2010–25 (${peak.year})`,fmt(peak.total)],
    ['Busiest year with reforms',fmt(busiest)]])}
    <p>The Census Building Permits Survey counts housing units authorized in new private buildings. We tested ${ev.inputs.baselineMethod==='latest-year'?'the latest pace':'the three-year average'} over eight overlapping five-year periods, skipping a year before each. Average absolute error was ${percent(ev.historyMiss)} of actual totals. This checks the original baseline only.</p>
    ${busiest>peak.total?caution('The scenario exceeds the historical peak. Check local capacity.'):''}`;
}
function homesCard(ev) {
  const stock=ev.rawState.singleFamilyStock, attached=stock.attached/stock.value, i=ev.inputs;
  const total=ev.state.singleFamilyStock.value, allowed=total*i.aduEligibleShare;
  return `<h3>Homes as a proxy for eligible sites</h3>${facts([
    ['Federal one-unit stock',fmt(stock.value)],
    ['Attached share of federal stock',percent(attached)],
    ['Homes used here',fmt(total),own(ev,'singleFamilyStock')],
    ['Assumed newly eligible for ADUs',percent(i.aduEligibleShare,2),source(ev,'aduEligibleShare')]])}
    <p>The Census American Community Survey estimates existing homes. It cannot count eligible lots. At ${percent(i.aduUptake,2)} five-year uptake, ${fmt(allowed)} newly eligible homes would yield ${fmt(allowed*i.aduUptake)} requests before other adjustments.</p>
    ${attached>=.2?caution('Check attached rowhouses for room to add a home.'):''}`;
}
function costCard(ev,minnesota) {
  const i=ev.inputs, raw=ev.rawState, start=stateDefaults(raw).constructionCost;
  const wage=raw.constructionLabor.medianHourlyWage, base=minnesota.constructionLabor.medianHourlyWage;
  return `<h3>What a project might cost</h3>${facts([
    ['All-in cost per unit',money(i.constructionCost),own(ev,'constructionCost')||' '+badge('Borrowed','plain')],
    ['Local / Minnesota pay per hour',`$${wage.toFixed(2)} / $${base.toFixed(2)}`],
    ['Feasibility multiplier',plain(ev.pkg.marketFeasibility.multiplier,3)+'×']])}
    <p>A 2024 Minneapolis rental example of $285,248 plus 0.9 parking spaces at $32,000 gives $314,048. We treat starting fees as included. Only an assumed 30% varies with median construction and extraction pay from the U.S. Bureau of Labor Statistics, giving ${money(start)} here.</p>
    <p>Compare a local budget. Cost affects feasibility and the share saved on parking and fees. Doubling it can quarter those responses before limits. ${jump('#sv-f-constructionCost','Test a local cost')}</p>`;
}
function transitCard(ev) {
  const stops=ev.state.transit.majorTransitStops, listed=ev.rawState.transit.majorTransitStops;
  const tests=stops?transitTests(ev):[];
  const note=STATION_NOTES[ev.state.id], mine=ev.userSuppliedKeys.has('majorTransitStops');
  return `<h3>Which stations count?</h3>${facts([
    ['Federal sites in 2025',fmt(listed)],
    ['Sites used here',fmt(stops),own(ev,'majorTransitStops')],
    ['Additional units allowed per site',fmt(ev.inputs.todUnitsPerStop,2),source(ev,'todUnitsPerStop')]])}
    <p>The National Transit Database lists reported rail and bus rapid transit facilities. We match duplicate sites. Ordinary bus service and unreported stops fall outside this count.</p>
    ${stops?`<p>Transit alone at ${percent(ev.inputs.todUptake,1)} uptake, varying the extra legal units within half a mile.</p>
      <ul class="sv-tests">${tests.map(t=>`<li><span>${fmt(t.homes)} units per site</span><b>${signed(t.difference)}</b>${t.limited?'<small>Annual building cap reached</small>':''}</li>`).join('')}</ul>
      ${tests.some(t=>t.limited)?`<p class="sv-note">${capExplanation(ev)}</p>`:''}`
      :`<p>${mine?zeroStations(ev):'The federal file has no qualifying sites. Other transit may exist.'} ${jump('#sv-f-majorTransitStops','Test a station count')}</p>`}
    ${note?caution(note):''}`;
}
function lawsCard(ev) {
  const id=ev.state.id, laws=LAWS[id], i=ev.inputs, local=LOCAL_LAWS[id], station=TRANSIT_LAWS[id];
  const entries=Object.entries(laws??{});
  return `<h3>Existing rights to verify</h3>
    <p>We assume ${percent(i.aduEligibleShare)} of one-unit homes newly qualify for an ADU and ${percent(i.middleEligibleShare)} sit on lots restricted to one home. Verify local dates and exceptions.</p>
    ${entries.length?`<ul class="sv-laws">${entries.map(([k,law])=>`<li style="--c:${REFORMS[k].color}"><b>${REFORMS[k].label}</b> · ${law}</li>`).join('')}</ul>`:'<p>Our state references are incomplete. Check existing rights before assuming eligibility.</p>'}
    ${local?`<p>Check local changes in ${local} against the proposal.</p>`:''}
    ${station?`<p>Check the area and timing covered by ${station} near transit.</p>`:''}
    <p>These research leads do not set eligibility. ${jump('#sv-f-aduEligibleShare','Test local shares')}</p>`;
}
function censusCard(ev) {
  const {count,share}=ev.beyondReported, raw=ev.rawState, m=ev.state.market;
  return `<h3>Market measures and coverage</h3>${facts([
    ['Median owner value',money(m.medianHomeValue),own(ev,'medianHomeValue')],
    ['Median monthly gross rent',money(m.medianGrossRent),own(ev,'medianRent')],
    ['Vacancy used here',percent(m.vacancyRate,2),own(ev,'vacancyRate')]])}
    <p>Survey medians describe different groups of existing homes. Federal vacancy (${percent(raw.market.vacancyRate)}) includes seasonal homes, so the rental adjustment needs checking.</p>
    <p>In 2025, ${fmt(count)} of ${fmt(latest(raw).total)} Census permit units (${percent(share)}) were above the reported subtotal, which includes supplemental sources. This share does not measure error.</p>`;
}
function overrideStrip(ev,isExample) {
  const n=esc(ev.state.name), keys=[...ev.userSuppliedKeys].filter(k=>field.has(k)), changes=sharedChanges(ev);
  const shared=changes.length ? `<p><b>Changed from starting assumptions ·</b> ${esc(changes.join(' · '))}.</p>` : '';
  if (!keys.length) return `<p>No local numbers entered for ${n}.${shared?'':' Everything uses federal data and our starting assumptions.'}</p>${shared}`;
  const examples=keys.filter(isExample);
  return `<p><b>${keys.length} local number${keys.length>1?'s':''} in use for ${n}</b>${examples.length?` ${badge('Illustrative example values, not agency data','example')}`:''}</p>
    <ul>${keys.map(k=>`<li>${badge('User-supplied')} ${field.get(k).short} <b>${show(field.get(k),localValue(ev,k))}</b>${isExample(k)?' <small>example</small>':''}
      <button type="button" data-clear="${k}" data-focus="clear-${k}" aria-label="Clear ${esc(field.get(k).short)}">×</button></li>`).join('')}</ul>
    <button type="button" class="sv-button" data-act="clear-all" data-focus="clear-all">Clear this state’s local values</button>${shared}`;
}
function localValue(ev,key) {
  const st=ev.state;
  return {annualPermits:latest(st).total, singleFamilyStock:st.singleFamilyStock.value, majorTransitStops:st.transit.majorTransitStops,
    medianHomeValue:st.market.medianHomeValue, medianRent:st.market.medianGrossRent, vacancyRate:st.market.vacancyRate}[key]??ev.inputs[key];
}
function feedbackHtml(r,stateName,problem) {
  if (!r) return '<h3>Import review</h3><p>Apply one state at a time. New values replace the named fields only. Your other edits stay in place.</p>';
  if (r.error||problem) return `<h3>Nothing was applied</h3><p class="sv-caution">${esc(r.error||problem)}</p>`;
  const count=r.applied.length;
  return `<h3>${count} number${count>1?'s':''} applied to ${esc(stateName)}</h3>
    <ul class="sv-applied">${r.applied.map(a=>`<li>${esc(a.label)} <b>${a.display}</b></li>`).join('')}</ul>
    ${r.blank.length?`<p>${r.blank.length} left blank and unchanged.</p>`:''}`;
}

function datasets(ev) {
  const raw=ev.rawState, i=ev.inputs, stock=raw.singleFamilyStock;
  const costUp=Math.min(1000000,1.5*i.constructionCost), stops=raw.transit.majorTransitStops;
  const has=k=>ev.userSuppliedKeys.has(k)?' '+badge('User-supplied'):'';
  const wait=i.lagYears===0?1:0;
  return [
    ['Project budgets','State housing finance agency',
      'Match final costs by building type, including land and financing. Subsidized projects can differ from private projects.',
      costUp===i.constructionCost?'This cost is already at the upper limit. Compare itemized budgets.':`Testing ${money(costUp)} per unit instead of ${money(i.constructionCost)} gives ${signed(rerun(ev,{constructionCost:costUp}))} instead of ${signed(ev.pkg.difference)}.`,has('constructionCost')],
    ['Current zoning','Planning offices and local assessors',
      'Match effective dates to lots with new rights. Exclude lots already allowing duplexes from the single-home-only share.',
      `${percent(stock.attached/stock.value)} of ${raw.name}’s federal one-unit stock is attached. Check lot constraints before using ${percent(i.middleEligibleShare)} for rebuilding.`,has('middleEligibleShare')||has('aduEligibleShare')],
    ['Fees and parking','Permit offices and municipal finance teams',
      'Compare itemized charges with approved parking plans. A legal minimum alone cannot show whether builders would provide less.',
      `Test the starting bill of ${money(i.baselineFee)} per unit and ${plain(i.requiredParking)} spaces required against ${plain(i.voluntaryParking)} kept voluntarily.`,has('baselineFee')||has('requiredParking')],
    ['Transit corridors','Transit operators and regional planners',
      'Map service dates, frequency and incremental zoning rights. Count overlapping station areas only once.',
      `The federal file has ${fmt(stops)} sites. Check ${stops?'openings and closures':'ordinary buses and unreported facilities'} against the proposal before assuming ${fmt(i.todUnitsPerStop,2)} extra units per site.`,has('majorTransitStops')||has('todUnitsPerStop')],
    ['Approval delays','Building departments and utility providers',
      'Link adoption, legal effect, applications and approvals to queues and cancellations. Keep conversions and demolitions separate.',
      `Testing a ${wait}-year wait instead of ${plain(i.lagYears)} gives ${signed(rerun(ev,{lagYears:wait}))} units. The delay is a shared assumption. A permit count alone cannot measure waiting time.`,'']
  ].map(([title,who,fixes,local,mark])=>`<li><h3>${title}${mark}</h3><p class="sv-who">${who}</p><p>${fixes}</p><p>${local}</p></li>`).join('');
}

/* ---------- Summary and printed brief ---------- */
function changeSummary(ev,isExample) {
  const keys=[...ev.userSuppliedKeys].filter(k=>field.has(k)), changes=sharedChanges(ev);
  if (!keys.length && !changes.length) return 'None. All inputs are federal data or the model’s starting assumptions.';
  const text=keys.map(k=>`${field.get(k).short} ${show(field.get(k),localValue(ev,k))}${isExample(k)?' (illustrative example)':''}`).join(' · ');
  return [changes.length && `Changed from starting assumptions · ${changes.join(' · ')}.`,
    keys.length ? `${keys.length} user-supplied number${keys.length>1?'s':''} (unverified) · ${text}.` : 'No local numbers entered.'].filter(Boolean).join(' ');
}
function lawSummary(ev) {
  const id=ev.state.id, acts=Object.values(LAWS[id]??{});
  return `Check existing rights and effective dates in ${ev.state.name}${acts.length?' including '+[...new Set(acts)].join(', '):LOCAL_LAWS[id]?' including '+LOCAL_LAWS[id]:''}. Eligibility shares remain assumptions.`;
}
function teardownSummary(ev) {
  const lost=ev.pkg.accounting.demolitionProxy;
  return ev.inputs.middle ? `About ${fmt(lost)} existing homes are assumed torn down for 2–6-home projects. They are not subtracted from the permit count.` : 'None assumed, because 2–6 homes on a lot is switched off.';
}
function summaryText(ev,isExample) {
  const on=enabled(ev), d=detail(ev);
  return [`${ev.state.name} · Housing authorizations, 2027–31`,'',verdict(ev),
    `Baseline ${fmt(ev.pkg.baseline)} · With reforms ${fmt(ev.pkg.reform)} · Change ${signed(ev.pkg.difference)} units`,
    `Builder response tests give ${signed(ev.slower.difference)} at 0.5× and ${signed(ev.faster.difference)} at 1.5×. No probabilities are assigned.`,
    ...on.map(k=>`• ${REFORMS[k].label} · ${signed(ev.singles[k].difference)} alone · ${signed(d.added[k])} added last`),
    on.length?'Added last means the difference from removing that reform from the package.':'',
    gapSentence(ev),limitText(ev),teardownSummary(ev),
    `Starting pace · ${paceText(ev)}. Eight historical tests of the baseline method missed by ${percent(ev.historyMiss)} on average.`,
    `Development cost · ${money(ev.inputs.constructionCost)} per unit, ${ev.inputs.costPinned?'user-supplied':'borrowed from a Minneapolis rental budget with a wage adjustment'}.`,
    changeSummary(ev,isExample),lawSummary(ev),
    'This scenario cannot establish completions, changes in housing stock, rents or cause and effect.',
    `Housing Policy Lab, Model ${MODEL_VERSION} · Census, federal wage and transit records`].filter(Boolean).join('\n');
}
function brief(ev,isExample,d) {
  const n=esc(ev.state.name), limit=limitText(ev), gap=gapSentence(ev), changed=changeSummary(ev,isExample);
  return `<header><h1>${n} · Housing authorizations</h1><p>Private units authorized by permit, 2027–31</p></header>
    <p class="sv-brief-verdict">${esc(verdict(ev))} Total with reforms · ${fmt(ev.pkg.reform)} units.</p>
    ${limit?`<p><b>Annual building cap reached.</b> ${esc(limit)}</p>`:''}
    <table><thead><tr><th>Reform</th><th>Setting in package</th><th>Alone</th><th>Added last</th></tr></thead><tbody>
      ${ORDER.map(k=>{const r=REFORMS[k];return `<tr><td>${r.label}</td><td>${ev.inputs[k]?`${reading(r.param,ev.inputs[r.param])} · ${r.slider.toLowerCase()}`:'Switched off'}</td><td>${signed(ev.singles[k].difference)}</td><td>${ev.inputs[k]?signed(d.added[k]):'—'}</td></tr>`;}).join('')}
      <tr class="sv-brief-total"><td>Combined package</td><td>${enabled(ev).length} of 5 reforms on</td><td colspan="2">${signed(ev.pkg.difference)} units</td></tr></tbody></table>
    <p>“Added last” compares the package with and without that reform. ${gap}</p>
    <dl${changed.length>550?' class="sv-brief-dense"':''}>
      <div><dt>Builder response tests</dt><dd>${signed(ev.slower.difference)} units at 0.5× and ${signed(ev.faster.difference)} at 1.5×. No probabilities assigned.</dd></div>
      <div><dt>Teardowns</dt><dd>${teardownSummary(ev)}</dd></div>
      <div><dt>Baseline</dt><dd>${fmt(ev.pkg.baseline)} units from ${paceText(ev)}. Eight historical tests of the baseline method missed by ${percent(ev.historyMiss)} on average.</dd></div>
      <div><dt>Building cost</dt><dd>${money(ev.inputs.constructionCost)} per home, ${ev.userSuppliedKeys.has('constructionCost')?'user-supplied':'borrowed from a Minneapolis budget and adjusted for wages'}.</dd></div>
      <div><dt>Numbers and settings changed</dt><dd>${esc(changed)}</dd></div>
      <div><dt>Existing law</dt><dd>${esc(lawSummary(ev))}</dd></div>
      <div><dt>Local checks</dt><dd>Project budgets, zoning rights, fees and parking, transit corridors and approval delays.</dd></div>
    </dl>
    <footer>Housing Policy Lab · Model ${MODEL_VERSION}. These scenarios cannot establish completions, stock changes, rents or causation. Inputs include Census permit and housing data, federal transit records and federal wage statistics.</footer>`;
}

const PARKING_CLASH = 'Together these numbers would make parking savings larger than the whole cost of building a home. Lower the parking numbers or raise the construction cost.';
// The store checks every state, so name the state when the clash is somewhere else.
function plainProblem(error,here='') {
  const [,where,what]=/^(.+?) — (.+)$/s.exec(error.message)??[null,'',error.message];
  const text=/Avoided parking/.test(what) ? PARKING_CLASH : what;
  return where && where!==here ? `This clashes with the numbers for ${where}. ${text}` : text;
}

/* ---------- Mount ---------- */
export function mountStateView(containerEl,{store,tooltips={},createTour,onBackToNational}) {
  const minnesota=store.getRawState('MN');
  const states=[...store.evaluateAllStates().keys()].map(id=>({id,name:store.getRawState(id).name})).sort((a,b)=>a.name.localeCompare(b.name,'en-US'));
  const root=document.createElement('div');
  root.className='sv-root';
  root.innerHTML=skeleton(states,tooltips);
  containerEl.replaceChildren(root);
  const $=q=>root.querySelector(q), $$=q=>root.querySelectorAll(q);
  const slots=new Map([...$$('[data-slot]')].map(el=>[el.dataset.slot,el]));
  // `dirty` holds fields the user has typed in since the last commit. Only those may be committed.
  const painted=new Map(), errors=new Map(), dirty=new Set();
  const abort=new AbortController(), {signal}=abort;
  let shownState=store.getState().stateId, lastView=store.getState().view, lastReset=store.getState().resetVersion;
  let tour=null, undo=null, toastTimer=0, uploadToken=0, pendingReader=null, receipt=null;

  // Write a region only when it changed, so sliders, typing and focus survive every update.
  function put(name,html) {
    if (painted.get(name)===html) return;
    painted.set(name,html);
    const el=slots.get(name), focused=el.contains(document.activeElement)?document.activeElement.dataset.focus:null;
    el.innerHTML=html;
    if (focused) (el.querySelector(`[data-focus="${focused}"]`)??el.querySelector('[data-focus]')??$('#sv-h-custom')).focus({preventScroll:true});
  }
  const id=()=>store.getState().stateId;
  const isExample=key=>store.evaluate().exampleKeys.has(key);
  function attempt(action) {
    try {action();return '';} catch(error) {return plainProblem(error,store.getRawState(id()).name);}
  }
  function clearReceipt() {receipt=null;put('feedback',feedbackHtml(null));}
  function cancelUpload() {
    const reader=pendingReader;
    uploadToken++;
    pendingReader=null;
    reader?.abort();
  }

  // Runs on every store change, even while the National View is showing, so nothing typed, read or
  // reported for one state can carry over to the next.
  function onStoreChange(snapshot) {
    const state=snapshot.stateId, overrides=snapshot.stateOverrides[state]??{};
    const reset=snapshot.resetVersion!==lastReset;
    const leaving=lastView==='state' && snapshot.view!=='state';
    if (state!==shownState || reset || leaving) {
      settle();
      shownState=state;
    } else if (receipt && Object.entries(receipt).some(([key,value])=>overrides[key]!==value)) clearReceipt();
    if (undo) hideToast();
    $('.sv-manual-copy').hidden=true;
    $('#sv-copy-text').value='';
    lastView=snapshot.view;
    lastReset=snapshot.resetVersion;
    render();
  }

  function render() {
    if (store.getState().view!=='state') return;
    let ev;
    try {ev=store.evaluate();}
    catch(error) {
      $('.sv-problem').textContent='These settings can’t be calculated together. '+plainProblem(error);
      $('.sv-problem').hidden=false;
      return;
    }
    $('.sv-problem').hidden=true;
    const name=esc(ev.state.name), count=ev.userSuppliedKeys.size;
    $('#sv-state').value=ev.state.id;
    for (const place of ['changes','evidence','custom','next']) put('name-'+place,name);
    const d=detail(ev);
    const sample=ev.exampleKeys.size;
    const sampleLabel=sample?' · '+sample+(sample===1?' example':' examples'):'';
    put('pill',`<b class="sv-pill">${enabled(ev).length?`${signed(ev.pkg.difference)} units (${signedPercent(rate(ev))})`:`${fmt(ev.pkg.baseline)} baseline units · no reforms`}</b>${count?badge(`${count} user-supplied value${count>1?'s':''}${sampleLabel}`):''}`);
    put('drivers',driverCards(ev,d));
    put('stages',stages(ev,d,tooltips));
    put('trace',calculation(ev,d,tooltips));
    put('uncertainty',uncertainty(ev));

    put('verdict',verdict(ev,s=>`<strong>${s}</strong>`));
    put('limit',capBinds(ev)?`<p class="sv-caution"><b>Annual building cap reached.</b> ${esc(limitText(ev))}</p>`:'');
    put('totals',totals(ev));
    for (const [key,,scale] of RESPONSES) {
      const r={slower:ev.slower,baseline:ev.baselinePace,faster:ev.faster}[key];
      put('response-'+key,signed(r.difference)+(key==='faster'&&fasterIsPinned(ev)?' · annual building cap reached':''));
      $(`[data-response="${key}"]`).setAttribute('aria-pressed',ev.inputs.responseScale===scale);
    }
    put('range',range(ev));
    put('pace-latest',`${fmt(latest(ev.state).total)} a year${ev.userSuppliedKeys.has('annualPermits')?' · your number':''}`);
    put('pace-mean',`${fmt(ev.threeYrBaseline/5)} a year${ev.userSuppliedKeys.has('annualPermits')?' · includes your number':''}`);
    put('pace-note',esc(paceNote(ev)));
    for (const b of $$('[data-method]')) b.setAttribute('aria-pressed',ev.inputs.baselineMethod===b.dataset.method);

    const top=Math.max(...ORDER.map(k=>Math.abs(ev.singles[k].difference)))||1;
    for (const k of ORDER) {
      const r=REFORMS[k], value=ev.inputs[r.param], input=$(`[data-param="${r.param}"]`);
      $(`[data-toggle="${k}"]`).checked=ev.inputs[k];
      $(`[data-policy="${k}"]`).classList.toggle('sv-is-off',!ev.inputs[k]);
      const {max,step}=settings.get(r.param);
      input.max=max;
      input.step=Math.abs(value/step-Math.round(value/step))>1e-9?'any':String(step);
      input.value=value;
      input.style.setProperty('--fill',plain(100*value/input.max)+'%');
      input.setAttribute('aria-valuetext',reading(r.param,value));
      $(`[data-reading="${r.param}"]`).innerHTML=reading(r.param,value)+own(ev,r.param);
      put('result-'+k,result(ev,k,top,d));
    }
    put('note-middle',teardownNote(ev));
    put('note-tod',stationNote(ev));
    put('combined',combined(ev,d));

    put('card-permits',permitsCard(ev));
    put('card-homes',homesCard(ev));
    put('card-cost',costCard(ev,minnesota));
    put('card-transit',transitCard(ev));
    put('card-laws',lawsCard(ev));
    put('card-census',censusCard(ev));

    put('overrides',overrideStrip(ev,isExample));
    for (const f of FIELDS) syncField(f,ev);
    if (!painted.has('feedback')) put('feedback',feedbackHtml(null));
    put('datasets',datasets(ev));
    put('brief',brief(ev,isExample,d));
  }

  function syncField(f,ev) {
    const box=$(`[data-field="${f.key}"]`), input=box.querySelector('input'), mine=ev.userSuppliedKeys.has(f.key), problem=errors.get(f.key);
    const start=f.start(ev.rawState), current=localValue(ev,f.key);
    box.classList.toggle('sv-has-local',mine);
    const stored=mine?editable(f,current):'';
    if (!dirty.has(f.key) && !problem && input.value!==stored) input.value=stored;
    let text=`${show(f,f.min)} to ${show(f,f.max)}${f.kind==='whole'?', whole units':''}. Starts at ${f.key==='vacancyRate'?percent(start,3):show(f,start)} (${f.source}).`;
    if (!mine && Math.abs(current-start)>1e-9) text+=` Now ${show(f,current)} from the reform settings.`;
    if (mine && isExample(f.key)) text+=' Yours is an example value.';
    if (mine && f.group==='baseline' && start && (current/start>2||current/start<.5)) text+=` Yours is ${plain(current/start,1)} times the federal figure. Check the units.`;
    box.querySelector('.sv-default').textContent=text;
    const error=box.querySelector('.sv-error');
    error.hidden=!problem;
    error.textContent=problem?`${problem} Still using ${show(f,current)}.`:'';
    input.setAttribute('aria-invalid',Boolean(problem));
    input.setAttribute('aria-describedby',`sv-d-${f.key}${problem?` sv-e-${f.key}`:''}`);
  }

  // One path for Enter, change and leaving the field. Nothing is applied mid-typing, and a field
  // nobody typed in is never committed. Enter can retry a rejected number once its cause is fixed.
  function commit(input,retry=false) {
    const key=input.name, f=field.get(key), state=id(), text=input.value.trim();
    if (!dirty.has(key) && !(retry && errors.has(key))) return;
    if (!text) return clearLocal(key);
    dirty.delete(key);
    errors.delete(key);
    const before=store.getState(), current=before.stateOverrides[state]?.[key];
    // Typing and then restoring the same text is not an edit, so the exact stored value stays.
    if (current!==undefined && text===editable(f,current)) return render();
    const {value,reason}=readValue(f,text,true);
    const problem=reason || (value===current ? '' : attempt(()=>store.setStateOverrides(state,{[key]:value})));
    if (problem) {
      errors.set(key,problem);
      say(f.short+' — '+problem);
    } else if (value!==current) {
      say(`${f.short} updated for ${store.getRawState(state).name}.`,()=>store.restoreSnapshot(before));
    }
    render();
  }

  function applyText(text) {
    cancelUpload();
    receipt=null;
    const r=parseLocalDataText(text), state=id();
    const hint=r.stateHint&&states.find(s=>s.id===r.stateHint.toUpperCase()||s.name.toLowerCase()===r.stateHint.toLowerCase());
    let problem='';
    if (!r.error && r.stateHint && hint?.id!==state)
      problem=`This data is labeled “${r.stateHint.slice(0,40)}”, but you are viewing ${store.getRawState(state).name}. ${hint?`Choose ${hint.name} at the top of the page`:'Correct the state'}, or delete the state from your data, then apply again.`;
    if (!r.error && !problem && r.applied.length) {
      const prior=store.getState();
      const sample=text.trimStart().startsWith('# Illustrative example for ')
        ? parseLocalDataText(exampleCsv(store.getRawState(state),minnesota)).patch : {};
      problem=attempt(()=>store.setStateOverrides(state,r.patch,sample));
      if (!problem) {
        for (const key of Object.keys(r.patch)) {errors.delete(key);dirty.delete(key);}
        receipt=r.patch;
        render();
        say(`${r.applied.length} local value${r.applied.length===1?'':'s'} applied to ${store.getRawState(state).name}.`,()=>store.restoreSnapshot(prior));
      }
    }
    put('feedback',feedbackHtml(r,store.getRawState(state).name,problem));
  }
  function clearLocal(key) {
    cancelUpload();
    const f=field.get(key), state=id(), {params,stateOverrides}=store.getState(), current=stateOverrides[state]?.[key];
    dirty.delete(key);
    errors.delete(key);
    if (current===undefined) return render();
    const prior=store.getState();
    const problem=attempt(()=>store.clearStateOverrideKey(state,key));
    if (!problem) return say(`${f.short} cleared.`,()=>store.restoreSnapshot(prior));
    // The number is still active, so put it back in the box and explain what blocked the change.
    const next=(key==='constructionCost'?undefined:params[key])??f.start(store.getRawState(state));
    $(`#sv-f-${key}`).value=editable(f,current);
    errors.set(key,`We can’t clear this number yet, because that would bring back ${show(f,next)}. ${problem}`);
    say(f.short+': '+errors.get(key));
    render();
  }

  // A file is read in the background. Use the result only if it is still the newest request and
  // the page still shows the state it was chosen for.
  function readFile(file) {
    const fail=message=>{receipt=null;put('feedback',feedbackHtml({error:message}));};
    if (!file) return;
    cancelUpload();
    clearReceipt();
    hideToast();
    const token=uploadToken, targetStateId=id();
    const stale=()=>token!==uploadToken || id()!==targetStateId;
    if (file.size>1e6) return fail('This file is larger than 1 MB. Save just the names and values you need as a small CSV.');
    const reader=new FileReader();
    pendingReader=reader;
    reader.onerror=()=>{if (!stale()) {pendingReader=null;fail('Your browser couldn’t read this file. Open it and paste the rows instead.');}};
    reader.onload=()=>{
      if (stale()) return;
      pendingReader=null;
      if (/^PK|\u0000/.test(reader.result)) return fail('This looks like a spreadsheet file. In Excel, choose Save As and pick CSV.');
      $('#sv-paste').value=reader.result;
      applyText(reader.result);
    };
    reader.readAsText(file);
  }
  function selectTab(tab,focus) {
    for (const t of $$('[role="tab"]')) {
      const on=t===tab;
      t.setAttribute('aria-selected',on);
      t.tabIndex=on?0:-1;
      $(`[aria-labelledby="${t.id}"][role="tabpanel"]`).hidden=!on;
    }
    if (focus) tab.focus();
  }
  function jumpTo(target) {
    const el=$(target), section=el.matches('section')?el:null;
    if (el.closest('#sv-panel-manual')) selectTab($('#sv-tab-manual'));
    const smooth=!matchMedia('(prefers-reduced-motion: reduce)').matches;
    (section??el.closest('.sv-field')??el).scrollIntoView({behavior:smooth?'smooth':'auto',block:section?'start':'center'});
    (section?.querySelector('h2')??el).focus({preventScroll:true});
  }

  // Keep the receipt outside the form. At narrow widths only the receipt sticks.
  const toast=$('.sv-toast'), toolbar=$('.sv-toolbar');
  let receiptOrigin=null;
  function measureToolbar() {
    const bar=getComputedStyle(toolbar).display==='contents'?toast:toolbar;
    root.style.setProperty('--sv-clearance',Math.ceil(bar.getBoundingClientRect().height+12)+'px');
  }
  const toolbarSize=new ResizeObserver(measureToolbar);
  toolbarSize.observe(toolbar);
  toolbarSize.observe(toast);
  function hideToast() {
    const restore=toast.contains(document.activeElement);
    toast.hidden=true;
    undo=null;
    clearTimeout(toastTimer);
    if (restore) (receiptOrigin?.isConnected?receiptOrigin:$('#sv-h-custom')).focus({preventScroll:true});
    receiptOrigin=null;
    measureToolbar();
  }
  function say(message,undoAction=null) {
    undo=undoAction;
    if (!toast.contains(document.activeElement)) receiptOrigin=root.contains(document.activeElement)?document.activeElement:null;
    toast.hidden=false;
    toast.querySelector('span').textContent=message;
    toast.querySelector('[data-act=undo]').hidden=!undo;
    measureToolbar();
    clearTimeout(toastTimer);
    // Keep Undo available until the next change or explicit dismissal.
    if (!undo) toastTimer=setTimeout(()=>{if (!toast.matches(':focus-within')) hideToast();},5000);
  }
  async function copy(text,done) {
    let copied=false;
    try {await navigator.clipboard.writeText(text);copied=true;}
    catch {
      const area=Object.assign(document.createElement('textarea'),{value:text,className:'sv-hidden'});
      root.append(area);
      area.select();
      try {copied=document.execCommand('copy');} catch {/* Fall through to manual copying. */}
      area.remove();
    }
    $('.sv-manual-copy').hidden=copied;
    if (copied) return say(done);
    $('#sv-copy-text').value=text;
    $('#sv-copy-text').scrollIntoView({block:'center'});
    $('#sv-copy-text').select();
  }
  function download(name,text) {
    const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));
    const link=Object.assign(document.createElement('a'),{href:url,download:name});
    root.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    say(name+' downloaded.');
  }
  function settle() {
    cancelUpload();
    clearReceipt();
    errors.clear();
    dirty.clear();
    $('#sv-paste').value='';
    $('#sv-copy-text').value='';
    $('.sv-manual-copy').hidden=true;
    for (const input of $$('.sv-field input')) input.value='';
    hideToast();
    hideTip();
  }
  function resetEverything() {
    const before=store.getState();
    cancelUpload();
    const problem=attempt(()=>store.resetAll());
    if (problem) return say('Reset did not go through. '+problem);
    say(`Shared settings and ${store.getRawState(before.stateId).name} values reset.`,()=>store.restoreSnapshot(before));
  }
  function clearAll() {
    const state=id(), before=store.getState();
    cancelUpload();
    const problem=attempt(()=>store.clearAllStateOverrides(state));
    if (problem) return say('Your numbers are still in place. '+problem);
    settle();
    render();
    say(`${store.getRawState(state).name} now uses the shared settings and source data.`,()=>store.restoreSnapshot(before));
  }

  function openTour() {
    if (!createTour) return;
    const name=store.getRawState(id()).name;
    hideToast();
    tour?.destroy?.();
    tour=createTour({id:'state-view-tour',steps:[
      {target:()=>$('#sv-hero').offsetHeight<innerHeight-340?$('#sv-hero'):$('.sv-hero-main'),title:'Read the five-year change',body:`Compare ${name}’s 5-year permit baseline against your reform package. Toggle the slower and faster builder-response buttons to see how sensitive the total is to market uptake.`},
      {target:()=>$('#sv-drivers').offsetHeight<innerHeight-340?$('#sv-drivers'):($('.sv-driver-grid article')??$('#sv-drivers')),title:'Which reforms drive the result?',body:'Gross units are counted before subtracting projects crowded out elsewhere. "Added last" shows how much a reform still contributes once the other policies are already in place.'},
      {target:'#sv-calculation .sv-stages',title:'Trace the arithmetic',body:'Follow the numbers left to right from baseline to net change — seeing where overlap, the annual building cap, and crowd-out bite. Expand the math drawer below for year-by-year totals.'},
      {target:'#sv-evidence-summary',title:'Separate facts from assumptions',body:'Check which figures come from federal records, which are borrowed benchmarks (like construction cost), and which are editable assumptions. Backtest error applies to the baseline only.'},
      {target:'#sv-custom .sv-tabs',title:'Try your own state data',body:'Local construction costs usually move the needle most. Type your own numbers — or upload a quick CSV/JSON — in "Try your own state data." Every edit is reversible.'}
    ]});
    (tour.start??tour.open).call(tour);
  }

  const actions={
    back:()=>onBackToNational?.(), tour:openTour, reset:resetEverything, 'clear-all':clearAll, dismiss:hideToast,
    undo:()=>{const action=undo;hideToast();const problem=attempt(()=>action?.());say(problem||'Restored.');},
    apply:()=>applyText($('#sv-paste').value),
    example:()=>{const text=exampleCsv(store.getRawState(id()),minnesota);$('#sv-paste').value=text;applyText(text);},
    'copy-template':()=>copy(templateCsv(store.getRawState(id())),'Template copied. Paste it into a spreadsheet.'),
    'download-template':()=>download(`local-housing-data-${id()}.csv`,templateCsv(store.getRawState(id()))),
    'copy-summary':()=>copy(summaryText(store.evaluate(),isExample),'Summary copied. Paste it into an email or memo.'),
    print:()=>window.print()
  };
  root.addEventListener('click',e=>{
    const el=e.target.closest('button');
    if (!el) return;
    const {act,jump:target,response,method,clear,drawer,tip}=el.dataset;
    if (act) actions[act]();
    else if (target) jumpTo(target);
    else if (response) store.setResponsePreset(response);
    else if (method) store.setBaselineMethod(method);
    else if (clear) clearLocal(clear);
    else if (drawer) store.openDrawer(drawer);
    else if (tip) showTip(el);
    else if (el.getAttribute('role')==='tab') selectTab(el);
  },{signal});
  root.addEventListener('input',e=>{
    const el=e.target;
    if (el.dataset.param) {
      const problem=attempt(()=>store.setParam(el.dataset.param,el.valueAsNumber));
      if (problem) {render();say(problem);}
    } else if (el.closest('.sv-field')) {
      cancelUpload();
      dirty.add(el.name);
    } else if (el.id==='sv-paste') {
      cancelUpload();
      clearReceipt();
      hideToast();
    }
  },{signal});
  root.addEventListener('change',e=>{
    const el=e.target;
    if (el.id==='sv-state') store.setStateId(el.value);
    else if (el.dataset.toggle) store.togglePolicy(el.dataset.toggle,el.checked);
    else if (el.type==='file') {readFile(el.files[0]);el.value='';}
    else if (el.matches('.sv-field input')) {
      if (!errors.has(el.name)) dirty.add(el.name);
      commit(el);
    }
  },{signal});
  // Leaving a field settles it even when a script or autofill skipped the change event.
  root.addEventListener('focusout',e=>{if (e.target.matches('.sv-field input')) commit(e.target);},{signal});
  root.addEventListener('submit',e=>e.preventDefault(),{signal});
  root.addEventListener('keydown',e=>{
    if (e.key==='Escape' && !toast.hidden && $('.sv-tip').hidden) hideToast();
    if (e.key==='Enter' && e.target.matches('.sv-field input')) {e.preventDefault();commit(e.target,true);}
    if (e.target.matches('[role="tab"]') && ['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) {
      e.preventDefault();
      const tabs=[...$$('[role="tab"]')], at=tabs.indexOf(e.target);
      const to=e.key==='Home'?0:e.key==='End'?tabs.length-1:(at+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
      selectTab(tabs[to],true);
    }
  },{signal});

  const tipBox=$('.sv-tip');
  function hideTip() {tipBox.hidden=true;}
  function showTip(el) {
    tipBox.textContent=el.getAttribute('aria-description');
    tipBox.hidden=false;
    const r=el.getBoundingClientRect(), h=tipBox.offsetHeight;
    tipBox.style.left=Math.max(8,Math.min(innerWidth-tipBox.offsetWidth-8,r.left-24))+'px';
    tipBox.style.top=(r.top>h+80?r.top-h-8:r.bottom+8)+'px';
  }
  for (const type of ['pointerover','focusin']) root.addEventListener(type,e=>{const el=e.target.closest('[data-tip]');if (el) showTip(el);},{signal});
  for (const type of ['pointerout','focusout']) root.addEventListener(type,e=>{if (e.target.closest('[data-tip]')) hideTip();},{signal});
  document.addEventListener('keydown',e=>{if (e.key==='Escape') hideTip();},{signal});
  window.addEventListener('scroll',hideTip,{passive:true,signal});

  const unsubscribe=store.subscribe(onStoreChange);
  render();
  return {render,openTour,destroy(){unsubscribe();abort.abort();cancelUpload();tour?.destroy?.();toolbarSize.disconnect();clearTimeout(toastTimer);root.remove();}};
}
