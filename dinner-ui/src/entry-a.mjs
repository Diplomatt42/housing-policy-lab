import {welcomeTour} from './tour.mjs';
import {createAppStore} from './state.mjs';
import {mountNationalView} from './national-view.mjs';

const store=createAppStore();
const national=mountNationalView(document.getElementById('national-view-root'),{store});

welcomeTour('national',national.openTour);
