import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  openIllnessLogStore,
  PERSON_COLORS,
  ValidationError,
  type IllnessLogStore,
  type PersonColor,
} from './store';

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

describe('last selected person', () => {
  it('is remembered after the app is reopened', async () => {
    const mia = await store.addPerson({ name: 'Mia' });
    await store.updateSettings({ lastPersonId: mia.id });
    store.close();

    store = await openIllnessLogStore(dbName);

    expect((await store.getSettings()).lastPersonId).toBe(mia.id);
  });

  it('is forgotten once that person is deleted', async () => {
    const mia = await store.addPerson({ name: 'Mia' });
    await store.updateSettings({ lastPersonId: mia.id });

    await store.deletePerson(mia.id);

    expect((await store.getSettings()).lastPersonId).toBeUndefined();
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

/**
 * Writes `count` minimal symptom entries for `personId` straight into the
 * database. Stopgap until the store can add entries itself (issue #3).
 */
async function seedEntries(personId: string, count: number) {
  const raw = new Dexie(dbName);
  await raw.open();
  const timestamp = new Date().toISOString();
  await raw.table('entries').bulkAdd(
    Array.from({ length: count }, () => ({
      id: crypto.randomUUID(),
      createdAt: timestamp,
      updatedAt: timestamp,
      personId,
      date: '2026-11-28',
      time: null,
      symptomIds: [],
    })),
  );
  raw.close();
}

describe('persons', () => {
  /** The store's clock; tests move it forward explicitly. */
  let clock: Date;

  beforeEach(async () => {
    clock = new Date('2026-11-28T10:00:00');
    store.close();
    store = await openIllnessLogStore(dbName, { now: () => clock });
  });

  it('adds a person with just a name, with a UUID and timestamps', async () => {
    const person = await store.addPerson({ name: '  Mia ' });

    expect(person.name).toBe('Mia');
    expect(person.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(person.createdAt).toBe(clock.toISOString());
    expect(person.updatedAt).toBe(clock.toISOString());
    expect(await store.listPersons()).toEqual([person]);
  });

  it('rejects a blank name', async () => {
    await expect(store.addPerson({ name: '   ' })).rejects.toThrow(
      new ValidationError('Bitte gib einen Namen ein.'),
    );
    expect(await store.listPersons()).toEqual([]);
  });

  it('accepts a name of 60 characters but rejects a longer one', async () => {
    await store.addPerson({ name: 'A'.repeat(60) });

    await expect(store.addPerson({ name: 'B'.repeat(61) })).rejects.toThrow(
      new ValidationError('Der Name darf höchstens 60 Zeichen lang sein.'),
    );
  });

  it('rejects a name another person already has, regardless of case', async () => {
    await store.addPerson({ name: 'Mia' });

    await expect(store.addPerson({ name: 'mIA ' })).rejects.toThrow(
      new ValidationError('Es gibt bereits eine Person mit dem Namen „Mia“.'),
    );
    expect(await store.listPersons()).toHaveLength(1);
  });

  it('gives a new person the first palette color no other person uses', async () => {
    await store.addPerson({ name: 'Mia', color: 'red' });
    await store.addPerson({ name: 'Ben', color: 'yellow' });

    const third = await store.addPerson({ name: 'Lea' });
    const fourth = await store.addPerson({ name: 'Tom' });

    expect(third.color).toBe('orange');
    expect(fourth.color).toBe('green');
  });

  it('gives a new person the first palette color when all are taken', async () => {
    for (const [i, color] of PERSON_COLORS.entries()) {
      await store.addPerson({ name: `Kind ${i}`, color });
    }

    const person = await store.addPerson({ name: 'Noch ein Kind' });

    expect(person.color).toBe('red');
  });

  it('rejects a color outside the palette', async () => {
    await expect(store.addPerson({ name: 'Mia', color: 'black' as PersonColor })).rejects.toThrow(
      new ValidationError('Bitte wähle eine Farbe aus der Palette.'),
    );
  });

  it('keeps a birth date up to today', async () => {
    const person = await store.addPerson({ name: 'Mia', birthDate: '2026-11-28' });

    expect(person.birthDate).toBe('2026-11-28');
    expect((await store.listPersons())[0]?.birthDate).toBe('2026-11-28');
  });

  it('rejects a birth date in the future', async () => {
    await expect(store.addPerson({ name: 'Mia', birthDate: '2026-11-29' })).rejects.toThrow(
      new ValidationError('Das Geburtsdatum darf nicht in der Zukunft liegen.'),
    );
  });

  it.each(['2026-02-30', '28.11.2020', ''])('rejects the birth date %j', async (birthDate) => {
    await expect(store.addPerson({ name: 'Mia', birthDate })).rejects.toThrow(
      new ValidationError('Bitte gib ein gültiges Geburtsdatum ein.'),
    );
  });

  it('lists persons in the order they were created', async () => {
    for (const name of ['Zoe', 'Ben', 'Mia']) {
      await store.addPerson({ name });
      clock = new Date(clock.getTime() + 1000);
    }

    expect((await store.listPersons()).map((p) => p.name)).toEqual(['Zoe', 'Ben', 'Mia']);
  });

  it('edits name, color and birth date and refreshes updatedAt', async () => {
    const created = await store.addPerson({ name: 'Mia' });
    clock = new Date('2026-11-29T08:00:00');

    await store.updatePerson(created.id, {
      name: 'Mia Sophie',
      color: 'teal',
      birthDate: '2019-05-02',
    });

    expect(await store.listPersons()).toEqual([
      {
        id: created.id,
        name: 'Mia Sophie',
        color: 'teal',
        birthDate: '2019-05-02',
        createdAt: created.createdAt,
        updatedAt: clock.toISOString(),
      },
    ]);
  });

  it('removes the birth date when an edit leaves it out', async () => {
    const created = await store.addPerson({ name: 'Mia', birthDate: '2019-05-02' });

    await store.updatePerson(created.id, { name: 'Mia', color: created.color });

    const [person] = await store.listPersons();
    expect(person).not.toHaveProperty('birthDate');
  });

  it('lets a person keep their own name in a different case', async () => {
    const created = await store.addPerson({ name: 'mia' });

    await store.updatePerson(created.id, { name: 'Mia', color: created.color });

    expect((await store.listPersons())[0]?.name).toBe('Mia');
  });

  it('rejects renaming a person to the name of another person', async () => {
    await store.addPerson({ name: 'Mia' });
    const ben = await store.addPerson({ name: 'Ben' });

    await expect(store.updatePerson(ben.id, { name: 'MIA', color: ben.color })).rejects.toThrow(
      new ValidationError('Es gibt bereits eine Person mit dem Namen „Mia“.'),
    );
  });

  it('applies the same rules to an edit as to a new person', async () => {
    const created = await store.addPerson({ name: 'Mia' });

    await expect(
      store.updatePerson(created.id, {
        name: 'Mia',
        color: created.color,
        birthDate: '2027-01-01',
      }),
    ).rejects.toThrow(new ValidationError('Das Geburtsdatum darf nicht in der Zukunft liegen.'));
  });

  it('rejects editing a person that was deleted meanwhile', async () => {
    const created = await store.addPerson({ name: 'Mia' });
    await store.deletePerson(created.id);

    await expect(store.updatePerson(created.id, { name: 'Mia', color: 'red' })).rejects.toThrow(
      new ValidationError('Diese Person gibt es nicht mehr.'),
    );
    expect(await store.listPersons()).toEqual([]);
  });

  it('deletes a person together with all of their entries', async () => {
    const mia = await store.addPerson({ name: 'Mia' });
    const ben = await store.addPerson({ name: 'Ben' });
    await seedEntries(mia.id, 2);
    await seedEntries(ben.id, 1);
    expect(await store.countEntries(mia.id)).toBe(2);

    await store.deletePerson(mia.id);

    expect((await store.listPersons()).map((p) => p.name)).toEqual(['Ben']);
    expect(await store.countEntries(mia.id)).toBe(0);
    expect(await store.countEntries(ben.id)).toBe(1);
  });

  it('notifies watchers when persons change', async () => {
    const seen: string[][] = [];
    const subscription = store.watchPersons().subscribe((persons) => {
      seen.push(persons.map((person) => person.name));
    });

    await vi.waitFor(() => expect(seen).toEqual([[]]));
    await store.addPerson({ name: 'Mia' });
    await vi.waitFor(() => expect(seen).toEqual([[], ['Mia']]));

    subscription.unsubscribe();
  });
});
