import {states} from '../../maps-v3/src/cases.mjs';
import {icon,escapeText} from '../../maps/src/format.mjs';
import {POLICY_META,POLICY_ORDER} from './state.mjs';
import {packageExplanation} from './tooltips.mjs';
import {bindControls,info,slider,syncSliders,fmt,pct,delta,lawText,quality,mountDrawers} from './drawers.mjs';
import {mountMap} from './atlas.mjs';
import {createTour} from './tour.mjs';

const cards={
  adu:['home','Allow an accessory dwelling unit on a one-home lot.','aduEligibleShare','aduUptake','aduNonBpsShare'],
  middle:['multi','Allow a small building where only one home is legal.','middleEligibleShare','middleUptake','middleUnits'],
  tod:['train','Allow more homes within half a mile of transit.','todUnitsPerStop','todUptake','todOverlapShare'],
  parking:['car','Let builders choose how many spaces to provide.','parkingAffectedShare','requiredParking','voluntaryParking','parkingCost'],
  fees:['receipt','Lower development fees for each new home.','baselineFee','feeReductionShare','costElasticity']
};
const step=(i,title)=>`<h2><span class="step">${i}</span>${title}</h2>`;
function card(id) {
  const [glyph,summary,k1,k2,...extra]=cards[id],meta=POLICY_META[id];
  return `<article class="policy" data-policy="${id}" style="--accent:${meta.color}">
    <div class="line"><h3>${icon(glyph)}${meta.label}</h3>
    <label class="switch"><input type="checkbox" aria-label="Include ${meta.label}" data-toggle="${id}"><span></span></label></div>
    <p${id==='tod'?' class="stations"':''}>${summary}</p>
    <div class="twins">${slider(k1)}${slider(k2)}</div>
    <div class="card-more"><span class="lift"></span>
      <details><summary>More settings</summary>${extra.map(k=>slider(k)).join('')}
        ${id==='adu'?'<small id="conversions"></small>':''}
        ${id==='tod'?'<small>Within half a mile of reported rail or bus rapid transit sites. Count only extra capacity above current rules and assign shared areas once. The starting 100 units per site is illustrative.</small>':''}
      </details>
    </div>
  </article>`;
}
const segment=(key,title,choices)=>`<div class="seg" role="group" aria-label="${title}">${Object.entries(choices).map(([v,t])=>`<button data-${key}="${v}">${t}</button>`).join('')}</div>`;
function workspace() {
  return `<header class="mast"><div class="line"><div class="brand"><svg aria-hidden="true" width="26" height="23" viewBox="0 0 40 36" fill="currentColor"><path d="M1 13 15 2l14 11v20H18V20h-6v13H1z"/><path opacity=".56" d="M20 2L23 0l16 12v21h-7V11z"/></svg> Housing Policy Lab</div>
    <button class="primary" data-tour>${icon('play',15)} Click here for site tour</button>
    <div class="mast-tools">
      <span class="badge">Private housing units authorized by building permits · <span style="white-space:nowrap">2027–31</span></span>
    <button data-reset title="Reset shared assumptions and this state's local numbers">${icon('history',15)} Reset</button></div></div>
    <div class="story"><h1>How much housing could zoning and cost reforms add?</h1><p>Test five state housing reforms against a 5-year baseline in all 50 states and DC.</p></div></header>
    <section class="pick" data-step="1">${step(1,'Pick a state')}<select aria-label="Pick a state" id="state">${states.map(st=>`<option value="${st.id}">${st.name}</option>`).join('')}</select>
    <div id="highlights"></div><div id="step1-extra-action"></div></section>
    <div class="national-feedback" hidden><span role="status"></span><button data-undo>Undo reset</button><button aria-label="Close message" data-close-message>×</button></div>
    <div class="workspace">
      <section class="build" data-step="2"><div>${step(2,'Build & tune reforms')}<p>Toggle reforms nationwide. Each card previews its standalone impact.</p></div>
        ${POLICY_ORDER.map(card).join('')}</section>
      <section class="panel impact" data-step="3">
        <div class="impact-head">${step(3,'5-year impact vs. baseline')}
          <div id="result" aria-live="polite" aria-atomic="true"></div>
          ${segment('metric','Chart measure',{total:'Total vs. baseline',added:'Added units only',pct:'% change'})}
        </div>
        <div id="bars"></div>
        <section class="why-package">
          <h3>Why combined policies differ from adding them up</h3>
          <p>Because reforms overlap on the same lots and near transit, the model avoids double-counting and applies one shared annual building cap.</p>
          <details><summary>See the math <span id="gap"></span></summary><div id="explain"></div></details>
        </section>
        <p class="teardowns"></p>
      </section>
      <div class="right">
        <section class="panel map">
          <div class="map-head"><h2>A national view</h2><div class="mapkey"></div>
            ${segment('mode','Map mode',{columns:'Columns',shaded:'Shaded'})}</div>
          <div class="atlas"></div>
          <div class="map-bottom"><div class="annotation"></div><div id="map-footer-cta"></div></div>
        </section>
        <section class="panel market" data-step="4">
          <div class="line market-head">${step(4,'Market, cost & evidence')}
            <div class="method">Baseline pace ${segment('method','Baseline pace',{'latest-year':'2025','mean-last-three':'3-yr avg'})}</div>
          </div>
          <div class="market-controls">
            <div class="line pace"><div><b>Builder response ${info('responseScale')}</b></div>
              ${segment('pace','Builder response',{slower:'Slower 0.5×',baseline:'Baseline 1×',faster:'Faster 1.5×'})}</div>
            <div class="pace-note" role="status"></div>
            <div class="cost">
              ${slider('constructionCost')}
              <div class="cost-actions"><button data-enter aria-expanded="false">Enter exact cost</button><button data-restore>Restore</button></div>
              <form hidden><label>$ <input type="number" aria-label="Development cost in dollars" min="100000" max="1000000" step="any" required></label>
                <button class="primary">Apply</button> <button type="button" data-cancel>Cancel</button><p role="alert"></p></form>
              <p>Starting costs adapt a Minneapolis benchmark (30% adjusted by state wages). Replace it with your state's actual construction cost if you have it.</p>
            </div>
            <div class="timing">${slider('capacityCap')}${slider('lagYears')}</div>
          </div>
          <div class="checks"><div><b>Baseline backtest error</b><p id="miss"></p></div>
            <div><b>Existing laws</b><p id="law"></p></div>
            <div><b>Local data check</b><p id="quality"></p></div></div>
          <div class="actions"><button class="primary" data-drawer="uncertainty">${icon('book',16)} Explore Uncertainty & Data Quality</button>
          <button data-drawer="assumptions">${icon('settings',16)} All 26 Underlying Assumptions</button></div>
        </section>
      </div>
    </div>
    <footer>Model 1.3.0 · Measures permitted private housing units — not finished homes, net stock, rents, or causal proof. Shared settings apply nationwide unless overridden for a state.</footer>`;
}

