<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { errorMessage } from '../errorMessage';
  import { formatUnit, parseDecimal } from '../format';
  import {
    localIsoDate,
    localTime,
    type Medication,
    type NewEntry,
    type Symptom,
  } from '../store/store';
  import DateInput from './DateInput.svelte';

  let {
    personId,
    medications,
    symptoms,
    onsubmit,
  }: {
    /** The person the entry is for; unset while none is selected. */
    personId: string | undefined;
    /** The medications to offer, sorted by name; archived ones are left out by the caller. */
    medications: Medication[];
    /** The symptoms to offer, sorted by name; archived ones are left out by the caller. */
    symptoms: Symptom[];
    /** Persists the entry; a rejected ValidationError is shown in the form. */
    onsubmit: (entry: NewEntry) => Promise<unknown>;
  } = $props();

  /** How many medication and symptom chips are shown before searching or "weitere…". */
  const CHIP_COUNT = 6;

  let medicationId = $state<string | undefined>();
  let medicationQuery = $state('');
  let amountText = $state('');
  /** In the order they were chosen. */
  let symptomIds = $state<string[]>([]);
  let showAllSymptoms = $state(false);
  let temperatureText = $state('');
  let note = $state('');
  /** The note field is folded away behind "Notiz hinzufügen" until needed. */
  let showNote = $state(false);
  let noteField = $state<HTMLTextAreaElement>();
  /** 'now' takes the moment of saving; 'custom' takes `date` and `time`. */
  let timeMode = $state<'now' | 'custom'>('now');
  let date = $state('');
  let time = $state('');
  let untimed = $state(false);
  /** Latest date the date field offers; set when the time is changed. */
  let maxDate = $state('');

  let error = $state<string | undefined>();
  let saving = $state(false);
  let saved = $state(false);
  let savedTimer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(savedTimer));

  const uid = $props.id();

  const medication = $derived(medications.find((m) => m.id === medicationId));

  const shownMedications = $derived.by(() => {
    const query = medicationQuery.trim().toLocaleLowerCase('de');
    const list = query
      ? medications.filter((m) => m.name.toLocaleLowerCase('de').includes(query))
      : medications.slice(0, CHIP_COUNT);
    return medication && !list.includes(medication) ? [medication, ...list] : list;
  });

  const shownSymptoms = $derived.by(() => {
    if (showAllSymptoms) return symptoms;
    const first = symptoms.slice(0, CHIP_COUNT);
    return [...first, ...symptoms.filter((s) => symptomIds.includes(s.id) && !first.includes(s))];
  });

  async function openNote() {
    showNote = true;
    await tick();
    noteField?.focus();
  }

  function toggleMedication(id: string) {
    medicationId = medicationId === id ? undefined : id;
    amountText = '';
  }

  function toggleSymptom(id: string) {
    symptomIds = symptomIds.includes(id)
      ? symptomIds.filter((other) => other !== id)
      : [...symptomIds, id];
  }

  /** Switches from "Jetzt" to an editable date and time, starting at the current moment. */
  function customizeTime() {
    const moment = new Date();
    maxDate = localIsoDate(moment);
    date = maxDate;
    time = localTime(moment);
    timeMode = 'custom';
  }

  function onUntimedChange() {
    if (untimed && timeMode === 'now') customizeTime();
  }

  function resetTime() {
    timeMode = 'now';
    untimed = false;
  }

  function reset() {
    medicationId = undefined;
    medicationQuery = '';
    amountText = '';
    symptomIds = [];
    showAllSymptoms = false;
    temperatureText = '';
    note = '';
    showNote = false;
    resetTime();
  }

  /** The entry the form describes, or a German message why it can't be built. */
  function buildEntry(): NewEntry | string {
    if (personId === undefined) return 'Bitte wähle zuerst eine Person aus.';
    let amount: number | undefined;
    if (medication && amountText.trim() !== '') {
      amount = parseDecimal(amountText);
      if (amount === undefined) return 'Bitte gib die Menge als Zahl ein, z. B. 2,5.';
    }
    let temperatureC: number | undefined;
    if (temperatureText.trim() !== '') {
      temperatureC = parseDecimal(temperatureText);
      if (temperatureC === undefined) return 'Bitte gib die Temperatur als Zahl ein, z. B. 38,5.';
    }
    const moment = new Date();
    return {
      personId,
      date: timeMode === 'now' ? localIsoDate(moment) : date,
      time: untimed ? null : timeMode === 'now' ? localTime(moment) : time,
      ...(medication && {
        dose: { medicationId: medication.id, ...(amount !== undefined && { amount }) },
      }),
      symptomIds,
      ...(temperatureC !== undefined && { temperatureC }),
      note,
    };
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    error = undefined;
    saved = false;
    clearTimeout(savedTimer);
    const entry = buildEntry();
    if (typeof entry === 'string') {
      error = entry;
      return;
    }
    saving = true;
    try {
      await onsubmit(entry);
      reset();
      saved = true;
      savedTimer = setTimeout(() => (saved = false), 3000);
    } catch (e) {
      error = errorMessage(e, 'Der Eintrag konnte nicht gespeichert werden.');
    } finally {
      saving = false;
    }
  }
