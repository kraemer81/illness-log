<script lang="ts">
  import { onDestroy } from 'svelte';
  import EntryDialog from '../lib/components/EntryDialog.svelte';
  import EntryRow from '../lib/components/EntryRow.svelte';
  import OverviewCard from '../lib/components/OverviewCard.svelte';
  import PersonChips from '../lib/components/PersonChips.svelte';
  import { formatDayHeading } from '../lib/format';
  import { useStore } from '../lib/store/context';
  import type { HistoryDay, Overview, Person } from '../lib/store/store';

  const store = useStore();

  let persons = $state<Person[]>([]);
  /** The person chosen in the filter; unset shows everyone. */
  let chosenId = $state<string | undefined>();
  /** Unset until the first read, so "no entries yet" doesn't flash on start. */
  let days = $state<HistoryDay[] | undefined>();
  /** The filtered person's overview; unset while unfiltered or not read yet. */
  let overview = $state<Overview | undefined>();
  let entryDialog = $state<EntryDialog>();

  const subscription = store.watchPersons().subscribe((list) => (persons = list));
  onDestroy(() => subscription.unsubscribe());

  /** The filtered person, unless they were deleted meanwhile. */
  const filterId = $derived(persons.some((p) => p.id === chosenId) ? chosenId : undefined);

  $effect(() => {
    // Never show the previous filter's entries, not even until the next read.
    days = undefined;
    overview = undefined;
    const id = filterId;
    const subscriptions = [store.watchHistory(id).subscribe((list) => (days = list))];
    if (id !== undefined) {
      subscriptions.push(store.watchOverview(id).subscribe((latest) => (overview = latest)));
    }
    return () => subscriptions.forEach((s) => s.unsubscribe());
  });
</script>

<h1>Verlauf</h1>

{#if persons.length > 0}
  <section class="card">
    <h2 id="filter-heading">Person</h2>
    <PersonChips
      {persons}
      selectedId={filterId}
      labelledby="filter-heading"
      onselect={(id) => (chosenId = id)}
      onselectall={() => (chosenId = undefined)}
    />
  </section>
{/if}

{#if overview}
  <OverviewCard {overview} />
{/if}

{#if days?.length === 0}
  <section class="card">
    <p class="hint">
      {filterId === undefined
        ? 'Noch keine Einträge. Neue Einträge legst du unter „Erfassen“ an.'
        : 'Für diese Person gibt es noch keine Einträge.'}
    </p>
  </section>
{/if}

{#each days ?? [] as day (day.date)}
  <section class="card">
    <h2>{formatDayHeading(day.date)}</h2>
    <ul class="divided-list">
      {#each day.entries as entry (entry.id)}
        <li>
          <EntryRow
            {entry}
            showPerson={filterId === undefined}
            onedit={(shown) => void entryDialog?.open(shown)}
          />
        </li>
      {/each}
    </ul>
  </section>
{/each}

<EntryDialog bind:this={entryDialog} {persons} />
