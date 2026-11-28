<script lang="ts">
  import { errorMessage } from '../errorMessage';
  import { PERSON_COLOR_LABELS, personColorCss } from '../personColors';
  import { localIsoDate, PERSON_COLORS, type NewPerson, type PersonColor } from '../store/store';
  import DateInput from './DateInput.svelte';

  let {
    initial,
    submitLabel,
    onsubmit,
    oncancel,
  }: {
    /** Values to edit; omitted when adding a new person. */
    initial?: NewPerson;
    submitLabel: string;
    /** Persists the person; a rejected ValidationError is shown in the form. */
    onsubmit: (person: NewPerson) => Promise<void>;
    oncancel: () => void;
  } = $props();

  // The form edits its own copy; `initial` only seeds it.
  // svelte-ignore state_referenced_locally
  let name = $state(initial?.name ?? '');
  /** Unset while adding means: the store picks an unused color. */
  // svelte-ignore state_referenced_locally
  let color = $state<PersonColor | undefined>(initial?.color);
  // svelte-ignore state_referenced_locally
  let birthDate = $state(initial?.birthDate ?? '');
  let error = $state<string | undefined>();
  let saving = $state(false);

  const today = localIsoDate(new Date());
  const uid = $props.id();
  const colorLabelId = `${uid}-color`;

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    saving = true;
    error = undefined;
    try {
      await onsubmit({
        name,
        ...(color !== undefined && { color }),
        ...(birthDate !== '' && { birthDate }),
      });
    } catch (e) {
      error = errorMessage(e, 'Die Person konnte nicht gespeichert werden.');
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
    <span id={colorLabelId}>Farbe{initial ? '' : ' (sonst wird eine freie gewählt)'}</span>
    <div class="swatches" role="radiogroup" aria-labelledby={colorLabelId}>
      {#each PERSON_COLORS as value (value)}
        <button
          type="button"
          role="radio"
          aria-checked={color === value}
          aria-label={PERSON_COLOR_LABELS[value]}
          style:--swatch={personColorCss(value)}
          onclick={() => (color = value)}
        ></button>
      {/each}
    </div>
  </div>

  <div class="birth-date">
    <DateInput label="Geburtsdatum (optional)" bind:value={birthDate} max={today} />
    {#if birthDate !== ''}
      <button type="button" class="text" onclick={() => (birthDate = '')}>Entfernen</button>
    {/if}
  </div>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}

  <div class="actions">
    <button type="button" class="text" onclick={oncancel}>Abbrechen</button>
    <button type="submit" class="filled" disabled={saving}>{submitLabel}</button>
  </div>
</form>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }

  /* A 48px touch target around a 32px dot; the chosen one gets a ring. */
  .swatches button {
    width: var(--touch-target);
    height: var(--touch-target);
    padding: 0;
    border: none;
    border-radius: var(--radius-full);
    background: none;
    cursor: pointer;
  }

  .swatches button::before {
    content: '';
    display: block;
    width: 32px;
    height: 32px;
    margin: auto;
    border-radius: var(--radius-full);
    background: var(--swatch);
  }

  .swatches button[aria-checked='true']::before {
    outline: 3px solid var(--color-on-surface);
    outline-offset: 3px;
  }

  .birth-date {
    display: flex;
    align-items: flex-end;
    gap: var(--space-2);
  }

  .birth-date :global(.field) {
    flex: 1;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }
</style>
