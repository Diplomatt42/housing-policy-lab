import {locations} from './geography.mjs';
import {clamp, show, compact, escapeText} from './format.mjs';

// Slight offsets in the interior keep neighboring bars in different vertical
// lanes. Small coastal states have individual leader lines to a wider margin.
export const skylineTabs = {
  VT:[806,83], NH:[864,54], MA:[969,147], RI:[1006,185], CT:[1042,228],
  NJ:[957,273], DE:[997,313], MD:[1036,353], DC:[945,400]
};
export const columnBase = {
  ...locations,...skylineTabs,
  WA:[122,64], OR:[92,136], ID:[190,153], MT:[275,102],
  WY:[302,189], CO:[333,287], UT:[227,265], AZ:[200,378], NM:[305,389],
  ND:[437,104], SD:[409,171], NE:[436,237], KS:[465,306], OK:[491,377],
  MN:[512,133], WI:[591,159], IA:[539,227], MO:[565,304], AR:[539,391],
  LA:[567,468], IL:[617,262], IN:[668,265], MI:[694,180],
  MS:[616,423], AL:[672,424], TN:[643,364], OH:[724,255], KY:[698,318],
  WV:[768,276], VA:[795,303], NC:[823,355], SC:[769,402], GA:[731,426], FL:[791,528],
  PA:[821,221], NY:[848,177], ME:[918,99]
};

export function columnScale(ctx) {
  const peak = ctx.highest;
  const order = 10 ** Math.floor(Math.log10(peak || 1));
  const ceiling = [1,1.5,2,2.5,3,4,5,6,7,8,9,10].find(f => f*order>=peak)*order;
  return {ceiling:ceiling || 1,height:94};
}

export function columnGeometry(row,metric,scale) {
  const [x,y] = columnBase[row.state.id];
  const h = Math.abs(row[metric])/scale.ceiling*scale.height;
  return {id:row.state.id,x,y,h,top:y-5-h};
}

export function column(g,active,negative) {
  const {id,x,y,h} = g;
  if (h===0) return '';
  const [color,light,edge] = active ? ['#07514c','#4f9587','#043533'] :
    negative ? ['#ad304a','#e77d8f','#7f1c3e'] : ['#eb6527','#ffac71','#ac411b'];
  const w=active?12:10;
  const side = Math.min(3,h*.2);
  const cut = Math.min(5,side*2);
  return `<g data-state="${id}" data-height="${h}" class="tower" transform="translate(${x} ${y-5})" aria-hidden="true">
    <g class="shaft">
    <path d="M-7 0h${w}l${Math.min(24,h*.33)} -${side*1.6}h-${w}z" fill="#6b491d" opacity=".18"/>
    <rect x="-7" y="${-h}" width="${w}" height="${h}" fill="${color}"/>
    <path d="M${w-7} 0l${cut}-${side}v-${h}l-${cut} ${side}z" fill="${edge}"/>
    <path d="M-7 ${-h}l${cut}-${side}h${w}l-${cut} ${side}z" fill="${light}"/>
    </g></g>`;
}

function intersects(a,b) {
  return Math.abs(a.x-b.x)<(a.w+b.w)/2+4 && Math.abs(a.y-b.y)<(a.h+b.h)/2+3;
}

// Fit captions into open space around the columns, including at the coast.
// Prefer a short connector, then horizontal centering. No label covers a bar.
function reserve(candidates,g,occupied,required) {
  for (const plan of candidates) {
    const {width:w,height:h} = plan;
    const places = [];
    const step = required ? 14 : 12;
    for (let col=-16;col<=16;col++) {
      for(let rank=0;rank<=(required?16:6);rank++) {
        const x = clamp(g.x+col*step,w/2+5,1060-w/2);
        const y = g.top-15-h/2-rank*step;
        if (y-h/2>=-109) places.push({x,y,w,h});
        const lower = g.y+31+h/2+rank*step;
        if (lower+h/2<627) places.push({x,y:lower,w,h});
      }
    }
    const score = p=>Math.abs(g.x-p.x) + (p.y<g.top?g.top-p.y:(p.y-g.y+45));
    const best = places.filter(p=>!occupied.some(o=>intersects(o,p))).sort((a,b)=>score(a)-score(b))[0];
    if (best && (required || score(best)<80)) {
      occupied.push(best);
      return {...best,...plan};
    }
  }
  return null;
}

export function skylineLabels(ctx,geometries) {
  const occupied = [...geometries.values()].flatMap(g=>[
    {x:g.x,y:g.top+g.h/2-2,w:18,h:g.h+5},
    {x:g.x,y:g.y+9,w:29,h:19}
  ]);
  const lead = ctx.active;
  const top = [...ctx.rows.values()].sort((a,b)=>Math.abs(b[ctx.metric])-Math.abs(a[ctx.metric]));
  const others = ctx.s.topLabels && ctx.highest>0 ? top.slice(0,3).filter(r=>r!==lead) : [];
  const labels=[];
  for(const r of [lead,...others]) {
    const g=geometries.get(r.state.id);
    const primary=r===lead;
    const v=r[ctx.metric];
    const value=show(v,ctx.metric);
    const name=r.state.name;
    const brief = Math.abs(v)<1 ? value : compact(Math.round(v/100)*100,ctx.metric==='rate');
    const small = ctx.metric==='rate'||Math.abs(v)<1000 ? value : brief;
    const plans=primary ? [
      {width:Math.max(144,name.length*11+28,value.length*17+28),height:68,name,value},
      {width:Math.max(140,value.length*14+30),height:60,name:g.id,value}
    ] : [{width:Math.max(55,small.length*10+12),height:25,name:'',value:small}];
    const p=reserve(plans,g,occupied,primary);
    if(!p) continue;
    labels.push({...p,id:g.id,primary,g});
  }
  return labels;
}

export function skylineCaption(label) {
  const {g,x,y,w,h,name,value,primary} = label;
  const upper = y<g.top;
  const startY = upper ? g.top-4 : g.y+20;
  const finishY = y + (upper?1:-1)*h/2;
  const finishX = clamp(g.x,x-w/2+10,x+w/2-10);
  return `<g class="map-callout ${primary?'main-callout':'peak'}" aria-hidden="true">
    <path d="M${g.x} ${startY} L${finishX} ${finishY}" stroke="${primary?'#074940':'#b64515'}" stroke-width="1.7" fill="none"/>
    <g transform="translate(${x} ${y})">
    <rect x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx="${primary?8:4}" fill="${primary?'#074940':'#fff7e9'}"/>
    ${primary?`<text y="-13" fill="#dcf7e7" class="tower-state">${name}</text>`:''}
    <text y="${primary?13:1}" fill="${primary?'#fff':'#883416'}">${escapeText(value)}</text>
    </g></g>`;
}
