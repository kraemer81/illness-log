<script lang="ts">
  import { onDestroy } from 'svelte';
  import DoseStatusCard from '../lib/components/DoseStatusCard.svelte';
  import EntryDialog from '../lib/components/EntryDialog.svelte';
  import EntryForm from '../lib/components/EntryForm.svelte';
  import PersonChips from '../lib/components/PersonChips.svelte';
  import RecentEntriesCard from '../lib/components/RecentEntriesCard.svelte';
  import { useStore } from '../lib/store/context';
  import type {
    DoseStatusLine,
    HistoryEntry,
    Medication,
    Person,
    Suggestions,
    Symptom,
  } from '../lib/store/store';

  let {
    ongotosettings,
    ongotohistory,
  }: {
    ongotosettings: () => void;
    /** Opens Verlauf with its current filter. */
    ongotohistory: () => void;
  } = $props();

  /** How many entries "Letzte Einträge" shows. */
  const RECENT_ENTRIES = 5;

  const store = useStore();

  /** Unset until the first read, so "no persons yet" doesn't flash on start. */
  let persons = $state<Person[] | undefined>();
  let lastPersonId = $state<string | undefined>();
  /** The person chosen on this tab since it was opened. */
  let chosenId = $state<string | undefined>();
  /** The catalog without archived items, offered while no person is selected. */
  let medications = $state<Medication[]>([]);
  let symptoms = $state<Symptom[]>([]);
  /** Archived medications, which typing their name brings back. */
  let archivedMedications = $state<Medication[]>([]);
  /** The catalog items to offer for the selected person, most used first. */
  let suggestions = $state<Suggestions | undefined>();
  /** The selected person's dose status; unset until read, so the hint doesn't flash. */
  let doseStatus = $state<DoseStatusLine[] | undefined>();
  let entryForm = $state<EntryForm>();
  /** The newest entries of all persons; unset until read, so the hint doesn't flash. */
  let recentEntries = $state<HistoryEntry[] | undefined>();
  let entryDialog = $state<EntryDialog>();

  const subscriptions = [
    store.watchPersons().subscribe((list) => (persons = list)),
    store.watchRecentEntries(RECENT_ENTRIES).subscribe((list) => (recentEntries = list)),
    store.watchSettings().subscribe((settings) => (lastPersonId = settings.lastPersonId)),
    store.watchCatalog().subscribe((catalog) => {
      medications = catalog.medications.filter((m) => !m.archived);
      archivedMedications = catalog.medications.filter((m) => m.archived);
      symptoms = catalog.symptoms.filter((s) => !s.archived);
    }),
  ];
  onDestroy(() => subscriptions.forEach((subscription) => subscription.unsubscribe()));

  /** The chosen person, else the last selected one, else the only one. */
  const selectedId = $derived.by(() => {
    if (!persons) return undefined;
    const ids = new Set(persons.map((p) => p.id));
    if (chosenId && ids.has(chosenId)) return chosenId;
    if (lastPersonId && ids.has(lastPersonId)) return lastPersonId;
    return persons.length === 1 ? persons[0]!.id : undefined;
  });

  $effect(() => {
    // Never show the previous person's doses, not even until the next read.
    doseStatus = undefined;
    if (selectedId === undefined) {
      suggestions = undefined;
      return;
    }
    const subscriptions = [
      store.watchSuggestions(selectedId).subscribe((latest) => (suggestions = latest)),
      store.watchDoseStatus(selectedId).subscribe((latest) => (doseStatus = latest)),
    ];
    return () => subscriptions.forEach((subscription) => subscription.unsubscribe());
  });

  function choose(id: string) {
    chosenId = id;
    void store.updateSettings({ lastPersonId: id });
  }
</script>

<h1>Erfassen</h1>

{#if persons?.length === 0}
  <section class="card">
    <p class="hint">Lege zuerst in den Einstellungen eine Person an, um Einträge zu erfassen.</p>
    <button type="button" class="tonal" onclick={ongotosettings}>Zu den Einstellungen</button>
  </section>
{:else if persons}
  <section class="card">
    <h2 id="person-heading">Person</h2>
    <PersonChips {persons} {selectedId} labelledby="person-heading" onselect={choose} />
  </section>

  {#if doseStatus}
    <DoseStatusCard lines={doseStatus} onrepeat={(line) => void entryForm?.repeat(line)} />
  {/if}

  <section class="card">
    <h2>Neuer Eintrag</h2>
    <EntryForm
      bind:this={entryForm}
      personId={selectedId}
      medications={suggestions?.medications ?? medications}
      {archivedMedications}
      symptoms={suggestions?.symptoms ?? symptoms}
      lastAmount={store.lastAmount}
      onsubmit={store.addEntry}
    />
  </section>

  {#if recentEntries}
    <RecentEntriesCard
      entries={recentEntries}
      onedit={(entry) => void entryDialog?.open(entry)}
      onshowall={ongotohistory}
    />
  {/if}

  <EntryDialog bind:this={entryDialog} {persons} />
{/if}
