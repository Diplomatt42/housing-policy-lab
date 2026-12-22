import {PARAMETERS,runScenario} from '../../model/engine.mjs';
import {groups} from '../../maps/src/catalog.mjs';
import {tooltips} from './tooltips.mjs';

export const fmt=n=>Math.round(n).toLocaleString('en-US');
// Keep exact zero distinct from a visible, sub-unit movement.
const small=n=>n<.005?'<0.01':String(+n.toFixed(2));
export const delta=n=>!n?'0':(n<0?'−':'+')+(Math.abs(n)<.5?small(Math.abs(n)):fmt(Math.abs(n)));
export const pct=n=>!n?'0.0%':(n<0?'−':'+')+(Math.abs(n)<.0005?small(100*Math.abs(n)):(100*Math.abs(n)).toFixed(1))+'%';
const labels={
  aduEligibleShare:'One-unit homes newly eligible for an accessory dwelling',aduUptake:'Eligible sites adding a unit in 5 years',aduNonBpsShare:'Share outside federal permit counts',
  middleEligibleShare:'Sites still restricted to one home',middleUptake:'Eligible sites rebuilt in 5 years',middleUnits:'Units per redevelopment project',
  todUnitsPerStop:'Extra legal units per station',todUptake:'Station-area units permitted in 5 years',todOverlapShare:'Station units shared with other zoning reforms',
  parkingAffectedShare:'New units subject to a binding minimum',requiredParking:'Spaces required per unit',voluntaryParking:'Spaces builders would keep per unit',
  parkingCost:'Cost per space',baselineFee:'Starting development fee per unit',feeReductionShare:'Share of fees cut',costElasticity:'Response to cost savings',
  constructionCost:'All-in development cost per unit',capacityCap:'Annual building capacity limit',lagYears:'Years before new permits',
  responseScale:'Builder response',displacement:'Other units displaced per induced unit',annualGrowth:'Annual baseline growth',
  marketFactor:'Overall market strength',rentHurdle:'Annual gross rental yield target',valueWeight:'Weight on home values',trendWeight:'Weight on past price growth'
};
const compactLabels={
  aduEligibleShare:'Newly eligible',aduUptake:'5-yr uptake',middleEligibleShare:'Eligible lots',middleUptake:'5-yr rebuilds',
  todUnitsPerStop:'New units / site',todUptake:'5-yr uptake',parkingAffectedShare:'Affected',requiredParking:'Spaces / unit',
  baselineFee:'Fee / unit',feeReductionShare:'Fee cut',constructionCost:'Cost per unit',capacityCap:'Annual capacity limit',
  lagYears:'Years before permits'
};
const observedLabels={annualPermits:'2025 unit count',singleFamilyStock:'one-unit housing stock',majorTransitStops:'qualifying sites',medianHomeValue:'home value',medianRent:'gross rent',vacancyRate:'vacancy'};
const sourceLabel=k=>{
  if(['feeReductionShare','baselineFee'].includes(k))return 'Handbook benchmark';
  if(['middleUnits','requiredParking','parkingCost','voluntaryParking','constructionCost'].includes(k))return 'Borrowed local example';
  return k==='aduNonBpsShare'?'Separate diagnostic':'Editable assumption';
};
const specs=new Map(PARAMETERS.map(p=>[p.key,p]));
function pretty(k,v) {
  const unit=specs.get(k).unit;
  if(unit==='percent') return +(100*v).toFixed(4)+'%';
  if(unit.startsWith('USD')) return '$'+v.toLocaleString('en-US',{maximumFractionDigits:2});
  if(unit==='years') return v+' yr';
  if(unit==='multiplier') return v+'×';
  return v.toLocaleString('en-US',{maximumFractionDigits:6});
}
export function info(k) {
  return `<button type="button" class="why" data-help="${k}" aria-label="Why this starting value for ${labels[k]}?" aria-description="${tooltips[k]}">ⓘ</button>`;
}
export function slider(k,advanced=false) {
  const p=specs.get(k);
  const label=advanced?labels[k]:(compactLabels[k]??labels[k]);
  const badgeSlot=k==='constructionCost'?'<span class="cost-src-badge"></span>':'';
  return `<div class="lever" data-lever="${k}"><div class="line"><span>${label} ${info(k)} ${badgeSlot}</span><output></output></div>
    <input aria-label="${labels[k]}" type="range" data-param="${k}" min="${p.min}" max="${p.max}" step="${k==='constructionCost'?1:p.step}">
    ${advanced?'<small>'+pretty(k,p.min)+' to '+pretty(k,p.max)+' · '+sourceLabel(k)+'</small>':''}</div>`;
}
export function syncSliders(root,c) {
  for(const input of root.querySelectorAll('input[data-param]')) {
    const k=input.dataset.param, v=c.inputs[k], label=pretty(k,v);
    const compact=!input.closest('dialog')&&({aduUptake:.01,middleUptake:.01,todUptake:.25})[k];
    input.max=compact&&v<=compact?compact:specs.get(k).max;
    const step=k==='constructionCost'?1:specs.get(k).step;
    const steps=(v-specs.get(k).min)/step;
    // The engine accepts precise local values between two keyboard increments.
    input.step=Math.abs(steps-Math.round(steps))<1e-8?String(step):'any';
    input.value=String(v);
    if(input.valueAsNumber!==v){input.step='any';input.value=String(v);}
    input.setAttribute('aria-valuetext',label);
    input.style.setProperty('--fill',100*(v-input.min)/(input.max-input.min)+'%');
    const row=input.closest('.lever');
    row.querySelector('output').textContent=label;
    const isLocal=c.userSuppliedKeys.has(k);
    row.classList.toggle('local',isLocal);
    const scope=c.exampleKeys.has(k)?'Illustrative example for '+c.state.name:isLocal?'User-supplied for '+c.state.name:k==='constructionCost'?'Borrowed for '+c.state.name:'Shared unless locally overridden';
    input.setAttribute('aria-description',scope+'. '+tooltips[k]);
    input.title=scope+' · '+pretty(k,+input.min)+' to '+pretty(k,+input.max)+(compact&&+input.max===compact?' · Full range in All 26 Underlying Assumptions':'');
    if(root.matches('dialog')){
      const note=row.querySelector('small');
      note.textContent=pretty(k,+input.min)+' to '+pretty(k,+input.max)+' · '+(isLocal?scope:sourceLabel(k));
    }
    if(k==='constructionCost') {
      const b=row.querySelector('.cost-src-badge');
      if(b) {
        b.textContent=c.exampleKeys.has(k)?'Illustrative example':isLocal?'User-supplied':'Borrowed placeholder';
        b.className='cost-src-badge '+(isLocal?'user-badge':'borrowed-badge');
      }
    }
  }
}
export function bindControls(root,store,signal) {
  const tip=document.createElement('div');
  tip.className='hpl-tip';
  tip.hidden=true;
  tip.role='tooltip';
  tip.id=root.matches('dialog')?'drawer-tip':'control-tip';
  root.append(tip);
  let current;
  function hide(){tip.hidden=true;current?.removeAttribute('aria-describedby');current=null;}
  function show(el,message) {
    if(current!==el) hide();
    current=el;
    tip.setAttribute('role',message?'alert':'tooltip');
    el.setAttribute('aria-describedby',tip.id);
    tip.textContent=message??tooltips[el.dataset.help];
    tip.hidden=false;
    const r=el.getBoundingClientRect();
    tip.style.left=Math.max(8,Math.min(innerWidth-tip.offsetWidth-12,r.left-32))+'px';
    const y=r.top>tip.offsetHeight+14?r.top-tip.offsetHeight-9:r.bottom+9;
    tip.style.top=Math.max(6,Math.min(innerHeight-tip.offsetHeight-6,y))+'px';
  }
  for(const event of ['focusin','pointerover','click']) root.addEventListener(event,e=>{
    const el=e.target.closest('[data-help]');
    if(el) show(el);
  },{signal});
  for(const event of ['pointerout','focusout']) root.addEventListener(event,e=>{
    if(current===e.target && (event==='focusout'||document.activeElement!==current)) hide();
  },{signal});
  document.addEventListener('pointerdown',e=>{if(e.target!==current)hide();},{signal});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')hide();},{signal});
  window.addEventListener('scroll',hide,{capture:true,signal});
  window.addEventListener('resize',hide,{signal});
  root.addEventListener('input',e=>{
    const input=e.target;
    if(!input.matches('input[data-param]'))return;
    hide();
    try {store.setParam(input.dataset.param,input.valueAsNumber);}
    catch(error){syncSliders(root,store.evaluate());show(input,error.message);}
  },{signal});
}

