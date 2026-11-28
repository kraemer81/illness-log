import { getContext } from 'svelte';
import type { IllnessLogStore } from './store';

const KEY = Symbol('illness-log-store');

/** Context map to pass to `mount()` so every component can reach the store. */
export function storeContext(store: IllnessLogStore): Map<symbol, IllnessLogStore> {
  return new Map([[KEY, store]]);
}

export function useStore(): IllnessLogStore {
  return getContext<IllnessLogStore>(KEY);
}
