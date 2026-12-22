import {stateShapes,locations,neighbor} from '../../maps/src/geography.mjs';
import {columnBase} from '../../maps/src/skyline.mjs';
import {fmt,delta,pct} from './drawers.mjs';

// Keep the right margin for the Atlantic coast and the selected-state comparison.
const tabs={VT:[798,80],NH:[863,48],MA:[1010,116],RI:[1010,156],CT:[1010,196],
  NJ:[1010,236],DE:[1010,276],MD:[1010,316],DC:[1010,356],HI:[259,584]};
const centers={...columnBase,...tabs,ME:[927,92],PA:[808,223],WV:[760,283],VA:[830,305],
  AR:[553,391],OK:[481,377],IL:[608,264],IN:[667,265],OH:[727,247],TN:[667,360],AL:[675,436],GA:[735,439],SC:[790,396],
  FL:[793,529],NE:[433,239],NC:[823,353],MS:[615,429],KY:[689,320],LA:[555,472]};

export function mountMap(root,states,store,signal) {
  const shapes=stateShapes(states);
  const lands=[],lines=[],labels=[];
  for(const {id} of states) {
    const [x,y]=centers[id];
    lands.push(`<path class="land" role="button" data-state="${id}" fill-rule="evenodd" d="${shapes.get(id).d}"><title></title></path>`);
    if(tabs[id]) lines.push(`<path d="M${locations[id].join(' ')} L${x} ${y}"/><circle cx="${locations[id][0]}" cy="${locations[id][1]}" r="3"/>`);
    labels.push(`<g data-state="${id}" class="abbr ${tabs[id]?'callout':''}" transform="translate(${x} ${y})">
      <title></title><rect class="hit" x="-28" y="-16" width="56" height="32" rx="6"/>
      <rect class="column" data-state="${id}" x="-24" width="9" rx="2"/>
      <text y="8" text-anchor="middle">${id}</text></g>`);
  }
  root.innerHTML=`<p class="map-hint">Swipe across the map to see all 51 jurisdictions.</p>
    <div class="map-scroll"><svg class="usmap" viewBox="-5 -8 1053 638" role="group" aria-label="Select a state. Use arrows to navigate and Enter to choose.">
    ${lands.join('')}<path class="rim"/><g class="leaders">${lines.join('')}</g>
    <g aria-hidden="true">${labels.join('')}</g></svg></div>
    <div class="pair" role="group" aria-label="Five-year units on a local scale, baseline versus with reform"></div>`;
  const svg=root.querySelector('svg');
  const viewport=svg.parentElement;
  function reveal(label){
    if(!label||!viewport.clientWidth||viewport.scrollWidth<=viewport.clientWidth)return;
    const box=viewport.getBoundingClientRect(), target=label.getBoundingClientRect();
    if(target.left<box.left+5||target.right>box.right-5)
      viewport.scrollLeft+=target.left+target.width/2-box.left-box.width/2;
  }
  const resize=new ResizeObserver(()=>reveal(svg.querySelector('.abbr.chosen')));
  resize.observe(viewport);
  signal.addEventListener('abort',()=>resize.disconnect(),{once:true});
  const refs=states.map(({id,name})=>({id,name,path:svg.querySelector('.land[data-state="'+id+'"]'),
    label:svg.querySelector('.abbr[data-state="'+id+'"]'),bar:svg.querySelector('.column[data-state="'+id+'"]')}));
  // Carry keyboard focus to the enlarged label too. DC's path can be
  // smaller than a focus outline at this scale.
  for(const {label,path} of refs){
    path.addEventListener('focus',()=>{
      label.classList.toggle('key-focus',path.matches(':focus-visible'));
      if(path.matches(':focus-visible'))reveal(label);
    },{signal});
    path.addEventListener('blur',()=>label.classList.remove('key-focus'),{signal});
  }
  svg.addEventListener('click',e=>{
    const id=e.target.closest('[data-state]')?.dataset.state;
    if(id) store.setStateId(id);
  },{signal});
  svg.addEventListener('keydown',e=>{
    const id=e.target.dataset.state;
    if(!id)return;
    if(e.key.startsWith('Arrow')){
      e.preventDefault();
      svg.querySelector('.land[data-state="'+neighbor(id,e.key)+'"]').focus({preventScroll:true});
    }else if(['Enter',' '].includes(e.key)){e.preventDefault();store.setStateId(id);}
  },{signal});
  return rows=>{
    const {stateId,mapMode}=store.getState(), shaded=mapMode==='shaded';
    svg.classList.toggle('shaded',shaded);
    const maxRate=Math.max(...[...rows.values()].map(r=>Math.abs(r.pct)));
    const peak=[.16,.25,.5,.75,1].find(n=>maxRate<=n+1e-10)??maxRate;
    svg.querySelector('.rim').setAttribute('d',shapes.get(stateId).d);
    for(const {id,name,path,label,bar} of refs) {
      const r=rows.get(id), selected=id===stateId, scale=Math.abs(r.pct)/peak, h=28*scale;
      const hue=r.difference<0?12:174;
      const fill=selected&&!shaded?`hsl(42 97% ${90-scale*26}%)`:`hsl(${hue} 55% ${96-scale*(shaded?64:22)}%)`;
      for(const el of [path,bar]) {
        el.dataset.value=r.difference;
        el.dataset.pct=r.pct;
        el.dataset.height=h;
      }
      bar.setAttribute('height',h);
      bar.setAttribute('y',14-h);
      bar.setAttribute('fill',`hsl(${hue} 78% ${44-24*scale}%)`);
      path.setAttribute('fill',fill);
      path.setAttribute('aria-pressed',selected);
      path.setAttribute('tabindex',selected?'0':'-1');
      const changed=selected&&!label.classList.contains('chosen');
      label.classList.toggle('chosen',selected);
      if(changed)reveal(label);
      label.classList.toggle('dark',shaded&&scale>.65);
      const text=name+' · '+delta(r.difference)+' units ('+pct(r.pct)+')'+(r.hasOverrides?' · Local inputs':'');
      path.setAttribute('aria-label',text);
      path.firstElementChild.textContent=label.firstElementChild.textContent=text;
      label.querySelector('text').setAttribute('x',shaded?0:6);
    }
    const r=rows.get(stateId), max=Math.max(1,r.baseline,r.total);
    root.querySelector('.pair').innerHTML=`<b>${stateId} · 5 years</b><div>
      ${[r.baseline,r.total].map((n,i)=>`<div><strong class="${n>=1e6?'large':''}">${fmt(n)}</strong><i data-value="${n}" style="height:${n/max*100}%"></i>
      <span>${i?'Reform':'Baseline'}</span></div>`).join('')}</div>`;
    return peak;
  };
}
