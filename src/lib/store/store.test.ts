import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openIllnessLogStore, type IllnessLogStore } from './store';

let dbName: string;
let store: IllnessLogStore;

beforeEach(async () => {
  dbName = `illness-log-test-${crypto.randomUUID()}`;
  store = await openIllnessLogStore(dbName);
});

afterEach(async () => {
  await store.destroy();
});

describe('settings', () => {
  it('follows the system theme on a fresh install', async () => {
    const settings = await store.getSettings();

    expect(settings.themePreference).toBe('system');
  });

  it('keeps the chosen theme after the app is reopened', async () => {
    await store.updateSettings({ themePreference: 'dark' });
    store.close();

    store = await openIllnessLogStore(dbName);
    const settings = await store.getSettings();

    expect(settings.themePreference).toBe('dark');
  });
});

describe('seed catalog', () => {
  it('offers Ibuprofen and Paracetamol in mg without a minimum interval', async () => {
    const medications = await store.listMedications();

    expect(medications.map((m) => [m.name, m.unit, m.minIntervalHours])).toEqual([
      ['Ibuprofen', 'mg', undefined],
      ['Paracetamol', 'mg', undefined],
    ]);
  });

  it('offers the common symptoms, sorted by name', async () => {
    const symptoms = await store.listSymptoms();

    expect(symptoms.map((s) => s.name)).toEqual([
      'Ausschlag',
      'Bauchweh',
      'Durchfall',
      'Erbrechen',
      'Fieber',
      'Halsschmerzen',
      'Husten',
      'Kopfschmerzen',
      'Ohrenschmerzen',
      'Schnupfen',
      'Schwindel',
      'Übelkeit',
    ]);
  });

  it('gives every seeded item a UUID and timestamps', async () => {
    const [medication] = await store.listMedications();

    expect(medication?.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(medication?.createdAt).toBe(medication?.updatedAt);
    expect(medication?.archived).toBe(false);
  });

  it('is not added again when the app is reopened', async () => {
    store.close();

    store = await openIllnessLogStore(dbName);

    expect(await store.listMedications()).toHaveLength(2);
    expect(await store.listSymptoms()).toHaveLength(12);
  });
});
