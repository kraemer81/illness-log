<script lang="ts">
  import { onDestroy } from 'svelte';
  import EntryDialog from '../lib/components/EntryDialog.svelte';
  import OverviewCard from '../lib/components/OverviewCard.svelte';
  import PersonChips from '../lib/components/PersonChips.svelte';
  import { formatAmount, formatDayHeading, formatTemperature } from '../lib/format';
  import { personColorCss } from '../lib/personColors';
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
          <button
            type="button"
            class="entry"
            aria-label="Eintrag {entry.time ?? 'ganztags'} für {entry.person.name} bearbeiten"
            onclick={() => void entryDialog?.open(entry)}
          >
            <span class="time">{entry.time ?? 'ganztags'}</span>
            <span class="details">
              {#if filterId === undefined}
                <span class="person">
                  <span class="person-dot" style:background={personColorCss(entry.person.color)}
                  ></span>
                  {entry.person.name}
                </span>
              {/if}
              {#if entry.medication}
                <span class="line">
                  {entry.medication.name}
                  {#if entry.dose?.amount !== undefined}
                    <span class="nowrap"
                      >{formatAmount(entry.dose.amount, entry.medication.unit)}</span
                    >
                  {/if}
                </span>
              {/if}
              {#if entry.symptoms.length > 0}
                <span class="line">{entry.symptoms.map((symptom) => symptom.name).join(', ')}</span>
              {/if}
              {#if entry.temperatureC !== undefined}
                <span class="line nowrap">{formatTemperature(entry.temperatureC)}</span>
              {/if}
              {#if entry.note}
                <span class="line note">{entry.note}</span>
              {/if}
            </span>
          </button>
        </li>
      {/each}
    </ul>
  </section>
{/each}

<EntryDialog bind:this={entryDialog} {persons} />

<style>
  /* The whole row opens the entry; it looks like a plain list row. */
  .entry {
    display: flex;
    gap: var(--space-3);
    width: calc(100% + 2 * var(--space-2));
    margin: calc(-1 * var(--space-2));
    padding: var(--space-2);
    border: none;
    border-radius: var(--radius-s);
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .entry:hover {
    background: var(--color-surface-container-high);
  }

  .time {
    flex: none;
    width: 4.5rem;
    color: var(--color-on-surface-variant);
    font-size: var(--font-size-label);
    line-height: 1.5rem;
    font-variant-numeric: tabular-nums;
  }

  .details {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .line {
    display: block;
  }

  .person {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-weight: 500;
  }

  .note {
    color: var(--color-on-surface-variant);
    white-space: pre-line;
  }
</style>
