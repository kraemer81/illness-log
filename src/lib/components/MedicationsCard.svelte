<script lang="ts">
  import { onDestroy } from 'svelte';
  import { errorMessage } from '../errorMessage';
  import { formatDecimal, formatHours, formatUnit, parseDecimal } from '../format';
  import { useStore } from '../store/context';
  import type { Medication } from '../store/store';

  const store = useStore();
  const uid = $props.id();

  let medications = $state<Medication[]>([]);
  /** The medication whose minimum interval is being edited. */
  let editingId = $state<string | undefined>();
  let hoursText = $state('');
  let error = $state<string | undefined>();
  let saving = $state(false);

  // Archived medications get their own section with catalog maintenance (#7).
  const subscription = store.watchCatalog().subscribe((catalog) => {
    medications = catalog.medications.filter((m) => !m.archived);
  });
  onDestroy(() => subscription.unsubscribe());

  function edit(medication: Medication) {
    editingId = medication.id;
    hoursText =
      medication.minIntervalHours === undefined ? '' : formatDecimal(medication.minIntervalHours);
    error = undefined;
  }

  async function save(event: SubmitEvent, medication: Medication) {
    event.preventDefault();
    const hours = parseDecimal(hoursText);
    if (hoursText.trim() !== '' && hours === undefined) {
      error = 'Bitte gib den Mindestabstand als Zahl in Stunden ein, z. B. 6 oder 4,5.';
      return;
    }
    saving = true;
    error = undefined;
    try {
      await store.setMinInterval(medication.id, hours);
      editingId = undefined;
    } catch (e) {
      error = errorMessage(e, 'Der Mindestabstand konnte nicht gespeichert werden.');
    } finally {
      saving = false;
    }
  }
</script>

<section class="card" aria-labelledby="{uid}-heading">
  <h2 id="{uid}-heading">Medikamente</h2>
  <p class="hint">
    Ist ein Mindestabstand eingetragen, zeigt „Zuletzt gegeben“, ab wann die nächste Gabe möglich
    ist. Die App schlägt keine Abstände vor und hindert dich nie am Speichern.
  </p>

  <ul>
    {#each medications as medication (medication.id)}
      <li>
        <div class="medication">
          <span class="name">{medication.name}</span>
          <span class="unit">{formatUnit(medication.unit)}</span>
        </div>
        {#if editingId === medication.id}
          <form onsubmit={(event) => void save(event, medication)}>
            <label class="field">
              <span>Mindestabstand in Stunden (leer lassen für keinen)</span>
              <span class="suffixed">
                <input bind:value={hoursText} inputmode="decimal" autocomplete="off" />
                <span class="suffix">h</span>
              </span>
            </label>
            {#if error}
              <p class="error" role="alert">{error}</p>
            {/if}
            <div class="actions">
              <button type="button" class="text" onclick={() => (editingId = undefined)}>
                Abbrechen
              </button>
              <button type="submit" class="filled" disabled={saving}>Speichern</button>
            </div>
          </form>
        {:else}
          <div class="interval">
            <span>
              {medication.minIntervalHours === undefined
                ? 'Kein Mindestabstand'
                : `Mindestabstand ${formatHours(medication.minIntervalHours)}`}
            </span>
            <button
              type="button"
              class="text"
              aria-label="Mindestabstand von {medication.name} ändern"
              onclick={() => edit(medication)}
            >
              Ändern
            </button>
          </div>
        {/if}
      </li>
    {/each}
  </ul>
</section>

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li {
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

  .medication {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
  }

  .name {
    font-weight: 500;
    overflow-wrap: anywhere;
    min-width: 0;
  }

  .unit {
    flex: none;
    font-size: var(--font-size-label);
    color: var(--color-on-surface-variant);
  }

  .interval {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    margin-right: calc(-1 * var(--space-3));
    font-size: var(--font-size-label);
    color: var(--color-on-surface-variant);
  }

  form {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin-top: var(--space-2);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }
</style>
