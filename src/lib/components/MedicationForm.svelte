<script lang="ts">
  import { errorMessage } from '../errorMessage';
  import { formatDecimal, formatUnit, parseDecimal } from '../format';
  import { UNITS, type Medication, type MedicationFields, type Unit } from '../store/store';

  let {
    initial,
    onsubmit,
    oncancel,
  }: {
    initial: Medication;
    /** Persists the medication; a rejected ValidationError is shown in the form. */
    onsubmit: (medication: MedicationFields) => Promise<void>;
    oncancel: () => void;
  } = $props();

  // The form edits its own copy; `initial` only seeds it.
  // svelte-ignore state_referenced_locally
  let name = $state(initial.name);
  // svelte-ignore state_referenced_locally
  let unit = $state<Unit>(initial.unit);
  // svelte-ignore state_referenced_locally
  let hoursText = $state(
    initial.minIntervalHours === undefined ? '' : formatDecimal(initial.minIntervalHours),
  );
  let error = $state<string | undefined>();
  let saving = $state(false);

  const uid = $props.id();

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const hours = parseDecimal(hoursText);
    if (hoursText.trim() !== '' && hours === undefined) {
      error = 'Bitte gib den Mindestabstand als Zahl in Stunden ein, z. B. 6 oder 4,5.';
      return;
    }
    saving = true;
    error = undefined;
    try {
      await onsubmit({ name, unit, ...(hours !== undefined && { minIntervalHours: hours }) });
    } catch (e) {
      error = errorMessage(e, 'Das Medikament konnte nicht gespeichert werden.');
    } finally {
      saving = false;
    }
  }
</script>

<form onsubmit={submit}>
  <label class="field">
    <span>Name</span>
    <input bind:value={name} autocomplete="off" required />
  </label>

  <div class="field">
    <span id="{uid}-unit">Einheit (nur änderbar, solange keine Gabe erfasst ist)</span>
    <div class="chips" role="radiogroup" aria-labelledby="{uid}-unit">
      {#each UNITS as option (option)}
        <button
          type="button"
          class="chip"
          role="radio"
          aria-checked={unit === option}
          onclick={() => (unit = option)}
        >
          {formatUnit(option)}
        </button>
      {/each}
    </div>
  </div>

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
    <button type="button" class="text" onclick={oncancel}>Abbrechen</button>
    <button type="submit" class="filled" disabled={saving}>Speichern</button>
  </div>
</form>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }
</style>