const ratio=r=>r.baseline?r.difference/r.baseline:0;
function capNotice(inputs,fasterOnly) {
  const cap=inputs.capacityCap.toLocaleString('en-US',{style:'percent',maximumFractionDigits:6});
  const label=fasterOnly?'Annual building cap reached at faster response':'Annual building cap reached';
  return `<span class="warning">${label}</span> Extra requests above ${cap} of the annual baseline drop out because crews, financing and infrastructure are limited.`;
}
const decimal=n=>n&&Math.abs(n)<.005?delta(n):n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const unitCount=n=>n>0&&n<.5?delta(n).slice(1):fmt(n);

// All rows share one scale including both response scenarios. In a stress case
// all changes are nonpositive, so added-unit and percent bars start on the right.
function chart(c,s) {
  const {pkg,singles,singleRanges}=c;
  const total=s.metric==='total',percent=s.metric==='pct';
  const reverse=!total&&c.inputs.displacement>1;
  const amount=r=>total?r.reform:percent?ratio(r):r.difference;
  const value=n=>escapeText(total?unitCount(n):percent?pct(n):delta(n));
  const rows=[
    ['Baseline · no reforms',{...pkg,reform:pkg.baseline,difference:0},'base',null],
    ['Combined package',pkg,'package',c],
    ...POLICY_ORDER.map(k=>[k==='middle'?'Allow 2–6 homes':POLICY_META[k].label,singles[k],k,singleRanges[k]])
  ];
  const peak=Math.max(...rows.flatMap(([,r,,range])=>
    (range?[r,range.slower,range.faster]:[r]).map(test=>Math.abs(amount(test)))))||1;
  const width=n=>Math.abs(n)/peak*100;
  const axis=(reverse?'−':'')+(percent?pct(peak).slice(1):unitCount(peak)+(peak===1?' unit':' units'));
  const falling=c.inputs.displacement>1;
  const reference=total&&falling?'<i class="reference"></i>Baseline':'';
  const legend=`<div class="legend">
    ${total&&!falling?'<span><i class="base-key"></i>Baseline</span>':''}
    <span><i class="change-key${falling?' decrease':''}"></i>${falling?(total?'Reform total':'Decrease'):'Change'}</span>
    ${reference?'<span>'+reference+'</span>':''}<span><i class="range-key"></i>Slower to faster</span></div>`;
  const bars=rows.map(([label,r,key,range])=>{
    const meta=POLICY_META[key],off=meta&&!s.policies[key],v=amount(r);
    const base=total?width(Math.min(r.baseline,r.reform)):0;
    const diff=total?width(Math.max(0,r.difference)):width(v);
    const color=r.difference<0?'#ad432e':meta?.color??'#007c70';
    const slow=range?amount(range.slower):v, fast=range?amount(range.faster):v;
    const x=(reverse?100:0)+Math.min(slow,fast)/peak*100;
    const title=label+(meta?' alone':'')+' · '+value(v)+(range?' · Slower '+value(slow)+' · Faster '+value(fast):'');
    return `${key===POLICY_ORDER[0]?'<div class="alone-heading">Each reform on its own</div>':''}
      <div class="row ${off?'off':''} ${key}" data-key="${key}" data-value="${v}" data-scale="${peak}"
        title="${title}" role="img" aria-label="${title}${off?' · Off in package':''}">
        <div class="line"><span>${label}${off?' · Off':''}</span><b>${value(v)}${total&&key!=='base'?'<small>'+escapeText(delta(r.difference))+'</small>':''}</b></div>
        <div class="track${reverse?' reverse':''}">
          <i data-part="base" style="width:${base}%${total&&r.difference<0?';background:'+color:''}"></i><i data-part="change" style="background:${color};width:${diff}%"></i>
          ${total&&falling?'<i class="baseline-marker" style="left:'+width(r.baseline)+'%"></i>':''}
          ${range?`<i class="whisker" data-slower="${slow}" data-faster="${fast}" style="left:${x}%;width:${width(fast-slow)}%"${slow===fast?' hidden':''}></i>`:''}
        </div>
      </div>`;
  }).join('');
  return legend+bars+`<div class="line axis"><span>${reverse?escapeText(axis):'0'}</span><span>${reverse?'0':escapeText(axis)}</span></div>`;
}

