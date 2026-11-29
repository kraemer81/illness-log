<script lang="ts">
  import { errorMessage } from '../errorMessage';
  import type { Symptom, SymptomFields } from '../store/store';

  let {
    initial,
    onsubmit,
    oncancel,
  }: {
    initial: Symptom;
    /** Persists the symptom; a rejected ValidationError is shown in the form. */
    onsubmit: (symptom: SymptomFields) => Promise<void>;
    oncancel: () => void;
  } = $props();

  // The form edits its own copy; `initial` only seeds it.
  // svelte-ignore state_referenced_locally
  let name = $state(initial.name);
  let error = $state<string | undefined>();
  let saving = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    saving = true;
    error = undefined;
    try {
      await onsubmit({ name });
    } catch (e) {
      error = errorMessage(e, 'Das Symptom konnte nicht gespeichert werden.');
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
