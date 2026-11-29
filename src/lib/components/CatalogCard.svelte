<script lang="ts" generics="T extends { id: string; name: string; archived: boolean }">
  import type { Snippet } from 'svelte';
  import { errorMessage } from '../errorMessage';
  import type { CatalogDeletion } from '../store/store';

  let {
    label,
    kindName,
    items,
    intro,
    details,
    editor,
    mergeTargets,
    noMergeTarget,
    remove,
    restore,
    merge,
  }: {
    /** The accessible name of the card, e.g. "Medikamente"; the page title shows it. */
    label: string;
    /** One item of this kind in German, e.g. "Medikament"; neuter like both kinds. */
    kindName: string;
    /** All items of this kind, archived ones included, in display order. */
    items: T[];
    /** Explanatory text at the top of the card. */
    intro?: Snippet;
    /** What is shown under an item's name. */
    details?: Snippet<[T]>;
    /** The form that edits an item; `close` ends editing. */
    editor: Snippet<[T, () => void]>;
    /** The items `item` can be merged into, archived ones included. */
    mergeTargets: (item: T) => T[];
    /** Why `item` can't be merged into anything, shown instead of the choice. */
    noMergeTarget: (item: T) => string;
    remove: (id: string) => Promise<CatalogDeletion>;
    restore: (id: string) => Promise<void>;
    merge: (sourceId: string, targetId: string) => Promise<void>;
  } = $props();

  const uid = $props.id();

  const active = $derived(items.filter((item) => !item.archived));
  const archived = $derived(items.filter((item) => item.archived));

  let editingId = $state<string | undefined>();
  /** What the last delete, restore or merge did, or why it failed. */
  let notice = $state<{ text: string; isError: boolean } | undefined>();

  let deleteDialog = $state<HTMLDialogElement>();
  let pendingDelete = $state<T | undefined>();

  let mergeDialog = $state<HTMLDialogElement>();
  let pendingMerge = $state<T | undefined>();
  let mergeTargetId = $state('');
  let dialogError = $state<string | undefined>();
  let busy = $state(false);

  const targets = $derived(pendingMerge ? mergeTargets(pendingMerge) : []);

  function edit(item: T) {
    editingId = item.id;
    notice = undefined;
  }

  function askDelete(item: T) {
    pendingDelete = item;
    dialogError = undefined;
    notice = undefined;
    deleteDialog?.showModal();
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    const { id, name } = pendingDelete;
    busy = true;
    try {
      const outcome = await remove(id);
      notice = {
        text:
          outcome === 'archived'
            ? `„${name}“ wird noch in Einträgen verwendet und wurde deshalb archiviert.`
            : `„${name}“ wurde gelöscht.`,
        isError: false,
      };
      deleteDialog?.close();
    } catch (e) {
      dialogError = errorMessage(e, `Das ${kindName} konnte nicht gelöscht werden.`);
    } finally {
      busy = false;
    }
  }

  function askMerge(item: T) {
    pendingMerge = item;
    mergeTargetId = mergeTargets(item)[0]?.id ?? '';
    dialogError = undefined;
    notice = undefined;
    mergeDialog?.showModal();
  }

  async function confirmMerge(event: SubmitEvent) {
    event.preventDefault();
    const target = targets.find((t) => t.id === mergeTargetId);
    if (!pendingMerge || !target) return;
    const source = pendingMerge;
    busy = true;
    try {
      await merge(source.id, target.id);
      notice = { text: `„${source.name}“ wurde mit „${target.name}“ zusammengeführt.`, isError: false };
      mergeDialog?.close();
    } catch (e) {
      dialogError = errorMessage(e, 'Das Zusammenführen ist fehlgeschlagen.');
    } finally {
      busy = false;
    }
  }

  async function restoreItem(item: T) {
    try {
      await restore(item.id);
      notice = { text: `„${item.name}“ wird wieder vorgeschlagen.`, isError: false };
    } catch (e) {
      notice = {
        text: errorMessage(e, `Das ${kindName} konnte nicht wiederhergestellt werden.`),
        isError: true,
      };
    }
  }
</script>

