<script lang="ts">
  import { errorMessage } from '../errorMessage';
  import { formatDayHeading } from '../format';
  import { useStore } from '../store/context';
  import type { HistoryEntry, Medication, NewEntry, Person, Suggestions } from '../store/store';
  import EntryForm from './EntryForm.svelte';

  let { persons }: { persons: Person[] } = $props();

  const store = useStore();
  const uid = $props.id();

  let dialog = $state<HTMLDialogElement>();
  /** The entry being edited and what the form offers for it; unset while closed. */
  let editing = $state<
    | { entry: HistoryEntry; suggestions: Suggestions; archivedMedications: Medication[] }
    | undefined
  >();
  /** The dialog asks before deleting. */
  let confirmingDelete = $state(false);
  let deleteError = $state<string | undefined>();
  let deleting = $state(false);
  /** Why the entry couldn't be opened; the dialog then shows only this. */
  let openError = $state<string | undefined>();

  /**
   * Opens the dialog for `entry`. The form offers the suggestions of the
   * entry's person plus the archived items the entry uses, so they stay
   * visible and can be kept without being restored.
   */
  export async function open(entry: HistoryEntry) {
    openError = undefined;
    confirmingDelete = false;
    deleteError = undefined;
    try {
      const [suggestions, medications] = await Promise.all([
        store.listSuggestions(entry.personId),
        store.listMedications(),
      ]);
      editing = {
        entry,
        suggestions: {
          medications: [
            ...suggestions.medications,
            ...(entry.medication?.archived ? [entry.medication] : []),
          ],
          symptoms: [...suggestions.symptoms, ...entry.symptoms.filter((s) => s.archived)],
        },
        archivedMedications: medications.filter((m) => m.archived),
      };
    } catch (e) {
      openError = errorMessage(e, 'Der Eintrag konnte nicht geöffnet werden.');
    }
    dialog?.showModal();
  }

  async function save(id: string, entry: NewEntry) {
    await store.updateEntry(id, entry);
    dialog?.close();
  }

  async function confirmDelete(id: string) {
    deleting = true;
    deleteError = undefined;
    try {
      await store.deleteEntry(id);
      dialog?.close();
    } catch (e) {
      deleteError = errorMessage(e, 'Der Eintrag konnte nicht gelöscht werden.');
    } finally {
      deleting = false;
    }
  }
</script>

<dialog
  bind:this={dialog}
  onclose={() => {
    editing = undefined;
    openError = undefined;
  }}
  aria-labelledby="{uid}-heading"
>
  {#if openError}
    <h2 id="{uid}-heading">Eintrag bearbeiten</h2>
    <p class="error" role="alert">{openError}</p>
    <div class="dialog-actions">
      <button type="button" class="text" onclick={() => dialog?.close()}>Schließen</button>
    </div>
  {:else if editing}
    {@const { entry } = editing}
    {#if confirmingDelete}
      <h2 id="{uid}-heading">Eintrag löschen?</h2>
      <p>
        Der Eintrag für {entry.person.name} vom {formatDayHeading(entry.date)}
        {entry.time ? `um ${entry.time}` : '(ganztags)'} wird gelöscht. Das lässt sich nicht
        rückgängig machen.
      </p>
      {#if deleteError}
        <p class="error" role="alert">{deleteError}</p>
      {/if}
      <div class="dialog-actions">
        <button type="button" class="text" onclick={() => (confirmingDelete = false)}>
          Abbrechen
        </button>
        <button
          type="button"
          class="filled danger"
          disabled={deleting}
          onclick={() => void confirmDelete(entry.id)}
        >
          Löschen
        </button>
      </div>
    {:else}
      <header class="edit-header">
        <h2 id="{uid}-heading">Eintrag bearbeiten</h2>
        <!-- Closes like "Abbrechen", so the long form needn't be scrolled to its end. -->
        <button type="button" class="icon" aria-label="Schließen" onclick={() => dialog?.close()}>
          <!-- Material Icons "close" (Apache License 2.0). -->
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"
            />
          </svg>
        </button>
      </header>
      <EntryForm
        editedEntry={entry}
        {persons}
        medications={editing.suggestions.medications}
        archivedMedications={editing.archivedMedications}
        symptoms={editing.suggestions.symptoms}
        lastAmount={store.lastAmount}
        onsubmit={(changes) => save(entry.id, changes)}
      >
        {#snippet actions()}
          <button type="button" class="text danger delete" onclick={() => (confirmingDelete = true)}>
            Löschen
          </button>
          <button type="button" class="text" onclick={() => dialog?.close()}>Abbrechen</button>
        {/snippet}
      </EntryForm>
    {/if}
  {/if}
</dialog>

<style>
  dialog {
    width: 100%;
  }

  h2 {
    margin-bottom: var(--space-4);
  }

  /* The X sits in the dialog's top right corner, its icon aligned with the padding. */
  .edit-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    margin: calc(-1 * var(--space-3)) calc(-1 * var(--space-3)) var(--space-4) 0;
  }

  .edit-header h2 {
    margin: 0;
  }

  dialog .error {
    margin: 0 0 var(--space-3);
  }

  /* Delete sits apart from the buttons that save or keep the entry. */
  .delete {
    margin-right: auto;
  }
</style>
