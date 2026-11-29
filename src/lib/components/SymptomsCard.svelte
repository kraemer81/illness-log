<script lang="ts">
  import { onDestroy } from 'svelte';
  import { useStore } from '../store/context';
  import type { Symptom } from '../store/store';
  import CatalogCard from './CatalogCard.svelte';
  import SymptomForm from './SymptomForm.svelte';

  const store = useStore();

  let symptoms = $state<Symptom[]>([]);

  const subscription = store.watchCatalog().subscribe((catalog) => {
    symptoms = catalog.symptoms;
  });
  onDestroy(() => subscription.unsubscribe());
</script>

<CatalogCard
  heading="Symptome"
  kindName="Symptom"
  items={symptoms}
  mergeTargets={(symptom) => symptoms.filter((s) => s.id !== symptom.id)}
  noMergeTarget={() => 'Es gibt kein anderes Symptom, mit dem es sich zusammenführen ließe.'}
  remove={store.deleteSymptom}
  restore={store.restoreSymptom}
  merge={store.mergeSymptom}
>
  {#snippet editor(symptom: Symptom, close: () => void)}
    <SymptomForm
      initial={symptom}
      onsubmit={async (fields) => {
        await store.updateSymptom(symptom.id, fields);
        close();
      }}
      oncancel={close}
    />
  {/snippet}
</CatalogCard>