</script>

<form onsubmit={submit}>
  <div class="field">
    <span id="{uid}-medication">Medikament</span>
    {#if medications.length > CHIP_COUNT}
      <input
        type="search"
        bind:value={medicationQuery}
        placeholder="Medikament suchen"
        aria-labelledby="{uid}-medication"
        autocomplete="off"
      />
    {/if}
    {#if shownMedications.length > 0}
      <div class="chips" role="group" aria-labelledby="{uid}-medication">
        {#each shownMedications as item (item.id)}
          <button
            type="button"
            class="chip"
            aria-pressed={item.id === medicationId}
            onclick={() => toggleMedication(item.id)}
          >
            {item.name}
          </button>
        {/each}
      </div>
    {:else}
      <p class="hint">Kein passendes Medikament gefunden.</p>
    {/if}
  </div>

  {#if medication}
    <label class="field">
      <span>Menge (optional)</span>
      <span class="suffixed">
        <input bind:value={amountText} inputmode="decimal" autocomplete="off" />
        <span class="suffix">{formatUnit(medication.unit)}</span>
      </span>
    </label>
  {/if}

  <div class="field">
    <span id="{uid}-symptoms">Symptome</span>
    <div class="chips" role="group" aria-labelledby="{uid}-symptoms">
      {#each shownSymptoms as item (item.id)}
        <button
          type="button"
          class="chip"
          aria-pressed={symptomIds.includes(item.id)}
          onclick={() => toggleSymptom(item.id)}
        >
          {item.name}
        </button>
      {/each}
      {#if symptoms.length > CHIP_COUNT}
        <button type="button" class="text" onclick={() => (showAllSymptoms = !showAllSymptoms)}>
          {showAllSymptoms ? 'weniger' : 'weitere…'}
        </button>
      {/if}
    </div>
  </div>

  <label class="field">
    <span>Temperatur (optional)</span>
    <span class="suffixed">
      <input bind:value={temperatureText} inputmode="decimal" autocomplete="off" />
      <span class="suffix">°C</span>
    </span>
  </label>

  {#if showNote}
    <label class="field">
      <span>Notiz (optional)</span>
      <textarea bind:this={noteField} bind:value={note} rows="2"></textarea>
    </label>
  {:else}
    <button type="button" class="text add-note" onclick={() => void openNote()}>
      + Notiz hinzufügen
    </button>
  {/if}

  <div class="field">
    <span>Zeitpunkt</span>
    {#if timeMode === 'now'}
      <div class="time-row now-row">
        <span class="now">Jetzt</span>
        <button type="button" class="text" onclick={customizeTime}>Ändern</button>
      </div>
    {:else}
      <div class="time-row">
        <DateInput label="Datum" bind:value={date} max={maxDate} required />
        {#if !untimed}
          <label class="field">
            <span>Uhrzeit</span>
            <input type="time" bind:value={time} required />
          </label>
        {/if}
        <button type="button" class="text" onclick={resetTime}>Jetzt</button>
      </div>
    {/if}
    <label class="untimed">
      <input type="checkbox" bind:checked={untimed} onchange={onUntimedChange} />
      ohne Uhrzeit
    </label>
  </div>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}

  <div class="actions">
    <p class="saved" role="status">{saved ? 'Eintrag gespeichert.' : ''}</p>
    <button type="submit" class="filled" disabled={saving}>Speichern</button>
  </div>
</form>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .chips {
    margin-top: var(--space-1);
  }

  /* Left-aligned with the fields above despite the text button's padding. */
  .add-note {
    align-self: flex-start;
    margin: calc(-1 * var(--space-2)) 0 calc(-1 * var(--space-2)) calc(-1 * var(--space-3));
  }

  .time-row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-2);
  }

  .time-row :global(.field) {
    flex: 1 1 140px;
  }

  .now-row {
    align-items: center;
  }

  .now {
    flex: 1;
    color: var(--color-on-surface);
    font-size: var(--font-size-body);
  }

  .untimed {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--touch-target);
    color: var(--color-on-surface);
    font-size: var(--font-size-body);
  }

  /* Undo the text-input styling the surrounding .field gives every input. */
  .untimed input {
    width: 20px;
    height: 20px;
    min-height: 0;
    margin: 0;
    padding: 0;
    accent-color: var(--color-primary);
  }

  .actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-3);
  }

  .saved {
    margin: 0;
    color: var(--color-primary);
    font-size: var(--font-size-label);
  }
</style>
