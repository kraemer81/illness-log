<script lang="ts">
  import { onDestroy, tick, type Snippet } from 'svelte';
  import { errorMessage } from '../errorMessage';
  import { formatDecimalInput, formatUnit, parseDecimal } from '../format';
  import {
    localIsoDate,
    localTime,
    nameKey,
    UNITS,
    type DoseStatusLine,
    type Entry,
    type Medication,
    type MedicationRef,
    type NewEntry,
    type Person,
    type Symptom,
    type Unit,
  } from '../store/store';
  import DateInput from './DateInput.svelte';
  import PersonChips from './PersonChips.svelte';

  let {
    personId,
    editedEntry,
    persons = [],
    medications,
    archivedMedications,
    symptoms,
    lastAmount,
    onsubmit,
    actions,
  }: {
    /** The person a new entry is for; unset while none is selected. Ignored when editing. */
    personId?: string;
    /**
     * The entry to edit. The form then starts with its values, lets the person
     * be changed among `persons`, and is neither cleared nor confirmed after
     * saving: the caller closes it.
     */
    editedEntry?: Entry;
    /** The persons an edited entry can be moved to. */
    persons?: Person[];
    /**
     * The medications to offer, most used first. Archived ones are left out by
     * the caller, except the one of an edited entry.
     */
    medications: Medication[];
    /**
     * Archived medications: typing one's name offers it again with its own
     * unit, and saving restores it (ADR 0003).
     */
    archivedMedications: Medication[];
    /**
     * The symptoms to offer, most used first. Archived ones are left out by
     * the caller, except those of an edited entry.
     */
    symptoms: Symptom[];
    /** The amount to pre-fill when a medication is chosen for a person. */
    lastAmount: (personId: string, medicationId: string) => Promise<number | undefined>;
    /** Persists the entry; a rejected ValidationError is shown in the form. */
    onsubmit: (entry: NewEntry) => Promise<unknown>;
    /** Further buttons shown left of Speichern. */
    actions?: Snippet;
  } = $props();

  /** How many medication and symptom chips are shown before searching or "weitere…". */
  const CHIP_COUNT = 6;

  /** An existing medication, chosen by id. */
  let medicationId = $state<string | undefined>();
  /**
   * A medication typed in the search that is not offered: a new one with the
   * unit still to choose, or an archived one with its own unit and id.
   */
  let newMedication = $state<{ name: string; unit?: Unit; archivedId?: string } | undefined>();
  let medicationQuery = $state('');
  let amountText = $state('');
  /** Whether the amount was typed rather than pre-filled; a typed amount is never replaced. */
  let amountTyped = false;
  /** Existing symptoms in the order they were chosen. */
  let symptomIds = $state<string[]>([]);
  /** Symptoms typed in the search that are not in the catalog yet. */
  let newSymptoms = $state<string[]>([]);
  let symptomQuery = $state('');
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

  let submitButton = $state<HTMLButtonElement>();

  let error = $state<string | undefined>();
  let saving = $state(false);
  let saved = $state(false);
  let savedTimer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(savedTimer));

  /** The person an edited entry is moved to. */
  let editedPersonId = $state<string | undefined>();
  /** The person the entry is for. */
  const entryPersonId = $derived(editedEntry ? editedPersonId : personId);

  /** Starts the form with the values of an entry to edit. */
  function fill(entry: Entry) {
    editedPersonId = entry.personId;
    medicationId = entry.dose?.medicationId;
    if (entry.dose?.amount !== undefined) amountText = formatDecimalInput(entry.dose.amount);
    // Keeps the entry's amount instead of the person's last amount.
    amountTyped = true;
    symptomIds = [...entry.symptomIds];
    if (entry.temperatureC !== undefined) temperatureText = formatDecimalInput(entry.temperatureC);
    note = entry.note ?? '';
    showNote = note !== '';
    timeMode = 'custom';
    maxDate = localIsoDate(new Date());
    date = entry.date;
    time = entry.time ?? '';
    untimed = entry.time === null;
  }
  // The form edits its own copy; `editedEntry` only seeds it.
  // svelte-ignore state_referenced_locally
  if (editedEntry) fill(editedEntry);

  const uid = $props.id();

  const medication = $derived(medications.find((m) => m.id === medicationId));
  /** The unit of the chosen medication, existing or new. */
  const unit = $derived(medication?.unit ?? newMedication?.unit);

  /** Items whose name contains `query`, regardless of case. */
  function matching<T extends { name: string }>(items: T[], query: string): T[] {
    const key = nameKey(query.trim());
    return items.filter((item) => nameKey(item.name).includes(key));
  }

  /** The item named exactly `query`, regardless of case. */
  function named<T extends { name: string }>(items: T[], query: string): T | undefined {
    const key = nameKey(query.trim());
    return items.find((item) => nameKey(item.name) === key);
  }

  const shownMedications = $derived.by(() => {
    const list = medicationQuery.trim()
      ? matching(medications, medicationQuery)
      : medications.slice(0, CHIP_COUNT);
    return medication && !list.includes(medication) ? [medication, ...list] : list;
  });

  /** The typed medication name if no medication has it yet. */
  const medicationToCreate = $derived.by(() => {
    const name = medicationQuery.trim();
    if (!name || named(medications, name)) return undefined;
    return newMedication && nameKey(newMedication.name) === nameKey(name) ? undefined : name;
  });

  const shownSymptoms = $derived.by(() => {
    const list = symptomQuery.trim()
      ? matching(symptoms, symptomQuery)
      : showAllSymptoms
        ? symptoms
        : symptoms.slice(0, CHIP_COUNT);
    return [...list, ...symptoms.filter((s) => symptomIds.includes(s.id) && !list.includes(s))];
  });

  /** The typed symptom name if no symptom has it yet. */
  const symptomToCreate = $derived.by(() => {
    const name = symptomQuery.trim();
    if (!name || named(symptoms, name)) return undefined;
    return newSymptoms.some((other) => nameKey(other) === nameKey(name)) ? undefined : name;
  });

  /** The typed medication name if it belongs to an archived medication. */
  const archivedToReuse = $derived(
    medicationToCreate === undefined ? undefined : named(archivedMedications, medicationToCreate),
  );

  // Pre-fills the amount this person got last time, again whenever the person
  // or medication changes, unless an amount was typed.
  $effect(() => {
    const id = medicationId ?? newMedication?.archivedId;
    const person = entryPersonId;
    if (person === undefined || id === undefined) return;
    let current = true;
    lastAmount(person, id).then(
      (amount) => {
        if (current && !amountTyped) amountText = amount === undefined ? '' : formatDecimalInput(amount);
      },
      // Without a pre-fill the amount is simply typed.
      () => undefined,
    );
    return () => {
      current = false;
    };
  });

  async function openNote() {
    showNote = true;
    await tick();
    noteField?.focus();
  }

  function clearAmount() {
    amountText = '';
    amountTyped = false;
  }

  function toggleMedication(id: string) {
    medicationId = medicationId === id ? undefined : id;
    newMedication = undefined;
    medicationQuery = '';
    clearAmount();
  }

  function createMedication(name: string) {
    medicationId = undefined;
    const archived = named(archivedMedications, name);
    newMedication = archived
      ? { name: archived.name, unit: archived.unit, archivedId: archived.id }
      : { name };
    medicationQuery = '';
    clearAmount();
  }

  function removeNewMedication() {
    newMedication = undefined;
    clearAmount();
  }

  function toggleSymptom(id: string) {
    symptomIds = symptomIds.includes(id)
      ? symptomIds.filter((other) => other !== id)
      : [...symptomIds, id];
    symptomQuery = '';
  }

  function createSymptom(name: string) {
    newSymptoms = [...newSymptoms, name];
    symptomQuery = '';
  }

  function removeNewSymptom(name: string) {
    newSymptoms = newSymptoms.filter((other) => other !== name);
  }

  /** Enter in the medication search picks the only or exact match, else offers to create. */
  function onMedicationKeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const match = named(medications, medicationQuery) ?? onlyMatch(medications, medicationQuery);
    if (match) {
      if (match.id !== medicationId) toggleMedication(match.id);
      else medicationQuery = '';
    } else if (medicationToCreate) {
      createMedication(medicationToCreate);
    }
  }

  /** Enter in the symptom search picks the only or exact match, else creates it. */
  function onSymptomKeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const match = named(symptoms, symptomQuery) ?? onlyMatch(symptoms, symptomQuery);
    if (match) {
      if (!symptomIds.includes(match.id)) toggleSymptom(match.id);
      else symptomQuery = '';
    } else if (symptomToCreate) {
      createSymptom(symptomToCreate);
    }
  }

  function onlyMatch<T extends { name: string }>(items: T[], query: string): T | undefined {
    if (!query.trim()) return undefined;
    const found = matching(items, query);
    return found.length === 1 ? found[0] : undefined;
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
    newMedication = undefined;
    medicationQuery = '';
    clearAmount();
    symptomIds = [];
    newSymptoms = [];
    symptomQuery = '';
    showAllSymptoms = false;
    temperatureText = '';
    note = '';
    showNote = false;
    resetTime();
  }

  /**
   * "Erneut geben": fills the form with this dose's medication, amount and
   * symptoms, given now, and scrolls Speichern into view. Nothing is saved.
   * Symptoms that are no longer offered are left out.
   */
  export async function repeat(line: DoseStatusLine) {
    reset();
    clearFeedback();
    medicationId = line.medication.id;
    if (line.amount !== undefined) amountText = formatDecimalInput(line.amount);
    // Keeps the pre-filled amount even if the last amount arrives later.
    amountTyped = true;
    const offered = new Set(symptoms.map((s) => s.id));
    symptomIds = line.symptomIds.filter((id) => offered.has(id));
    await tick();
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    submitButton?.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  /** Hides the error and the "saved" message. */
  function clearFeedback() {
    error = undefined;
    saved = false;
    clearTimeout(savedTimer);
  }

  /** The dose the form describes, or a German message why it can't be built. */
  function buildDose(): NewEntry['dose'] | string {
    if (!medication && !newMedication) return undefined;
    let amount: number | undefined;
    if (amountText.trim() !== '') {
      amount = parseDecimal(amountText);
      if (amount === undefined) return 'Bitte gib die Menge als Zahl ein, z. B. 2,5.';
    }
    let ref: MedicationRef;
    if (medication) {
      ref = { id: medication.id };
    } else {
      const { name, unit } = newMedication!;
      if (!unit) return `Bitte wähle eine Einheit für „${name}“.`;
      ref = { name, unit };
    }
    return { medication: ref, ...(amount !== undefined && { amount }) };
  }

  /** The entry the form describes, or a German message why it can't be built. */
  function buildEntry(): NewEntry | string {
    const personId = entryPersonId;
    if (personId === undefined) return 'Bitte wähle zuerst eine Person aus.';
    const dose = buildDose();
    if (typeof dose === 'string') return dose;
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
      ...(dose && { dose }),
      symptoms: [...symptomIds.map((id) => ({ id })), ...newSymptoms.map((name) => ({ name }))],
      ...(temperatureC !== undefined && { temperatureC }),
      note,
    };
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    clearFeedback();
    const entry = buildEntry();
    if (typeof entry === 'string') {
      error = entry;
      return;
    }
    saving = true;
    try {
      await onsubmit(entry);
      if (!editedEntry) {
        reset();
        saved = true;
        savedTimer = setTimeout(() => (saved = false), 3000);
      }
    } catch (e) {
      error = errorMessage(e, 'Der Eintrag konnte nicht gespeichert werden.');
    } finally {
      saving = false;
    }
  }
