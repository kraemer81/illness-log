<script lang="ts">
  import { onDestroy } from 'svelte';
  import { formatAmount, formatDayHeading, formatTemperature } from '../lib/format';
  import { personColorCss } from '../lib/personColors';
  import { useStore } from '../lib/store/context';
  import type { HistoryDay } from '../lib/store/store';

  const store = useStore();

  /** Unset until the first read, so "no entries yet" doesn't flash on start. */
  let days = $state<HistoryDay[] | undefined>();

  const subscription = store.watchHistory().subscribe((list) => (days = list));
  onDestroy(() => subscription.unsubscribe());
</script>

<h1>Verlauf</h1>

{#if days?.length === 0}
  <section class="card">
    <p class="hint">Noch keine Einträge. Neue Einträge legst du unter „Erfassen“ an.</p>
  </section>
{/if}

{#each days ?? [] as day (day.date)}
  <section class="card">
    <h2>{formatDayHeading(day.date)}</h2>
    <ul>
      {#each day.entries as entry (entry.id)}
        <li>
          <span class="time">{entry.time ?? 'ganztags'}</span>
          <div class="details">
            <div class="person">
              <span class="person-dot" style:background={personColorCss(entry.person.color)}
              ></span>
              {entry.person.name}
            </div>
            {#if entry.medication}
              <div>
                {entry.medication.name}
                {#if entry.dose?.amount !== undefined}
                  <span class="nowrap">{formatAmount(entry.dose.amount, entry.medication.unit)}</span>
                {/if}
              </div>
            {/if}
            {#if entry.symptoms.length > 0}
              <div>{entry.symptoms.map((symptom) => symptom.name).join(', ')}</div>
            {/if}
            {#if entry.temperatureC !== undefined}
              <div class="nowrap">{formatTemperature(entry.temperatureC)}</div>
            {/if}
            {#if entry.note}
              <div class="note">{entry.note}</div>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  </section>
{/each}

<style>
  h1 {
    font-size: var(--font-size-title);
    margin-bottom: var(--space-4);
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li {
    display: flex;
    gap: var(--space-3);
    padding: var(--space-3) 0;
    border-bottom: 1px solid var(--color-outline-variant);
  }

  li:first-child {
    padding-top: 0;
  }

  li:last-child {
    padding-bottom: 0;
    border-bottom: none;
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

  .nowrap {
    white-space: nowrap;
  }
</style>
