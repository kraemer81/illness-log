<script lang="ts">
  import { errorDetail, errorMessage } from '../errorMessage';
  import { formatCount, formatDayHeading, formatRestoreSuccess } from '../format';
  import { saveFile } from '../saveFile';
  import { useStore } from '../store/context';
  import {
    backupFileName,
    localIsoDate,
    readBackup,
    writeBackup,
    type Backup,
  } from '../store/store';

  const store = useStore();

  type Action = 'export' | 'restore' | 'delete';

  const progressLabels: Record<Action, string> = {
    export: 'Wird exportiert…',
    restore: 'Wird wiederhergestellt…',
    delete: 'Wird gelöscht…',
  };

  let error = $state<string | undefined>();
  /** Technical details of an unexpected error, for diagnosing it on the phone. */
  let detail = $state<string | undefined>();
  /** The success message of the last action. */
  let status = $state<string | undefined>();
  /** The running action, shown on its button; all actions are disabled meanwhile. */
  let busy = $state<Action | undefined>();
  let fileInput = $state<HTMLInputElement>();
  /**
   * The backup read from the chosen file, while asking whether to restore it.
   * Raw, so it stays a plain object: IndexedDB can't store Svelte's state proxies.
   */
  let pendingRestore = $state.raw<Backup | undefined>();
  let restoreDialog = $state<HTMLDialogElement>();
  let deleteDialog = $state<HTMLDialogElement>();

  /** Clears earlier messages, runs `work` as `action` and shows its error, if any. */
  async function run(action: Action, work: () => Promise<void>, failure: string) {
    error = undefined;
    detail = undefined;
    status = undefined;
    busy = action;
    try {
      await work();
    } catch (e) {
      error = errorMessage(e, failure);
      detail = errorDetail(e);
    } finally {
      busy = undefined;
    }
  }

  function exportBackup() {
    void run('export', async () => {
      const backup = await store.exportBackup();
      const file = new File([writeBackup(backup)], backupFileName(backup), {
        type: 'application/json',
      });
      // Closing the share sheet saved nothing, so there is nothing to report.
      if (await saveFile(file)) status = 'Sicherung exportiert.';
    }, 'Die Sicherung konnte nicht erstellt werden.');
  }

  function chooseBackupFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    // Reset, so choosing the same file again fires another change.
    input.value = '';
    if (!file) return;
    void run('restore', async () => {
      pendingRestore = readBackup(await file.text());
      restoreDialog?.showModal();
    }, 'Die Datei konnte nicht gelesen werden.');
  }

  async function confirmRestore() {
    const backup = pendingRestore;
    restoreDialog?.close();
    if (!backup) return;
    await run('restore', async () => {
      await store.restoreBackup(backup);
      status = formatRestoreSuccess(backup.persons.length, backup.entries.length);
    }, 'Die Sicherung konnte nicht wiederhergestellt werden.');
  }

  async function confirmDelete() {
    deleteDialog?.close();
    await run('delete', async () => {
      await store.deleteAllData();
      status = 'Alle Daten wurden gelöscht.';
    }, 'Die Daten konnten nicht gelöscht werden.');
  }
</script>

<section class="card">
  <h2>Sicherung</h2>
  <p class="hint">
    Sichere alle Personen, Einträge, Medikamente, Symptome und Einstellungen in einer Datei, z. B.
    vor einem Gerätewechsel. Die Daten liegen sonst nur auf diesem Gerät.
  </p>

  {#snippet label(action: Action, idle: string)}
    {#if busy === action}
      <span class="spinner" aria-hidden="true"></span>{progressLabels[action]}
    {:else}
      {idle}
    {/if}
  {/snippet}

  <div class="actions">
    <button
      type="button"
      class="tonal"
      class:busy={busy === 'export'}
      disabled={busy !== undefined}
      onclick={exportBackup}
    >
      {@render label('export', 'Sicherung exportieren')}
    </button>
    <button
      type="button"
      class="tonal"
      class:busy={busy === 'restore'}
      disabled={busy !== undefined}
      onclick={() => fileInput?.click()}
    >
      {@render label('restore', 'Sicherung wiederherstellen')}
    </button>
    <button
      type="button"
      class="text danger"
      class:busy={busy === 'delete'}
      disabled={busy !== undefined}
      onclick={() => deleteDialog?.showModal()}
    >
      {@render label('delete', 'Alle Daten löschen')}
    </button>
  </div>
  <input
    bind:this={fileInput}
    type="file"
    accept=".json,application/json"
    hidden
    onchange={chooseBackupFile}
  />

  {#if error}
    <p class="error" role="alert">
      {error}
      {#if detail}<code>{detail}</code>{/if}
    </p>
  {/if}
  <p class="status" role="status">{status ?? ''}</p>

  <dialog
    bind:this={restoreDialog}
    onclose={() => (pendingRestore = undefined)}
    aria-labelledby="restore-heading"
  >
    {#if pendingRestore}
      <h2 id="restore-heading">Sicherung wiederherstellen?</h2>
      <p>
        Die Sicherung vom {formatDayHeading(localIsoDate(new Date(pendingRestore.exportedAt)))}
        enthält {formatCount(pendingRestore.persons.length, 'Person', 'Personen')} und
        {formatCount(pendingRestore.entries.length, 'Eintrag', 'Einträge')}. Alle aktuellen Daten werden
        dabei ersetzt. Das lässt sich nicht rückgängig machen.
      </p>
      <div class="dialog-actions">
        <button type="button" class="text" onclick={() => restoreDialog?.close()}>
          Abbrechen
        </button>
        <button type="button" class="filled danger" onclick={() => void confirmRestore()}>
          Wiederherstellen
        </button>
      </div>
    {/if}
  </dialog>

  <dialog bind:this={deleteDialog} aria-labelledby="delete-all-heading">
    <h2 id="delete-all-heading">Alle Daten löschen?</h2>
    <p>
      Alle Personen und Einträge werden gelöscht, der Katalog und die Einstellungen werden wie nach
      der Installation zurückgesetzt. Das lässt sich nicht rückgängig machen. Exportiere vorher eine
      Sicherung, wenn du die Daten behalten willst.
    </p>
    <div class="dialog-actions">
      <button type="button" class="text" onclick={() => deleteDialog?.close()}>Abbrechen</button>
      <button type="button" class="filled danger" onclick={() => void confirmDelete()}>
        Alles löschen
      </button>
    </div>
  </dialog>
</section>

<style>
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .actions button {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }

  /* The running action stays readable while all actions are disabled. */
  .actions button.busy:disabled {
    opacity: 1;
  }

  .spinner {
    width: 18px;
    height: 18px;
    flex: none;
    border: 2px solid currentColor;
    border-right-color: transparent;
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spinner {
      animation-duration: 2.4s;
    }
  }

  .error,
  .status {
    margin-top: var(--space-3);
  }

  .error code {
    display: block;
    overflow-wrap: anywhere;
    color: var(--color-on-surface-variant);
  }

  .status {
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-m);
    background: var(--color-primary-container);
    color: var(--color-on-primary-container);
    font-weight: 500;
  }

  /* Kept in the DOM while empty, so screen readers announce the next status. */
  .status:empty {
    margin: 0;
    padding: 0;
  }
</style>