function cue(c) {
  const {id}=c.state;
  if(id==='CA'||id==='NY')return c.inputs.costPinned?'Using your local cost.':'Borrowed Minneapolis cost.';
  if(['DC','MD','PA','HI','ME','NJ','MS'].includes(id))return quality(c,true);
  if(!c.state.transit.majorTransitStops)return 'No qualifying transit sites in this scenario.';
  if(c.tierInfo.lawNote)return 'Check existing rights before counting new ones.';
  if(id==='MN')return 'Twin Cities examples inform costs and project size.';
  return fmt(c.state.transit.majorTransitStops)+' transit sites · Check local zoning.';
}

// Compare only enabled standalones. Displaced permits are bounded separately
// in each year and each scenario, including at more than 100% displacement.
function accounting(c) {
  const a=c.pkg.accounting;
  const enabled=POLICY_ORDER.filter(k=>c.inputs[k]).map(k=>c.singles[k].accounting);
  const sum=key=>enabled.reduce((n,row)=>n+row[key],0);
  const requests=sum('grossInduced')+sum('capForegone');
  const jointRequests=a.grossInduced+a.capForegone;
  const line=(label,n,adjustment=false)=>{
    if(adjustment&&Math.abs(n)<1e-8)n=0; // remove subtraction noise at equal totals
    const sign=adjustment&&n>=.005?'+':'';
    return `<div class="line"><span>${label}</span><b>${sign}${escapeText(decimal(n))}</b></div>`;
  };
  return line('Sum of enabled reforms separately',c.allFiveSum)
    +line('Combined package',c.pkg.difference)+line('Difference (sum minus package)',Math.abs(c.gapVsSum)<1e-8?0:c.gapVsSum)
    +'<p>Add these effects to the separate total to reach the package. A positive effect from displacement means fewer other units were lost.</p>'
    +line('Overlap &amp; combined-savings cap',jointRequests-requests,true)
    +line('Shared annual building cap',sum('capForegone')-a.capForegone,true)
    +line('Change in crowded-out projects',sum('displaced')-a.displaced,true)
    +`<p>In the package, ${decimal(jointRequests)} requests minus ${decimal(a.capForegone)} above the limit leave ${decimal(a.grossInduced)} gross units. Subtract ${decimal(a.displaced)} displaced units for ${decimal(c.pkg.difference)}. Figures round separately.</p>`
    +packageExplanation(c.state.name,c.capActive)
    +'<p>The response tests use 0.5× and 1.5× with the same delay and baseline. These are scenarios with no assigned probability. Custom responses can fall outside this span.</p>'
    +(c.fasterPinnedByCap?'<p><b>Why Faster matches the baseline response.</b> Both runs reach the annual building cap and show the same rounded change. The no-reform baseline is a separate comparison.</p>':'')
    +'<table class="range-table"><caption>Five-year change in authorized units</caption><thead><tr><th scope="col">Scenario</th><th scope="col">Slower</th><th scope="col">Faster</th></tr></thead><tbody>'
    +[['Package',c],...POLICY_ORDER.map(k=>[POLICY_META[k].short+' alone',c.singleRanges[k]])]
       .map(([label,test])=>`<tr><th scope="row">${label}</th><td>${escapeText(delta(test.slower.difference))}</td><td>${escapeText(delta(test.faster.difference))}</td></tr>`).join('')
    +'</tbody></table>';
}

