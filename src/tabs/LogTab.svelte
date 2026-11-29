<script lang="ts">
  import { onDestroy } from 'svelte';
  import DoseStatusCard from '../lib/components/DoseStatusCard.svelte';
  import EntryDialog from '../lib/components/EntryDialog.svelte';
  import EntryForm from '../lib/components/EntryForm.svelte';
  import PersonChips from '../lib/components/PersonChips.svelte';
  import RecentEntriesCard from '../lib/components/RecentEntriesCard.svelte';
  import { selectedPersonId } from '../lib/selectedPerson';
  import { useStore } from '../lib/store/context';
  import {
    offered,
    type DoseStatus,
    type Medication,
    type NewEntry,
    type Person,
    type RecentEntries,
    type Suggestions,
    type Symptom,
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
  /** The person chosen on this tab; cleared again after saving. */
  let chosenId = $state<string | undefined>();
  /** The catalog without archived items, offered until the person's suggestions are read. */
  let medications = $state<Medication[]>([]);
  let symptoms = $state<Symptom[]>([]);
  /** Archived medications, which typing their name brings back. */
  let archivedMedications = $state<Medication[]>([]);
  /** The catalog items to offer for the selected person, most used first. */
  let suggestions = $state<Suggestions | undefined>();
  /** The selected person's dose status; unset until read, so the hint doesn't flash. */
  let doseStatus = $state<DoseStatus | undefined>();
  let entryForm = $state<EntryForm>();
  /** The newest entries of all persons; unset until read, so the hint doesn't flash. */
  let recentEntries = $state<RecentEntries | undefined>();
  let entryDialog = $state<EntryDialog>();

  const subscriptions = [
    store.watchPersons().subscribe((list) => (persons = list)),
    store.watchRecentEntries(RECENT_ENTRIES).subscribe((recent) => (recentEntries = recent)),
    store.watchCatalog().subscribe((catalog) => {
      medications = offered(catalog.medications);
      archivedMedications = catalog.medications.filter((m) => m.archived);
      symptoms = offered(catalog.symptoms);
    }),
  ];
  onDestroy(() => subscriptions.forEach((subscription) => subscription.unsubscribe()));

  const selectedId = $derived(persons ? selectedPersonId(persons, chosenId) : undefined);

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

  /**
   * Tapping another person switches to them and keeps the form. Tapping the
   * selected person goes back to the start state, which discards the form;
   * the only person stays selected.
   */
  function choose(id: string) {
    chosenId = id === selectedId ? undefined : id;
  }

  /** After saving, the tab returns to its start state. */
  async function add(entry: NewEntry) {
    await store.addEntry(entry);
    chosenId = undefined;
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
    <h2 id="person-heading">Person wählen</h2>
    <PersonChips {persons} {selectedId} labelledby="person-heading" onselect={choose} />
  </section>

  {#if selectedId !== undefined}
    <!-- Only when something was given, so the form stays right below the chips. -->
    {#if doseStatus && doseStatus.lines.length > 0}
      <DoseStatusCard status={doseStatus} onrepeat={(line) => void entryForm?.repeat(line)} />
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
        onsubmit={add}
      />
    </section>
  {/if}

  {#if recentEntries}
    <RecentEntriesCard
      recent={recentEntries}
      onedit={(entry) => void entryDialog?.open(entry)}
      onshowall={ongotohistory}
    />
  {/if}

  <EntryDialog bind:this={entryDialog} {persons} />
{/if}
