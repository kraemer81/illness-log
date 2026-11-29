<script lang="ts">
  import { onDestroy } from 'svelte';
  import { formatHours, formatUnit } from '../format';
  import { useStore } from '../store/context';
  import type { Medication } from '../store/store';
  import CatalogCard from './CatalogCard.svelte';
  import MedicationForm from './MedicationForm.svelte';

  const store = useStore();

  let medications = $state<Medication[]>([]);

  const subscription = store.watchCatalog().subscribe((catalog) => {
    medications = catalog.medications;
  });
  onDestroy(() => subscription.unsubscribe());
</script>

<CatalogCard
  heading="Medikamente"
  kindName="Medikament"
  items={medications}
  mergeTargets={(medication) =>
    medications.filter((m) => m.id !== medication.id && m.unit === medication.unit)}
  noMergeTarget={(medication) =>
    `Es gibt kein anderes Medikament mit der Einheit ${formatUnit(medication.unit)}. Nur Medikamente mit derselben Einheit lassen sich zusammenführen.`}
  remove={store.deleteMedication}
  restore={store.restoreMedication}
  merge={store.mergeMedication}
>
  {#snippet intro()}
    <p class="hint">
      Ist ein Mindestabstand eingetragen, zeigt „Zuletzt gegeben“, ab wann die nächste Gabe möglich
      ist. Die App schlägt keine Abstände vor und hindert dich nie am Speichern.
    </p>
  {/snippet}

  {#snippet details(medication: Medication)}
    <div class="details">
      {formatUnit(medication.unit)} ·
      {medication.minIntervalHours === undefined
        ? 'kein Mindestabstand'
        : `Mindestabstand ${formatHours(medication.minIntervalHours)}`}
    </div>
  {/snippet}

  {#snippet editor(medication: Medication, close: () => void)}
    <MedicationForm
      initial={medication}
      onsubmit={async (fields) => {
        await store.updateMedication(medication.id, fields);
        close();
      }}
      oncancel={close}
    />
  {/snippet}
</CatalogCard>

<style>
  .details {
    font-size: var(--font-size-label);
    color: var(--color-on-surface-variant);
  }
</style>
