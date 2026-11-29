<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { formatCount } from '../lib/format';
  import BackupCard from '../lib/components/BackupCard.svelte';
  import MedicationsCard from '../lib/components/MedicationsCard.svelte';
  import PersonsCard from '../lib/components/PersonsCard.svelte';
  import SymptomsCard from '../lib/components/SymptomsCard.svelte';
  import { useStore } from '../lib/store/context';
  import { THEME_PREFERENCES, type ThemePreference } from '../lib/store/store';

  const store = useStore();

  const themeLabels: Record<ThemePreference, string> = {
    system: 'System',
    light: 'Hell',
    dark: 'Dunkel',
  };

  let themePreference = $state<ThemePreference | undefined>();

  const subscription = store.watchSettings().subscribe((settings) => {
    themePreference = settings.themePreference;
  });
  onDestroy(() => subscription.unsubscribe());

  function chooseTheme(value: ThemePreference) {
    void store.updateSettings({ themePreference: value });
  }

  /** How many items of each kind are offered, e.g. "14 Medikamente"; unknown until loaded. */
  let medicationCount = $state<string | undefined>();
  let symptomCount = $state<string | undefined>();

  const catalogSubscription = store.watchCatalog().subscribe((catalog) => {
    const offered = (items: { archived: boolean }[]) => items.filter((item) => !item.archived).length;
    medicationCount = formatCount(offered(catalog.medications), 'Medikament', 'Medikamente');
    symptomCount = formatCount(offered(catalog.symptoms), 'Symptom', 'Symptome');
  });
  onDestroy(() => catalogSubscription.unsubscribe());

  type Subpage = 'medications' | 'symptoms';
  const subpageTitles: Record<Subpage, string> = {
    medications: 'Medikamente',
    symptoms: 'Symptome',
  };

  /*
   * An open subpage has its own browser history entry, so the system back
   * gesture returns to the main page instead of closing the app.
   */
  const HISTORY_KEY = 'settingsSubpage';

  let subpage = $state<Subpage | undefined>();

  function isSubpageEntry(state: unknown): state is Record<typeof HISTORY_KEY, Subpage> {
    return typeof state === 'object' && state !== null && HISTORY_KEY in state;
  }

  async function show(page: Subpage | undefined) {
    subpage = page;
    await tick();
    window.scrollTo(0, 0);
  }

  function openSubpage(page: Subpage) {
    // Each switch starts at the top; the browser must not restore the old position.
    history.scrollRestoration = 'manual';
    history.pushState({ [HISTORY_KEY]: page }, '');
    void show(page);
  }

  function onpopstate(event: PopStateEvent) {
    void show(isSubpageEntry(event.state) ? event.state[HISTORY_KEY] : undefined);
  }

  /** Removes the subpage's history entry, if one is open. */
  function leaveSubpage() {
    if (isSubpageEntry(history.state)) history.back();
  }

  /** Returns to the main page, e.g. when the tab's nav item is tapped again. */
  export function showMainPage() {
    if (subpage === undefined) return;
    leaveSubpage();
    void show(undefined);
  }

  onDestroy(leaveSubpage);
</script>

<svelte:window {onpopstate} />

{#if subpage}
  <header class="subpage-header">
    <button type="button" class="icon" aria-label="Zurück" onclick={() => history.back()}>
      <!-- Material Icons "arrow_back" (Apache License 2.0). -->
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z" />
      </svg>
    </button>
    <h1>{subpageTitles[subpage]}</h1>
  </header>

  {#if subpage === 'medications'}
    <MedicationsCard />
  {:else}
    <SymptomsCard />
  {/if}
{:else}
  <h1>Einstellungen</h1>

  <PersonsCard />

  <section class="card catalog-nav" aria-label="Katalog">
    <ul class="divided-list">
      {@render navRow('medications', 'Medikamente verwalten', medicationCount)}
      {@render navRow('symptoms', 'Symptome verwalten', symptomCount)}
    </ul>
  </section>

  <section class="card">
    <h2 id="theme-heading">Design</h2>
    <div class="segmented" role="radiogroup" aria-labelledby="theme-heading">
      {#each THEME_PREFERENCES as value (value)}
        <button
          type="button"
          role="radio"
          aria-checked={themePreference === value}
          onclick={() => chooseTheme(value)}
        >
          {themeLabels[value]}
        </button>
      {/each}
    </div>
  </section>

  <BackupCard />
{/if}

{#snippet navRow(page: Subpage, label: string, count: string | undefined)}
  <li>
    <button type="button" class="nav-row" onclick={() => openSubpage(page)}>
      <span class="nav-row-text">
        <span>{label}</span>
        <span class="nav-row-count">{count}</span>
      </span>
      <!-- Material Icons "chevron_right" (Apache License 2.0). -->
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
      </svg>
    </button>
  </li>
{/snippet}

<style>
  .subpage-header {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: calc(-1 * var(--space-2)) 0 var(--space-4) calc(-1 * var(--space-2));
  }

  .subpage-header h1 {
    margin: 0;
  }

  button.icon {
    display: grid;
    place-items: center;
    width: var(--touch-target);
    height: var(--touch-target);
    border: none;
    border-radius: var(--radius-full);
    background: none;
    cursor: pointer;
  }

  svg {
    width: 24px;
    height: 24px;
    fill: currentColor;
  }

  /* The rows reach the card's edges, so the whole width is the touch target. */
  .catalog-nav {
    padding: 0;
    overflow: hidden;
  }

  .catalog-nav .divided-list > li {
    padding: 0;
  }

  .nav-row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    min-height: var(--touch-target);
    padding: var(--space-3) var(--space-4);
    border: none;
    background: none;
    text-align: left;
    cursor: pointer;
  }

  .nav-row-text {
    flex: 1;
    display: flex;
    flex-direction: column;
  }

  .nav-row-count {
    min-height: 1lh;
    font-size: var(--font-size-label);
    color: var(--color-on-surface-variant);
  }

  .nav-row svg {
    flex: none;
    color: var(--color-on-surface-variant);
  }

  .segmented {
    display: flex;
    border: 1px solid var(--color-outline);
    border-radius: var(--radius-full);
    overflow: hidden;
  }

  .segmented button {
    flex: 1;
    min-height: var(--touch-target);
    border: none;
    background: none;
    font-size: var(--font-size-label);
    font-weight: 500;
    cursor: pointer;
  }

  .segmented button + button {
    border-left: 1px solid var(--color-outline);
  }

  .segmented button[aria-checked='true'] {
    background: var(--color-secondary-container);
    color: var(--color-on-secondary-container);
  }
</style>
