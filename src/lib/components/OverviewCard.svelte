<script lang="ts">
  import { OVERVIEW_DAYS, type Overview } from '../store/store';

  let { overview }: { overview: Overview } = $props();

  const uid = $props.id();

  const doses = (count: number) => (count === 1 ? '1 Gabe' : `${count} Gaben`);
  const days = (count: number) => (count === 1 ? 'an 1 Tag' : `an ${count} Tagen`);
</script>

<section class="card" aria-labelledby="{uid}-heading">
  <h2 id="{uid}-heading">Übersicht der letzten {OVERVIEW_DAYS} Tage</h2>
  {#if overview.medications.length === 0 && overview.symptoms.length === 0}
    <p class="hint">In den letzten {OVERVIEW_DAYS} Tagen wurden keine Gaben oder Symptome erfasst.</p>
  {/if}
  {#if overview.medications.length > 0}
    <h3 id="{uid}-medications">Medikamente</h3>
    <ul aria-labelledby="{uid}-medications">
      {#each overview.medications as line (line.medication.id)}
        <li>
          <span class="name">{line.medication.name}</span>
          <span class="count">{doses(line.doses)}</span>
        </li>
      {/each}
    </ul>
  {/if}
  {#if overview.symptoms.length > 0}
    <h3 id="{uid}-symptoms">Symptome</h3>
    <ul aria-labelledby="{uid}-symptoms">
      {#each overview.symptoms as line (line.symptom.id)}
        <li>
          <span class="name">{line.symptom.name}</span>
          <span class="count">{days(line.days)}</span>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  h3 {
    margin: var(--space-4) 0 var(--space-1);
    font-size: var(--font-size-body);
    font-weight: 500;
  }

  h2 + h3 {
    margin-top: 0;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-1) 0;
  }

  .name {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .count {
    flex: none;
    color: var(--color-on-surface-variant);
    font-variant-numeric: tabular-nums;
  }
</style>