function renderResults(q,c,s) {
  const {pkg,state,inputs,slower,faster}=c;
  const name=state.name, change=escapeText(delta(pkg.difference)+' units ('+pct(ratio(pkg))+')');
  const localCount=c.userSuppliedKeys.size;
  const examples=c.exampleKeys.size;
  const sample=examples?' · '+examples+(examples===1?' example':' examples'):'';
  const localBadge=localCount?`<span class="user-badge">${localCount} user-supplied ${localCount===1?'number':'numbers'}${sample}</span>`:'';
  const enabled=POLICY_ORDER.filter(k=>inputs[k]).length;
  q('#state').value=state.id;
  q('#highlights').innerHTML=`<span>5-year baseline <b>${escapeText(unitCount(pkg.baseline))} units</b></span>
    <span>Package change <b>${change}</b></span>${localBadge}<span class="cue">${cue(c)}</span>`;
  q('#result').innerHTML=`<div class="result-caption">${name} · ${enabled} of 5 reforms on · 2027–31 ${localBadge}</div>
    <div class="headline${pkg.difference<0?' loss':''}"><strong>${escapeText(delta(pkg.difference))}</strong> ${pkg.difference?'permitted units':'units above baseline'} <b>${escapeText(pct(ratio(pkg)))}</b></div>
    <div class="response-range">Slower to faster <b>${escapeText(delta(slower.difference))} to ${escapeText(delta(faster.difference))}</b></div>`;
  q('#bars').innerHTML=chart(c,s);
  q('.teardowns').innerHTML=`<b>Assumed teardowns · ${escapeText(unitCount(pkg.accounting.demolitionProxy))}</b> homes. Permit totals count replacements without subtracting homes removed.`;
  const gap=Math.abs(c.gapVsSum)<1e-8?0:c.gapVsSum;
  q('#gap').textContent=gap?'Sum minus package · '+(Math.abs(gap)<.005?delta(gap):decimal(gap)):'Same as the sum';
  q('#explain').innerHTML=accounting(c);
  for(const k of POLICY_ORDER) {
    const el=q('[data-policy="'+k+'"]');
    el.querySelector('input').checked=s.policies[k];
    el.classList.toggle('off',!s.policies[k]);
    el.querySelector('.lift').textContent=delta(c.singles[k].difference)+' alone';
  }
  const diagnostic=pkg.aduScopeDiagnostic;
  q('#conversions').textContent=diagnostic.enabled?unitCount(diagnostic.additionalUnits)+' additional backyard homes outside the permit measure.':'Conversions are excluded from the headline.';
  const stops=state.transit.majorTransitStops;
  const ownStops=c.userSuppliedKeys.has('majorTransitStops');
  q('.stations').textContent=stops?'Raise the legal limit near '+fmt(stops)+(ownStops?' user-supplied':' reported')+' transit sites.':
    (ownStops?'0 stations entered.':'0 federally reported qualifying sites.')+' No change.';
  q('[data-restore]').hidden=!inputs.costPinned;
  q('.pace-note').innerHTML=[
    c.capActive||faster.accounting.capForegone>0?capNotice(inputs,!c.capActive):'',
    ![.5,1,1.5].includes(inputs.responseScale)?'Custom · '+inputs.responseScale+'×':'',
    inputs.displacement>1?'Displacement over 100%':''
  ].filter(Boolean).join('<br>');
  q('.pace-note').title=c.fasterPinnedByCap?'Baseline and Faster both reach the annual building cap and show the same rounded change.':'';
  q('#miss').textContent=(100*c.historyMiss).toFixed(1)+'% average error in 8 past tests.';
  q('#law').textContent=lawText(c,true);
  q('#quality').textContent=quality(c,true);
}

