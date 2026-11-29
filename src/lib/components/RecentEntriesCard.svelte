<script lang="ts">
  import type { HistoryEntry, RecentEntries } from '../store/store';
  import EntryRow from './EntryRow.svelte';

  let {
    recent,
    onedit,
    onshowall,
  }: {
    /** The newest entries of all persons, with the date their rows are relative to. */
    recent: RecentEntries;
    onedit: (entry: HistoryEntry) => void;
    /** Opens the full history. */
    onshowall: () => void;
  } = $props();

  const uid = $props.id();
</script>

<section class="card" aria-labelledby="{uid}-heading">
  <div class="header-row end-action card-header">
    <h2 id="{uid}-heading">Letzte Einträge</h2>
    <button type="button" class="text" onclick={onshowall}>Alle anzeigen</button>
  </div>
  {#if recent.entries.length === 0}
    <p class="hint">Noch keine Einträge.</p>
  {:else}
    <ul class="divided-list">
      {#each recent.entries as entry (entry.id)}
        <li>
          <EntryRow {entry} variant="dated" today={recent.today} {onedit} />
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .card-header {
    margin-bottom: var(--space-1);
  }
</style>