<!-- Shown on its own page, whose title already names the kind. -->
<section class="card" aria-label={label}>
  {@render intro?.()}

  <ul class="divided-list">
    {#each active as item (item.id)}
      <li>
        {#if editingId === item.id}
          {@render editor(item, () => (editingId = undefined))}
        {:else}
          <span class="name">{item.name}</span>
          {@render details?.(item)}
          <div class="actions">
            <button type="button" class="text" aria-label="{item.name} bearbeiten" onclick={() => edit(item)}>
              Bearbeiten
            </button>
            <button
              type="button"
              class="text"
              aria-label="{item.name} zusammenführen"
              onclick={() => askMerge(item)}
            >
              Zusammenführen
            </button>
            <button
              type="button"
              class="text danger"
              aria-label="{item.name} löschen"
              onclick={() => askDelete(item)}
            >
              Löschen
            </button>
          </div>
        {/if}
      </li>
    {/each}
  </ul>

  {#if notice}
    <p class={notice.isError ? 'error' : 'notice'} role={notice.isError ? 'alert' : 'status'}>
      {notice.text}
    </p>
  {/if}

  {#if archived.length > 0}
    <h3 id="{uid}-archived">Archiviert</h3>
    <p class="hint">
      Archiviertes bleibt im Verlauf sichtbar, wird beim Erfassen aber nicht mehr vorgeschlagen.
      Tippst du den Namen beim Erfassen ein, wird es wiederhergestellt.
    </p>
    <ul class="divided-list" aria-labelledby="{uid}-archived">
      {#each archived as item (item.id)}
        <li class="archived">
          <div>
            <span class="name">{item.name}</span>
            {@render details?.(item)}
          </div>
          <button
            type="button"
            class="text"
            aria-label="{item.name} wiederherstellen"
            onclick={() => void restoreItem(item)}
          >
            Wiederherstellen
          </button>
        </li>
      {/each}
    </ul>
  {/if}

  <dialog
    bind:this={deleteDialog}
    onclose={() => (pendingDelete = undefined)}
    aria-labelledby="{uid}-delete-heading"
  >
    {#if pendingDelete}
      <h2 id="{uid}-delete-heading">„{pendingDelete.name}“ löschen?</h2>
      <p>
        Wird es noch in Einträgen verwendet, wird es stattdessen archiviert: Die Einträge bleiben
        erhalten, es wird aber nicht mehr vorgeschlagen.
      </p>
      {#if dialogError}
        <p class="error" role="alert">{dialogError}</p>
      {/if}
      <div class="dialog-actions">
        <button type="button" class="text" onclick={() => deleteDialog?.close()}>Abbrechen</button>
        <button type="button" class="filled danger" disabled={busy} onclick={() => void confirmDelete()}>
          Löschen
        </button>
      </div>
    {/if}
  </dialog>

  <dialog
    bind:this={mergeDialog}
    onclose={() => (pendingMerge = undefined)}
    aria-labelledby="{uid}-merge-heading"
  >
    {#if pendingMerge}
      <h2 id="{uid}-merge-heading">„{pendingMerge.name}“ zusammenführen</h2>
      {#if targets.length === 0}
        <p>{noMergeTarget(pendingMerge)}</p>
        <div class="dialog-actions">
          <button type="button" class="text" onclick={() => mergeDialog?.close()}>Schließen</button>
        </div>
      {:else}
        <form onsubmit={(event) => void confirmMerge(event)}>
          <p>
            Alle Einträge mit „{pendingMerge.name}“ bekommen stattdessen das gewählte {kindName}.
            „{pendingMerge.name}“ wird danach gelöscht. Das lässt sich nicht rückgängig machen.
          </p>
          <label class="field">
            <span>Zusammenführen mit</span>
            <select bind:value={mergeTargetId}>
              {#each targets as target (target.id)}
                <option value={target.id}>
                  {target.name}{target.archived ? ' (archiviert, wird wiederhergestellt)' : ''}
                </option>
              {/each}
            </select>
          </label>
          {#if dialogError}
            <p class="error" role="alert">{dialogError}</p>
          {/if}
          <div class="dialog-actions">
            <button type="button" class="text" onclick={() => mergeDialog?.close()}>Abbrechen</button>
            <button type="submit" class="filled" disabled={busy}>Zusammenführen</button>
          </div>
        </form>
      {/if}
    {/if}
  </dialog>
</section>

<style>
  .name {
    font-weight: 500;
    overflow-wrap: anywhere;
    min-width: 0;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    margin-right: calc(-1 * var(--space-3));
  }

  h3 {
    margin: var(--space-5) 0 var(--space-2);
    font-size: var(--font-size-body);
    font-weight: 500;
  }

  .archived {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    margin-right: calc(-1 * var(--space-3));
  }

  .archived > div {
    min-width: 0;
  }

  .notice {
    margin: var(--space-3) 0 0;
    font-size: var(--font-size-label);
    color: var(--color-on-surface-variant);
  }

  .error {
    margin-top: var(--space-3);
  }

  dialog .error {
    margin: 0 0 var(--space-3);
  }

  form {
    display: flex;
    flex-direction: column;
  }

  form .field {
    margin-bottom: var(--space-5);
  }
</style>