export function mountNationalView(container,{store}) {
  container.classList.add('national');
  container.innerHTML=workspace();
  const q=sel=>container.querySelector(sel);
  const controller=new AbortController(),signal=controller.signal;
  const drawMap=mountMap(q('.atlas'),states,store,signal);
  const drawers=mountDrawers(store);
  bindControls(container,store,signal);
  const tour=createTour({id:'national-tour',steps:[
    {target:q('.pick'),title:'Pick a state',body:'Select any state here or on the map. The baseline projects recent building-permit pace over five years (counting total units — so a duplex counts as two).'},
    {target:q('.build'),title:'Build & tune reforms',body:'Turn reforms on or off and adjust the sliders. Each card shows that policy on its own; click ⓘ to see where each default comes from.'},
    {target:()=>innerWidth>1150&&q('.impact').offsetHeight<innerHeight-25?q('.impact'):q('.impact-head'),title:'Compare the five-year change',body:'Start with the combined package bar, or switch to "Added units only" to compare reforms up close. The range brackets test slower (0.5×) and faster (1.5×) builder responses.'},
    {target:()=>q('.market').offsetHeight<innerHeight-320?q('.market'):q('.market-controls'),title:'Test the market and evidence',body:"Replace the default Minneapolis-based construction cost with your state's actual cost per unit, or adjust timing and annual building limits. Cost edits stay local to this state; open the drawers below to inspect data quality and all 26 settings."}
  ]});
  function openTour(){tour.start();}
  function render() {
    const s=store.getState(), c=store.evaluate();
    renderResults(q,c,s);
    syncSliders(container,c);
    const results=store.evaluateAllStates(), peak=drawMap(results);
    const unchanged=[...results.values()].every(row=>row.difference===0);
    const down=c.inputs.displacement>1;
    q('.mapkey').innerHTML=unchanged?'No change · 0.0%':`<i class="${down?'decrease':''}"></i>${down?'Decrease':'Increase'} · 0–${(peak*100).toFixed(1)}%`;
    q('.mapkey').title=(s.mapMode==='columns'?'Column height':'Shade')+' shows the package change as a share of each state’s baseline. Choose a state for details.';
    q('.annotation').innerHTML=`<b>${c.state.name}</b> · ${escapeText(unitCount(c.pkg.baseline))} → ${escapeText(unitCount(c.pkg.reform))} <strong>${escapeText(pct(ratio(c.pkg)))}</strong>`;
    const active={metric:s.metric,mode:s.mapMode,method:s.baselineMethod,pace:({.5:'slower',1:'baseline',1.5:'faster'})[c.inputs.responseScale]};
    for(const [key,v] of Object.entries(active)) for(const b of container.querySelectorAll('[data-'+key+']')) b.setAttribute('aria-pressed',b.dataset[key]===v);
    drawers.render(c);
  }
  const note=q('.national-feedback');
  let previous;
  function message(text,before=null){
    previous=before;
    note.hidden=!text;
    note.querySelector('span').textContent=text;
    q('[data-undo]').hidden=!before;
  }
  const trouble=e=>e.message+' Reduce required spaces or cost per space, or raise the affected state’s cost per unit.';
  function reset(){
    const before=store.getState();
    store.resetAll();
    message('Reset shared settings and local values for '+store.getRawState().name+'.',before);
  }
  function undo(){
    if(previous)store.restoreSnapshot(previous);
    q('[data-reset]').focus();
  }
  const actions={tour:openTour,reset,undo,closeMessage:()=>message(''),metric:store.setMetric,mode:store.setMapMode,
    pace:store.setResponsePreset,restore:store.restoreBorrowedCost,method:store.setBaselineMethod,drawer:store.openDrawer};
  q('#state').onchange=e=>store.setStateId(e.target.value);
  container.addEventListener('change',e=>{
    if(e.target.dataset.toggle)store.togglePolicy(e.target.dataset.toggle,e.target.checked);
  },{signal});
  container.addEventListener('click',e=>{
    const button=e.target.closest('button');
    if(!button)return;
    for(const [key,fn] of Object.entries(actions)) if(key in button.dataset){
      try {fn(button.dataset[key]);}
      catch(error){message(trouble(error));}
    }
  },{signal});
  const form=q('.cost form'), dollars=form.querySelector('input');
  function editCost(show) {
    q('[data-enter]').setAttribute('aria-expanded',show);
    form.hidden=!show;
    form.querySelector('[role=alert]').textContent='';
    if(show) {
      dollars.value=store.getEffectiveInputs().constructionCost;
      dollars.select();
    }
  }
  q('[data-enter]').onclick=()=>editCost(form.hidden);
  const cancel=()=>{editCost(false);q('[data-enter]').focus();};
  q('[data-cancel]').onclick=cancel;
  form.onkeydown=e=>{if(e.key==='Escape')cancel();};
  form.onsubmit=e=>{
    e.preventDefault();
    try{store.setParam('constructionCost',dollars.valueAsNumber);q('[data-enter]').focus({preventScroll:true});}
    catch(error){form.querySelector('[role=alert]').textContent=trouble(error);}
  };
  const unsubscribe=store.subscribe(()=>{message('');editCost(false);render();});
  render();
  return {render,openTour,destroy(){unsubscribe();controller.abort();drawers.destroy();tour.destroy();container.replaceChildren();}};
}
