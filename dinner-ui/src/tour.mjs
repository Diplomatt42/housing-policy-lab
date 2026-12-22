// Steps accept a selector, element or resolver in target and a title + body.
export function createTour({id,steps,onComplete,onSkip}) {
  const dialog=document.createElement('dialog');
  dialog.id=id;
  dialog.className='hpl-tour';
  dialog.setAttribute('aria-labelledby',id+'-heading');
  dialog.setAttribute('aria-describedby',id+'-description');
  dialog.innerHTML=`<div class="spot"></div><section>
    <div class="line"><b></b><button data-x aria-label="Close tour">×</button></div>
    <h2 id="${id}-heading"></h2><p id="${id}-description"></p>
    <div class="line"><button data-skip>Skip tour</button><span>
    <button data-back>Back</button> <button class="primary" data-next></button></span></div>
    </section>`;
  document.body.append(dialog);
  const get=q=>dialog.querySelector(q);
  let index=0, target, origin, beforeY;
  function place() {
    if(!dialog.open) return;
    const r=target?.getBoundingClientRect()??{left:0,right:0,top:0,bottom:0,width:0,height:0};
    const card=get('section'), w=card.offsetWidth,h=card.offsetHeight;
    const fit=(n,max)=>Math.max(10,Math.min(n,max-10));
    Object.assign(get('.spot').style,{left:r.left-4+'px',top:r.top-4+'px',width:r.width+8+'px',height:r.height+8+'px'});
    let x=r.left+(r.width-w)/2,y=r.bottom+18;
    if(y+h>innerHeight-10) {
      if(r.top>h+24) y=r.top-h-18;
      else if(r.right+w+28<innerWidth || r.left>w+28) {
        x=r.right+w+28<innerWidth?r.right+18:r.left-w-18;
        y=Math.max(30,r.top+30);
      } else y=innerHeight-h-12;
    }
    Object.assign(card.style,{left:fit(x,innerWidth-w)+'px',top:fit(y,innerHeight-h)+'px'});
  }
  function show(i) {
    index=i;
    const item=steps[i], ref=item.target??item.selector;
    target=typeof ref==='function'?ref():typeof ref==='string'?document.querySelector(ref):ref;
    // Keep a sticky masthead from hiding the guide's next target. Center
    // large, distant sections, and show the first screen in its natural position.
    if(i===0) window.scrollTo({top:beforeY,behavior:'instant'});
    if(target){
      const rect=target.getBoundingClientRect();
      if(rect.top<68||rect.bottom>innerHeight-12)
        target.scrollIntoView({block:rect.height>innerHeight*.7?'start':'center',behavior:'instant'});
    }
    get('b').textContent='Step '+(i+1)+' of '+steps.length;
    get('h2').textContent=item.title;
    get('p').textContent=item.body??item.text??item.description??item.content;
    get('[data-back]').hidden=i===0;
    get('[data-next]').textContent=i===steps.length-1?'Finish':'Next';
    // If a wide target is centered, leave room on one side of it for the
    // dialog. The final state-data checklist should remain readable.
    if(target){
      const r=target.getBoundingClientRect(), card=get('section');
      const needs=card.offsetHeight+30;
      if(r.top<needs && innerHeight-r.bottom<needs && r.height+needs+16<innerHeight &&
         Math.max(r.left,innerWidth-r.right)<card.offsetWidth+28)
        window.scrollBy({top:r.bottom-innerHeight+14,behavior:'instant'});
    }
    place();
    get('[data-next]').focus({preventScroll:true});
  }
  function end(done=false) {
    if(!dialog.open) return;
    dialog.close();
    removeEventListener('resize',place);
    removeEventListener('scroll',place,true);
    window.scrollTo({top:beforeY,behavior:'instant'});
    origin?.focus({preventScroll:true});
    origin?.scrollIntoView({block:'nearest',behavior:'instant'});
    (done?onComplete:onSkip)?.();
  }
  function start() {
    if(dialog.open) return;
    beforeY=window.scrollY;
    origin=document.activeElement;
    if(!origin||origin===document.body||!origin.getClientRects().length)
      origin=document.querySelector(id==='national-tour'?'.mast [data-tour]':'.sv-root [data-act="tour"]');
    dialog.showModal();
    addEventListener('resize',place);
    addEventListener('scroll',place,true);
    show(0);
  }
  const next=()=>index===steps.length-1?end(true):show(index+1);
  dialog.onclick=e=>{
    if(e.target===dialog||e.target.closest('[data-skip],[data-x]')) end();
    else if(e.target.closest('[data-back]')) show(index-1);
    else if(e.target.closest('[data-next]')) next();
  };
  dialog.oncancel=e=>{e.preventDefault();end();};
  dialog.onkeydown=e=>{
    if(e.key==='ArrowRight'){e.preventDefault();next();}
    if(e.key==='ArrowLeft'&&index){e.preventDefault();show(index-1);}
    if(e.key==='Tab'){
      const list=[...dialog.querySelectorAll('button:not([hidden])')];
      if(e.shiftKey&&document.activeElement===list[0]){e.preventDefault();list.at(-1).focus();}
      else if(!e.shiftKey&&document.activeElement===list.at(-1)){e.preventDefault();list[0].focus();}
    }
  };
  return {start,open:start,skip:()=>end(),close:()=>end(),destroy(){end();dialog.remove();}};
}

const welcomed=new Set();
export function welcomeTour(view,openTour) {
  const state=view==='state';
  const key='housing-policy-lab:tour:'+location.pathname+':'+view;
  if(welcomed.has(key))return;
  try { if(sessionStorage.getItem(key))return; } catch { /* Local files can block storage. */ }
  const trigger=document.querySelector(state?'[data-act="tour"]':'[data-tour]');
  if(!trigger)return;
  const prompt=document.createElement('dialog');
  prompt.className='hpl-welcome';
  prompt.setAttribute('aria-labelledby','welcome-question');
  prompt.innerHTML='<h2 id="welcome-question"></h2><div><button type="button" data-yes>Yes</button><button type="button" data-no>No</button></div>';
  prompt.querySelector('h2').textContent=state
    ?'Here for the first time? Would you like a 5-step tour of how to use the state view?'
    :'Here for the first time? Would you like a 4-step tour of how to use the tool?';
  document.body.append(prompt);
  let closing=false;
  function answer(yes) {
    if(closing)return;
    closing=true;
    function finish(){
      prompt.close();
      prompt.remove();
      trigger.focus({preventScroll:true});
      if(yes)openTour();
    }
    if(!yes && prompt.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches){
      const a=prompt.getBoundingClientRect(),b=trigger.getBoundingClientRect();
      const dx=b.left+b.width/2-a.left-a.width/2,dy=b.top+b.height/2-a.top-a.height/2;
      prompt.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translate('+dx+'px,'+dy+'px) scale(.14)'}],
        {duration:220,easing:'ease-in',fill:'forwards'}).finished.then(finish,finish);
    }else finish();
  }
  prompt.querySelector('[data-yes]').onclick=()=>answer(true);
  prompt.querySelector('[data-no]').onclick=()=>answer(false);
  prompt.oncancel=e=>{e.preventDefault();answer(false);};
  prompt.showModal();
  welcomed.add(key);
  try {sessionStorage.setItem(key,'seen');} catch { /* The in-memory guard still applies. */ }
}
