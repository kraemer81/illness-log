<script lang="ts">
  import { formatAmount, formatEntryDateTime, formatTemperature } from '../format';
  import { personColorCss } from '../personColors';
  import { localIsoDate, type HistoryEntry } from '../store/store';

  let {
    entry,
    showPerson = true,
    showDate = false,
    onedit,
  }: {
    entry: HistoryEntry;
    /** Shows the person's color dot and name; off where a list shows one person only. */
    showPerson?: boolean;
    /**
     * Shows the date with the time, e.g. "heute 14:30", "Mo 23.11. ganztags";
     * off where the list groups rows under day headings.
     */
    showDate?: boolean;
    /** Called when the row is tapped; the whole row opens the entry. */
    onedit: (entry: HistoryEntry) => void;
  } = $props();

  // Read again with every new entry object, which the store emits after each change.
  const today = $derived.by(() => {
    void entry;
    return localIsoDate(new Date());
  });
</script>

<button
  type="button"
  class="entry"
  aria-label="Eintrag {entry.time ?? 'ganztags'} für {entry.person.name} bearbeiten"
  onclick={() => onedit(entry)}
>
  {#if !showDate}
    <span class="time">{entry.time ?? 'ganztags'}</span>
  {/if}
  <span class="details">
    {#if showDate}
      <span class="line when">{formatEntryDateTime(entry.date, entry.time, today)}</span>
    {/if}
    {#if showPerson}
      <span class="person">
        <span class="person-dot" style:background={personColorCss(entry.person.color)}></span>
        {entry.person.name}
      </span>
    {/if}
    {#if entry.medication}
      <span class="line">
        {entry.medication.name}
        {#if entry.dose?.amount !== undefined}
          <span class="nowrap">{formatAmount(entry.dose.amount, entry.medication.unit)}</span>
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
  <!-- Material Icons "edit" (Apache License 2.0). Only a hint that the row opens the entry. -->
  <svg class="edit" viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a.996.996 0 0 0 0-1.41l-2.34-2.34a.996.996 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"
    />
  </svg>
</button>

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

  .time,
  .when {
    color: var(--color-on-surface-variant);
    font-size: var(--font-size-label);
    line-height: 1.5rem;
    font-variant-numeric: tabular-nums;
  }

  .time {
    flex: none;
    width: 4.5rem;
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

  .edit {
    flex: none;
    align-self: center;
    width: 20px;
    height: 20px;
    fill: var(--color-on-surface-variant);
  }

  .note {
    color: var(--color-on-surface-variant);
    white-space: pre-line;
  }
</style>
