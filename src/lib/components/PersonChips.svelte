<script lang="ts">
  import { personColorCss } from '../personColors';
  import type { Person } from '../store/store';

  let {
    persons,
    selectedId,
    labelledby,
    onselect,
    onselectall,
  }: {
    persons: Person[];
    /** The chosen person; unset chooses "Alle" if offered, else nobody. */
    selectedId: string | undefined;
    /** The id of the element that names the choice. */
    labelledby: string;
    onselect: (id: string) => void;
    /** Offers "Alle" in front of the persons when set. */
    onselectall?: () => void;
  } = $props();
</script>

<div class="chips" role="radiogroup" aria-labelledby={labelledby}>
  {#if onselectall}
    <button
      type="button"
      class="chip"
      role="radio"
      aria-checked={selectedId === undefined}
      onclick={onselectall}
    >
      Alle
    </button>
  {/if}
  {#each persons as person (person.id)}
    <button
      type="button"
      class="chip"
      role="radio"
      aria-checked={person.id === selectedId}
      onclick={() => onselect(person.id)}
    >
      <span class="person-dot" style:background={personColorCss(person.color)}></span>
      {person.name}
    </button>
  {/each}
</div>
