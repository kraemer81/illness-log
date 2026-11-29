<script lang="ts">
  import { localIsoDate, type HistoryEntry } from '../store/store';
  import EntryRow from './EntryRow.svelte';

  let {
    entries,
    onedit,
    onshowall,
  }: {
    /** The newest entries of all persons, in history order; emitted at least once a minute. */
    entries: HistoryEntry[];
    onedit: (entry: HistoryEntry) => void;
    /** Opens the full history. */
    onshowall: () => void;
  } = $props();

  const uid = $props.id();

  // Read again with every new list, so "heute" and "gestern" follow the day.
  const today = $derived.by(() => {
    void entries;
    return localIsoDate(new Date());
  });
</script>

<section class="card" aria-labelledby="{uid}-heading">
  <div class="header-row card-header">
    <h2 id="{uid}-heading">Letzte Einträge</h2>
    <button type="button" class="text" onclick={onshowall}>Alle anzeigen</button>
  </div>
  {#if entries.length === 0}
    <p class="hint">Noch keine Einträge.</p>
  {:else}
    <ul class="divided-list">
      {#each entries as entry (entry.id)}
        <li>
          <EntryRow {entry} {today} {onedit} />
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .card-header {
    justify-content: space-between;
    /* The button's touch target bleeds into the card padding instead of growing the header. */
    margin: calc(-1 * var(--space-3)) calc(-1 * var(--space-3)) var(--space-1) 0;
  }
</style>
