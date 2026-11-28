import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { storeContext } from './lib/store/context';
import { openIllnessLogStore } from './lib/store/store';

const store = await openIllnessLogStore();

mount(App, {
  target: document.getElementById('app')!,
  context: storeContext(store),
});
