<script lang="ts">
  import { onDestroy } from 'svelte';
  import { errorMessage } from '../errorMessage';
  import { formatAge } from '../format';
  import { personColorCss } from '../personColors';
  import { useStore } from '../store/context';
  import { localIsoDate, type NewPerson, type Person } from '../store/store';
  import PersonForm from './PersonForm.svelte';

  const store = useStore();

  let persons = $state<Person[]>([]);
  /** 'new' while adding, a person id while editing that person. */
  let editing = $state<'new' | string | undefined>();
  let pendingDelete = $state<{ person: Person; entryCount: number } | undefined>();
  let dialog = $state<HTMLDialogElement>();
  /** A failed delete, shown in the card or the open dialog. */
  let deleteError = $state<string | undefined>();

  const subscription = store.watchPersons().subscribe((list) => {
    persons = list;
  });
  onDestroy(() => subscription.unsubscribe());

  const today = localIsoDate(new Date());

  async function add(person: NewPerson) {
    await store.addPerson(person);
    editing = undefined;
  }

  async function update(current: Person, changes: NewPerson) {
    await store.updatePerson(current.id, { ...changes, color: changes.color ?? current.color });
    editing = undefined;
  }

  async function askDelete(person: Person) {
    deleteError = undefined;
    try {
      pendingDelete = { person, entryCount: await store.countEntries(person.id) };
      dialog?.showModal();
    } catch (e) {
      deleteError = errorMessage(e, 'Die Person konnte nicht gelöscht werden.');
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    try {
      await store.deletePerson(pendingDelete.person.id);
      dialog?.close();
    } catch (e) {
      deleteError = errorMessage(e, 'Die Person konnte nicht gelöscht werden.');
    }
  }

  function entriesNotice(count: number): string {
    if (count === 0) return 'Für diese Person sind keine Einträge gespeichert.';
    if (count === 1) return 'Der einzige Eintrag dieser Person wird ebenfalls gelöscht.';
    return `Alle ${count} Einträge dieser Person werden ebenfalls gelöscht.`;
  }
</script>

<section class="card">
  <h2>Personen</h2>

  {#if persons.length === 0 && editing !== 'new'}
    <p class="hint">Lege die erste Person an, um Einträge für sie zu erfassen.</p>
  {/if}

  <ul>
    {#each persons as person (person.id)}
      <li>
        {#if editing === person.id}
          <PersonForm
            initial={person}
            submitLabel="Speichern"
            onsubmit={(changes) => update(person, changes)}
            oncancel={() => (editing = undefined)}
          />
        {:else}
          <div class="person">
            <span class="dot" style:background={personColorCss(person.color)}></span>
            <span class="name">{person.name}</span>
            {#if person.birthDate}
              <span class="age">{formatAge(person.birthDate, today)}</span>
            {/if}
          </div>
          <div class="actions">
            <button type="button" class="text" onclick={() => (editing = person.id)}>
              Bearbeiten
            </button>
            <button type="button" class="text danger" onclick={() => void askDelete(person)}>
              Löschen
            </button>
          </div>
        {/if}
      </li>
    {/each}
  </ul>

  {#if deleteError && !pendingDelete}
    <p class="error" role="alert">{deleteError}</p>
  {/if}

  {#if editing === 'new'}
    <PersonForm submitLabel="Hinzufügen" onsubmit={add} oncancel={() => (editing = undefined)} />
  {:else}
    <button type="button" class="tonal" onclick={() => (editing = 'new')}>
      Person hinzufügen
    </button>
  {/if}

  <dialog
    bind:this={dialog}
    onclose={() => {
      pendingDelete = undefined;
      deleteError = undefined;
    }}
    aria-labelledby="delete-person-heading"
  >
    {#if pendingDelete}
      <h2 id="delete-person-heading">„{pendingDelete.person.name}“ löschen?</h2>
      <p>{entriesNotice(pendingDelete.entryCount)} Das lässt sich nicht rückgängig machen.</p>
      {#if deleteError}
        <p class="error" role="alert">{deleteError}</p>
      {/if}
      <div class="dialog-actions">
        <button type="button" class="text" onclick={() => dialog?.close()}>Abbrechen</button>
        <button type="button" class="filled danger" onclick={() => void confirmDelete()}>
          Löschen
        </button>
      </div>
    {/if}
  </dialog>
</section>

<style>
  ul {
    list-style: none;
    margin: 0 0 var(--space-3);
    padding: 0;
  }

  li {
    padding: var(--space-3) 0;
    border-bottom: 1px solid var(--color-outline-variant);
  }

  li:first-child {
    padding-top: 0;
  }

  .person {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
  }

  .dot {
    flex: none;
    align-self: center;
    width: 16px;
    height: 16px;
    border-radius: var(--radius-full);
  }

  .name {
    font-weight: 500;
    overflow-wrap: anywhere;
    min-width: 0;
  }

  .age {
    flex: none;
    font-size: var(--font-size-label);
    color: var(--color-on-surface-variant);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    margin-right: calc(-1 * var(--space-3));
  }
</style>