</script>

<form onsubmit={submit}>
  {#if editedEntry}
    <div class="field">
      <span id="{uid}-person">Person</span>
      <PersonChips
        {persons}
        selectedId={editedPersonId}
        labelledby="{uid}-person"
        onselect={(id) => (editedPersonId = id)}
      />
    </div>
  {/if}

  <div class="field">
    <span id="{uid}-medication">Medikament</span>
    <input
      type="search"
      bind:value={medicationQuery}
      onkeydown={onMedicationKeydown}
      placeholder="Suchen oder neu anlegen"
      aria-labelledby="{uid}-medication"
      autocomplete="off"
      enterkeyhint="done"
    />
    <div class="chips" role="group" aria-labelledby="{uid}-medication">
      {#if newMedication}
        <button type="button" class="chip" aria-pressed="true" onclick={removeNewMedication}>
          {newMedication.name} ({newMedication.archivedId ? 'archiviert' : 'neu'})
        </button>
      {/if}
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
      {#if medicationToCreate}
        {@const name = medicationToCreate}
        <button type="button" class="chip" onclick={() => createMedication(name)}>
          {archivedToReuse ? `„${archivedToReuse.name}“ wieder verwenden` : `+ „${name}“ anlegen`}
        </button>
      {/if}
    </div>
  </div>

  {#if newMedication && !newMedication.archivedId}
    <div class="field">
      <span id="{uid}-unit">Einheit für „{newMedication.name}“</span>
      <div class="chips" role="radiogroup" aria-labelledby="{uid}-unit">
        {#each UNITS as option (option)}
          <button
            type="button"
            class="chip"
            role="radio"
            aria-checked={newMedication.unit === option}
            onclick={() => (newMedication = { ...newMedication!, unit: option })}
          >
            {formatUnit(option)}
          </button>
        {/each}
      </div>
    </div>
  {/if}

  {#if medication || newMedication}
    <label class="field">
      <span>Menge (optional)</span>
      <span class="suffixed">
        <input
          bind:value={amountText}
          oninput={() => (amountTyped = true)}
          inputmode="decimal"
          autocomplete="off"
        />
        {#if unit}
          <span class="suffix">{formatUnit(unit)}</span>
        {/if}
      </span>
    </label>
  {/if}

  <div class="field">
    <span id="{uid}-symptoms">Symptome</span>
    <input
      type="search"
      bind:value={symptomQuery}
      onkeydown={onSymptomKeydown}
      placeholder="Suchen oder neu anlegen"
      aria-labelledby="{uid}-symptoms"
      autocomplete="off"
      enterkeyhint="done"
    />
    <div class="chips" role="group" aria-labelledby="{uid}-symptoms">
      {#each newSymptoms as name (name)}
        <button type="button" class="chip" aria-pressed="true" onclick={() => removeNewSymptom(name)}>
          {name} (neu)
        </button>
      {/each}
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
      {#if symptomToCreate}
        {@const name = symptomToCreate}
        <button type="button" class="chip" onclick={() => createSymptom(name)}>
          + „{name}“ anlegen
        </button>
      {/if}
      {#if !symptomQuery.trim() && symptoms.length > CHIP_COUNT}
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
    {@render actions?.()}
    <button bind:this={submitButton} type="submit" class="filled" disabled={saving}>Speichern</button>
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
