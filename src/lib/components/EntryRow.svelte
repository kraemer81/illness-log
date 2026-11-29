<script lang="ts">
  import { formatAmount, formatEntryDateTime, formatEntryTime, formatTemperature } from '../format';
  import { personColorCss } from '../personColors';
  import type { HistoryEntry } from '../store/store';

  type Props = {
    entry: HistoryEntry;
    /** Shows the person's color dot and name; off where a list shows one person only. */
    showPerson?: boolean;
    /** Called when the row is tapped; the whole row opens the entry. */
    onedit: (entry: HistoryEntry) => void;
  } & (
    | {
        /** In a list grouped under day headings: the time in a column on the left. */
        variant?: 'grouped';
      }
    | {
        /**
         * In an ungrouped list: the date and time above the details, relative
         * to `today` (`YYYY-MM-DD`), e.g. "heute 14:30", "Mo 23.11. ganztags".
         */
        variant: 'dated';
        today: string;
      }
  );

  const props: Props = $props();
  const entry = $derived(props.entry);
  const dated = $derived(props.variant === 'dated');
  const when = $derived(
    props.variant === 'dated'
      ? formatEntryDateTime(entry.date, entry.time, props.today)
      : formatEntryTime(entry.time),
  );
</script>

<button
  type="button"
  class="entry"
  aria-label="Eintrag {when} für {entry.person.name} bearbeiten"
  onclick={() => props.onedit(entry)}
>
  {#if !dated}
    <span class="time">{when}</span>
  {/if}
  <span class="details">
    {#if dated}
      <span class="line when">{when}</span>
    {/if}
    {#if props.showPerson ?? true}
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