// Labels refer to the selected historical reference, never a legal determination.
const rightsCue={
  AZ:'Check existing accessory and small-home rights.',CA:'Check duplex and transit parking rules.',CO:'Check accessory and parking laws.',
  CT:'Check parking exceptions.',IA:'Check existing rights under SF 592.',IL:'Check transit parking relief.',
  MA:'Check existing accessory rights.',ME:'Check July 2027 changes.',MT:'Check city coverage of duplex rules.',
  NC:'Check January 2027 changes.',NH:'Check the one-space parking limit.',OR:'Check duplex and parking coverage.',
  TX:'Check subdivision and parking limits.',VT:'Check local duplex provisions.',WA:'Check local adoption dates.',
  MN:'Twin Cities rules already changed.'
};
export function lawText(c,compact=false) {
  if(compact) return rightsCue[c.state.id]??'Check current zoning locally.';
  return c.tierInfo.lawNote || (c.state.id==='MN'?'Minneapolis and Saint Paul have expanded housing rights and removed parking minimums. Check which sites gain a new right.':'This review has no statewide entry here. Check current state and local codes before counting new rights.');
}
export function quality(c,compact=false) {
  const {rawState:r,beyondReported:b}=c;
  if(['DC','MD','PA'].includes(r.id)) {
    const part=(r.singleFamilyStock.attached/r.singleFamilyStock.value*100).toFixed(1)+'%';
    return compact?part+' attached one-unit homes.':part+' of one-unit homes are attached. Check whether rowhouse lots can be redeveloped.';
  }
  if(!r.transit.majorTransitStops) return compact?'0 federal sites. Check local service.':'Zero sites in the federal screen. Ordinary buses and unreported stops are excluded.';
  const pct=(100*b.share).toFixed(1)+'%';
  return compact?pct+' of units estimated beyond reports.':'Census estimated '+pct+' of 2025 authorized units beyond reported counts.';
}
function evidence(c) {
  const {state,rawState:r,inputs,pkg,slower,baselinePace,faster,historyMiss,beyondReported:b}=c;
  const a=pkg.accounting, stock=state.singleFamilyStock;
  const tests=[100,500,1000].map(n=>[n,runScenario(state,{...c.singles.tod.inputs,todUnitsPerStop:n}).difference]);
  const selected=[...c.userSuppliedKeys].map(k=>(labels[k]||observedLabels[k])+(c.exampleKeys.has(k)?' (example)':'')).join(', ');
  const latest=record=>record.permits.reduce((a,b)=>a.year>b.year?a:b).total;
  const rate=inputs.baselineMethod==='latest-year'?'last reported year':'three-year average';
  const wage=r.constructionLabor.medianHourlyWage;
  const ntd=r.transit.majorTransitStops;
  const unit=(value)=>value.toLocaleString('en-US',{maximumFractionDigits:2});
  const stress=runScenario(state,{...inputs,displacement:1.25});
  return `<div class="ev-head"><b>${state.name} · 2027–31</b>
    <p>The model counts private housing units authorized by permit. A duplex counts as two. Permit totals alone don’t tell us how many homes builders finish, how the housing stock or rents change, or what the reforms caused.</p>
    ${selected?'<p class="ev-own"><b>User-supplied for this state</b> · '+selected+'</p>':''}</div>
    <section class="ev-section"><h3>What if builders respond differently?</h3>
    <div class="ev-outcomes">${[['Slower',.5,slower],['Baseline',1,baselinePace],['Faster',1.5,faster]].map(([label,mul,test])=>
      `<div class="${inputs.responseScale===mul?'ev-active':''}"><span>${label} · ${mul}×</span><strong>${delta(test.difference)}</strong></div>`).join('')}</div>
    <p>These sensitivity cases vary builder response only; they are scenario tests, not statistical forecasts. ${c.fasterPinnedByCap?'Both the baseline and faster responses reach the annual limit. ':''}At your setting of ${unit(inputs.responseScale)}×, the change is <b>${delta(pkg.difference)} units</b> compared with ${fmt(pkg.baseline)} without reform.</p>
    <details><summary>Could the gain disappear?</summary><p>If builders don’t respond, the change is zero. Suppose every 100 extra units crowd out 125 planned units, up to each year’s baseline. The change would be <b>${delta(stress.difference)} units</b>. This tests competition for crews and financing. It says nothing about residents having to move.</p></details></section>
    <section class="ev-section"><h3>How well did this baseline fit earlier years?</h3>
    <p class="ev-fact"><strong>${(100*historyMiss).toFixed(1)}%</strong> average absolute miss using the ${rate}</p>
    <p>In eight overlapping tests, we used the original Census figures, skipped one year and projected the next five. We measured each miss as a percentage of actual authorizations, then averaged those percentages regardless of direction. This checks the baseline alone.</p>
    <details><summary>Compare starting levels and coverage</summary>
    <p>Before market adjustments, the latest pace gives ${fmt(latest(state)*5)} units over five years. The 2023–25 average gives ${fmt(c.threeYrBaseline)}. ${c.userSuppliedKeys.has('annualPermits')?'Both include your replacement for 2025.':''}</p>
    <p>The Census Building Permits Survey estimates units in new private buildings. Its 2025 estimate of ${fmt(latest(r))} units includes ${fmt(b.count)} beyond the reported count (${(b.share*100).toFixed(1)}% of the total). The reported count includes supplemental records. The gap does not measure error.</p></details></section>
    <section class="ev-section"><h3>Which inputs deserve a local check?</h3>
    <dl class="ev-records">
      <div><dt>Existing rights</dt><dd>${lawText(c)} The November 2026 review covers only selected laws. ${c.userSuppliedKeys.has('singleFamilyStock')?'Your count of':'The American Community Survey estimate of'} ${fmt(stock.value)} one-unit homes stands in for lots. Check local zoning to see which lots would actually gain new rights.</dd></div>
      <div><dt>All-in budget</dt><dd>${inputs.costPinned?'Your budget':'Borrowed example'} · <b>$${fmt(inputs.constructionCost)} per unit</b>. In the Minneapolis example, only 30% of the budget varies with state construction and extraction wages. The rest stays fixed, so it can miss local differences in land and financing costs.</dd></div>
      <div><dt>Transit coverage</dt><dd>We count <b>${fmt(ntd)} reported rail and bus rapid transit ${ntd===1?'site':'sites'}</b> in the 2025 National Transit Database. ${c.userSuppliedKeys.has('majorTransitStops')?'Your test uses '+fmt(state.transit.majorTransitStops)+(state.transit.majorTransitStops===1?' site. ':' sites. '):''}The federal count excludes ordinary bus stops and unreported stations. ${state.id==='MN'?'Recheck commuter rail service before using this historical list.':''}</dd></div>
    </dl></section>
    <details class="ev-info"><summary>Trace the borrowed cost and feasibility</summary>
      <p>A six-story Minneapolis rental example costs $285,248 per unit with 0.6 parking spaces. Another 0.9 spaces at $32,000 each brings the cost to $314,048. We assume that amount already includes the benchmark fee.</p>
      <p>Using 2025 median hourly pay from the Bureau of Labor Statistics, the starting budget is $314,048 × (70% + 30% × $${wage.toFixed(2)} ÷ $34.90). The 30% wage share is an assumption. Changing parking or fee settings leaves that budget in place.</p>
      <p>The model compares development cost with the median value of existing owner-occupied homes ($${fmt(state.market.medianHomeValue)}) and median monthly gross rent ($${fmt(state.market.medianGrossRent)}). It reduces rent by the vacancy rate (${(state.market.vacancyRate*100).toFixed(1)}%), which includes seasonal homes in the federal data. The resulting ${pkg.marketFeasibility.multiplier.toFixed(2)}× multiplier adjusts builder response. A project’s profitability still depends on its own budget and revenue.</p>
      <p>Higher costs also shrink the share of the budget that fee or parking cuts save. Before limits apply, doubling cost can reduce those responses to a quarter of their original size.</p></details>
    <details class="ev-info"><summary>Trace transit alone and the combined package</summary>
      <p>Assume people can walk half a mile to a station. Count only the extra units zoning would allow and count overlapping station areas once. With five-year uptake at ${unit(inputs.todUptake*100)}%, transit reform alone gives these changes.</p>
      ${tests.map(([n,v])=>`<div class="line">${fmt(n)} extra legal units per site <b>${delta(v)} units</b></div>`).join('')}
      <p>In the selected package, after shared sites and timing, the annual limit removes ${unit(a.capForegone)} requested units. Of ${unit(a.grossInduced)} that remain, ${unit(a.displaced)} replace other planned units, leaving ${delta(pkg.difference)}. We count ${unit(a.demolitionProxy)} assumed teardowns separately.</p>
      <p>With the original settings, the most the package can add is 16% of the five-year baseline. That’s four active years × 25% extra annual capacity × 80% retained ÷ five years at a steady pace. Shared assumptions shape how the reforms rank. Check them before choosing priorities.</p></details>`;
}

