import {createAppStore} from './state.mjs';
import {mountNationalView} from './national-view.mjs';

const store=createAppStore();
mountNationalView(document.getElementById('national-view-root'),{store});
