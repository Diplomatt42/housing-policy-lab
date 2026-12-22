import {createAppStore} from './state.mjs';
import {tooltips} from './tooltips.mjs';
import {createTour,welcomeTour} from './tour.mjs';
import {mountNationalView} from './national-view.mjs';
import {mountStateView} from './state-view.mjs';

const store=createAppStore();
const nationalRoot=document.getElementById('national-view-root');
const stateRoot=document.getElementById('state-view-root');

// The same National View as Fork A. It also owns the shared drawers.
const national=mountNationalView(nationalRoot,{store});
const detail=mountStateView(stateRoot,{store,tooltips,createTour,onBackToNational:()=>store.setView('national')});

// Fill the two slots that the National View leaves empty for this fork.
let launcher, nationalY=0;
function addButton(place,text,className) {
  const button=document.createElement('button');
  button.type='button';
  button.className=className;
  button.textContent=text;
  button.setAttribute('aria-controls','state-view-root');
  button.addEventListener('click',()=>{
    launcher=button;
    nationalY=window.scrollY;
    store.setView('state');
  });
  document.querySelector(place).replaceChildren(button);
  return button;
}
const quick=addButton('#step1-extra-action','Detailed state view →','sv-cta-quick');
addButton('#map-footer-cta','Open detailed state view →','primary sv-cta');

// One store drives both views, so switching only changes which one is visible.
const nationalTitle=document.title;
let shown='national';
store.subscribe(()=>{
  const {view,stateId}=store.getState(), inState=view==='state';
  document.title=inState?store.getRawState(stateId).name+' · Detailed state view · Housing Policy Lab':nationalTitle;
  if (view===shown) return;
  shown=view;
  nationalRoot.hidden=inState;
  stateRoot.hidden=!inState;
  window.scrollTo({top:inState?0:nationalY,behavior:'instant'});
  const target=inState?document.getElementById('sv-h-changes'):(launcher??quick);
  target.focus({preventScroll:true});
  if(inState) welcomeTour('state',detail.openTour);
  else target.scrollIntoView({block:'nearest',behavior:'instant'});
});

welcomeTour('national',national.openTour);
