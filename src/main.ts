import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { leaveSubpageEntry } from './lib/settingsHistory';
import { storeContext } from './lib/store/context';
import { openIllnessLogStore } from './lib/store/store';

// A reload on an Einstellungen subpage starts on the main state; drop its entry.
leaveSubpageEntry();

const store = await openIllnessLogStore();

mount(App, {
  target: document.getElementById('app')!,
  context: storeContext(store),
});