export function mountDrawers(store) {
  const dialog=document.createElement('dialog');
  dialog.className='hpl-drawer';
  dialog.setAttribute('aria-labelledby','drawer-title');
  dialog.innerHTML='<div class="line drawer-head"><h2 id="drawer-title"></h2><button aria-label="Close drawer">×</button></div><article></article>';
  document.body.append(dialog);
  const abort=new AbortController();
  bindControls(dialog,store,abort.signal);
  const close=()=>store.openDrawer(null);
  dialog.querySelector('button').onclick=close;
  dialog.oncancel=e=>{e.preventDefault();close();};
  dialog.onclick=e=>{if(e.target===dialog&&e.clientX<dialog.getBoundingClientRect().left)close();};
  let previous;
  function render(c) {
    const name=store.getState().activeDrawer;
    if(!name){dialog.close();previous=null;return;}
    const body=dialog.querySelector('article');
    const advanced=name==='assumptions';
    if(previous!==name) {
      dialog.dataset.panel=name;
      dialog.querySelector('h2').textContent=advanced?'All 26 Underlying Assumptions':'Explore Uncertainty & Data Quality';
      if(advanced) body.innerHTML=`<strong class="live" role="status"></strong>
        <p>Use ⓘ for the reason behind each starting value. Cost stays with this state. Shared edits apply everywhere except where a state has supplied a replacement. The ranges are test limits.</p>
        <p>Cost affects parking and fee responses twice. A higher budget makes savings a smaller share and lowers financial feasibility. Doubling cost can reduce those effects to a quarter before limits.</p>
        ${groups.map(([title,list])=>`<h3>${title}</h3>${list.map(k=>slider(k,true)).join('')}`).join('')}
        <p class="scope"></p>`;
      dialog.scrollTop=0;
      previous=name;
    }
    if(advanced) {
      syncSliders(dialog,c);
      body.querySelector('.live').textContent=c.state.name+' · '+delta(c.pkg.difference)+' authorized units'+(c.inputs.displacement>1?' · Stress test above 100% displacement':'');
      const d=c.pkg.aduScopeDiagnostic;
      body.querySelector('.scope').textContent=d.enabled?fmt(d.additionalUnits)+' additional backyard homes outside the permit measure. Excluded from headline.':'Conversions are separate from the headline. Enable backyard homes and increase this share to test them.';
    } else body.innerHTML=evidence(c);
    if(!dialog.open) dialog.showModal();
  }
  return {render,destroy(){abort.abort();dialog.remove();}};
}
