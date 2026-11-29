<script lang="ts">
  import { formatAmount, formatEarliestNext, formatElapsed, formatRelativeDay } from '../format';
  import type { DoseStatus, DoseStatusLine } from '../store/store';

  let {
    status,
    onrepeat,
  }: {
    /** The selected person's dose status; never without lines. */
    status: DoseStatus;
    /** Pre-fills the entry form with this dose; never saves. */
    onrepeat: (line: DoseStatusLine) => void;
  } = $props();

  const uid = $props.id();
  const today = $derived(status.today);

  /** When the dose was given, e.g. "14:05 · vor 3 h 20 min", "gestern 23:10 · vor 9 h", "heute". */
  function given(line: DoseStatusLine): string {
    if (line.time === null) return formatRelativeDay(line.date, today);
    const day = line.date === today ? '' : `${formatRelativeDay(line.date, today)} `;
    return `${day}${line.time} · ${formatElapsed(line.elapsedMinutes ?? 0)}`;
  }
</script>

<section class="card" aria-labelledby="{uid}-heading">
  <h2 id="{uid}-heading">Zuletzt gegeben</h2>
  <ul class="divided-list">
    {#each status.lines as line (line.entryId)}
      <li>
        <div class="details">
          <div class="dose">
            {line.medication.name}
            {#if line.amount !== undefined}
              <span class="nowrap">{formatAmount(line.amount, line.medication.unit)}</span>
            {/if}
          </div>
          <div class="given">{given(line)}</div>
          {#if line.earliestNext}
            <div class="next">{formatEarliestNext(line.earliestNext, today)}</div>
          {/if}
        </div>
        {#if !line.medication.archived}
          <button type="button" class="tonal" onclick={() => onrepeat(line)}>Erneut geben</button>
        {/if}
      </li>
    {/each}
  </ul>
</section>

<style>
  li {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }

  .details {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .dose {
    font-weight: 500;
  }

  .given {
    color: var(--color-on-surface-variant);
    font-size: var(--font-size-label);
    font-variant-numeric: tabular-nums;
  }

  .next {
    color: var(--color-primary);
    font-size: var(--font-size-label);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  button {
    flex: none;
  }
</style>
