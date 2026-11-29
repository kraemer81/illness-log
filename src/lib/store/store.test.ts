import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import {
  backupFileName,
  openIllnessLogStore,
  PERSON_COLORS,
  readBackup,
  ValidationError,
  type IllnessLogStore,
  type Medication,
  type MedicationFields,
  type MedicationRef,
  type NewEntry,
  type HistoryDay,
  type Person,
  type PersonColor,
  type Symptom,
  writeBackup,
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

  it('can be watched as medications and symptoms, each sorted by name', async () => {
    const seen: string[][][] = [];
    const subscription = store.watchCatalog().subscribe(({ medications, symptoms }) => {
      seen.push([medications.map((m) => m.name), symptoms.slice(0, 2).map((s) => s.name)]);
    });

    await vi.waitFor(() =>
      expect(seen).toEqual([
        [
          ['Ibuprofen', 'Paracetamol'],
          ['Ausschlag', 'Bauchweh'],
        ],
      ]),
    );

    subscription.unsubscribe();
  });

  it('is not added again when the app is reopened', async () => {
    store.close();

    store = await openIllnessLogStore(dbName);

    expect(await store.listMedications()).toHaveLength(2);
    expect(await store.listSymptoms()).toHaveLength(12);
  });
});

/**
 * Sets the minimum interval of a medication and keeps its other fields, like
 * the Medikamente card does; `undefined` clears it.
 */
async function setMinInterval(medicationId: string, hours: number | undefined) {
  const { name, unit } = (await store.listMedications()).find((m) => m.id === medicationId)!;
  await store.updateMedication(medicationId, {
    name,
    unit,
    ...(hours !== undefined && { minIntervalHours: hours }),
  });
}

describe('minimum interval', () => {
  let ibuprofen: Medication;

  beforeEach(async () => {
    ibuprofen = (await store.listMedications()).find((m) => m.name === 'Ibuprofen')!;
  });

  async function minIntervalOfIbuprofen(): Promise<number | undefined> {
    return (await store.listMedications()).find((m) => m.id === ibuprofen.id)!.minIntervalHours;
  }

  it('can be set in hours, decimals included, and refreshes updatedAt', async () => {
    const clock = new Date('2026-11-28T10:00:00');
    store.close();
    store = await openIllnessLogStore(dbName, { now: () => clock });

    await setMinInterval(ibuprofen.id, 6);
    expect(await minIntervalOfIbuprofen()).toBe(6);

    await setMinInterval(ibuprofen.id, 4.5);
    const changed = (await store.listMedications()).find((m) => m.id === ibuprofen.id);
    expect(changed).toMatchObject({ minIntervalHours: 4.5, updatedAt: clock.toISOString() });
    expect(changed?.createdAt).toBe(ibuprofen.createdAt);
  });

  it('accepts up to 72 hours', async () => {
    await setMinInterval(ibuprofen.id, 72);

    expect(await minIntervalOfIbuprofen()).toBe(72);
  });

  it.each([0, -1, 72.5, Number.NaN, Number.POSITIVE_INFINITY])('rejects %d hours', async (hours) => {
    await setMinInterval(ibuprofen.id, 6);

    await expect(setMinInterval(ibuprofen.id, hours)).rejects.toThrow(
      new ValidationError('Der Mindestabstand muss größer als 0 und höchstens 72 Stunden sein.'),
    );
    expect(await minIntervalOfIbuprofen()).toBe(6);
  });

  it('is removed when cleared', async () => {
    await setMinInterval(ibuprofen.id, 6);

    await setMinInterval(ibuprofen.id, undefined);

    const medication = (await store.listMedications()).find((m) => m.id === ibuprofen.id);
    expect(medication).not.toHaveProperty('minIntervalHours');
  });

  it('rejects a medication that was deleted meanwhile', async () => {
    await expect(
      store.updateMedication('gone', { name: 'Ibuprofen', unit: 'mg', minIntervalHours: 6 }),
    ).rejects.toThrow(
      new ValidationError('Dieses Medikament gibt es nicht mehr.'),
    );
  });

  it('notifies watchers of the catalog', async () => {
    const seen: (number | undefined)[] = [];
    const subscription = store
      .watchCatalog()
      .subscribe(({ medications }) =>
        seen.push(medications.find((m) => m.id === ibuprofen.id)?.minIntervalHours),
      );
    await vi.waitFor(() => expect(seen).toEqual([undefined]));

    await setMinInterval(ibuprofen.id, 8);

    await vi.waitFor(() => expect(seen.at(-1)).toBe(8));
    subscription.unsubscribe();
  });
});

/** Logs `count` cough entries for `personId` today. */
async function addCoughEntries(personId: string, count: number) {
  const cough = (await store.listSymptoms()).find((s) => s.name === 'Husten')!;
  for (let i = 0; i < count; i++) {
    await store.addEntry({ personId, date: '2026-11-28', time: null, symptoms: [{ id: cough.id }] });
  }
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
    await addCoughEntries(mia.id, 2);
    await addCoughEntries(ben.id, 1);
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

describe('entries', () => {
  /** The store's clock; tests move it forward explicitly. */
  let clock: Date;
  let mia: Person;
  let ibuprofen: Medication;
  let symptomIds: Record<string, string>;

  beforeEach(async () => {
    clock = new Date('2026-11-28T10:00:00');
    store.close();
    store = await openIllnessLogStore(dbName, { now: () => clock });
    mia = await store.addPerson({ name: 'Mia' });
    ibuprofen = (await store.listMedications()).find((m) => m.name === 'Ibuprofen')!;
    symptomIds = Object.fromEntries((await store.listSymptoms()).map((s) => [s.name, s.id]));
  });

  /** A reference to the seeded symptom `name`. */
  function symptom(name: string): { id: string } {
    return { id: symptomIds[name]! };
  }

  /** A valid entry for Mia, today at 09:30, with `fields` on top. */
  function entry(fields: Partial<NewEntry> = {}): NewEntry {
    return { personId: mia.id, date: '2026-11-28', time: '09:30', symptoms: [], ...fields };
  }

  it('stores a dose, symptoms, a temperature and a note, with a UUID and timestamps', async () => {
    const saved = await store.addEntry(
      entry({
        dose: { medication: { id: ibuprofen.id }, amount: 150 },
        symptoms: [symptom('Fieber'), symptom('Bauchweh')],
        temperatureC: 39.7,
        note: 'trinkt wenig',
      }),
    );

    expect(saved.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(saved.createdAt).toBe(clock.toISOString());
    expect(saved.updatedAt).toBe(clock.toISOString());
    const [day] = await store.listHistory();
    expect(day?.entries[0]).toMatchObject({
      id: saved.id,
      personId: mia.id,
      date: '2026-11-28',
      time: '09:30',
      dose: { medicationId: ibuprofen.id, amount: 150 },
      symptomIds: [symptomIds.Fieber, symptomIds.Bauchweh],
      temperatureC: 39.7,
      note: 'trinkt wenig',
    });
  });

  it('lists days newest first, untimed entries first, then by time descending', async () => {
    /** Adds an entry with `note` as its label, one minute after the previous one. */
    async function add(date: string, time: string | null, note: string) {
      clock = new Date(clock.getTime() + 60_000);
      await store.addEntry(entry({ date, time, symptoms: [symptom('Husten')], note }));
    }
    await add('2026-11-27', '08:00', 'Fr 08:00');
    await add('2026-11-28', '07:15', 'Sa 07:15');
    await add('2026-11-28', null, 'Sa ganztags, älter');
    await add('2026-11-26', null, 'Do ganztags');
    await add('2026-11-28', '09:30', 'Sa 09:30, älter');
    await add('2026-11-28', '09:30', 'Sa 09:30, neuer');
    await add('2026-11-28', null, 'Sa ganztags, neuer');
    await add('2026-11-27', '21:45', 'Fr 21:45');

    const history = await store.listHistory();

    expect(history.map((day) => [day.date, day.entries.map((e) => e.note)])).toEqual([
      [
        '2026-11-28',
        ['Sa ganztags, neuer', 'Sa ganztags, älter', 'Sa 09:30, neuer', 'Sa 09:30, älter', 'Sa 07:15'],
      ],
      ['2026-11-27', ['Fr 21:45', 'Fr 08:00']],
      ['2026-11-26', ['Do ganztags']],
    ]);
  });

  it('rejects an entry without a dose, a symptom and a temperature, even with a note', async () => {
    await expect(store.addEntry(entry({ note: 'schläft viel' }))).rejects.toThrow(
      new ValidationError('Bitte erfasse eine Gabe, ein Symptom oder eine Temperatur.'),
    );
    expect(await store.listHistory()).toEqual([]);
  });

  /** A symptom-only entry with `fields` on top, so only those fields decide. */
  function cough(fields: Partial<NewEntry> = {}): NewEntry {
    return entry({ symptoms: [symptom('Husten')], ...fields });
  }

  it('accepts a date up to today but rejects a date after today', async () => {
    await store.addEntry(cough({ date: '2026-11-28', time: null }));

    await expect(store.addEntry(cough({ date: '2026-11-29', time: null }))).rejects.toThrow(
      new ValidationError('Das Datum darf nicht in der Zukunft liegen.'),
    );
    expect((await store.listHistory()).map((day) => day.date)).toEqual(['2026-11-28']);
  });

  it('accepts a time up to now but rejects a time later than now', async () => {
    clock = new Date('2026-11-28T10:00:59');
    await store.addEntry(cough({ time: '10:00' }));

    await expect(store.addEntry(cough({ time: '10:01' }))).rejects.toThrow(
      new ValidationError('Der Zeitpunkt darf nicht in der Zukunft liegen.'),
    );
    expect((await store.listHistory()).flatMap((day) => day.entries.map((e) => e.time))).toEqual([
      '10:00',
    ]);
  });

  it.each(['', '28.11.2026', '2026-02-30', '2026-11-28T09:30'])(
    'rejects the date %j',
    async (date) => {
      await expect(store.addEntry(cough({ date }))).rejects.toThrow(
        new ValidationError('Bitte gib ein gültiges Datum ein.'),
      );
    },
  );

  it('stores an untimed entry with the time null', async () => {
    await store.addEntry(cough({ time: null }));

    const [day] = await store.listHistory();
    expect(day?.entries[0]?.time).toBeNull();
  });

  it.each(['', '9:30', '24:00', '12:60', '09:30:00'])('rejects the time %j', async (time) => {
    await expect(store.addEntry(cough({ time }))).rejects.toThrow(
      new ValidationError('Bitte gib eine gültige Uhrzeit ein.'),
    );
  });

  it('stores a temperature alone, rounded to one decimal, without adding the symptom Fieber', async () => {
    await store.addEntry(entry({ temperatureC: 38.66 }));

    const [day] = await store.listHistory();
    expect(day?.entries[0]).toMatchObject({ temperatureC: 38.7, symptomIds: [] });
  });

  it.each([34, 43])('accepts the temperature %d °C', async (temperatureC) => {
    await store.addEntry(entry({ temperatureC }));

    const [day] = await store.listHistory();
    expect(day?.entries[0]?.temperatureC).toBe(temperatureC);
  });

  it.each([33.9, 43.1, 397, Number.NaN])('rejects the temperature %d °C', async (temperatureC) => {
    await expect(store.addEntry(entry({ temperatureC }))).rejects.toThrow(
      new ValidationError('Die Temperatur muss zwischen 34,0 und 43,0 °C liegen.'),
    );
  });

  it('stores a dose without an amount', async () => {
    await store.addEntry(entry({ dose: { medication: { id: ibuprofen.id } } }));

    const [day] = await store.listHistory();
    expect(day?.entries[0]?.dose).toEqual({ medicationId: ibuprofen.id });
  });

  it.each([0, -5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects the amount %d',
    async (amount) => {
      await expect(
        store.addEntry(entry({ dose: { medication: { id: ibuprofen.id }, amount } })),
      ).rejects.toThrow(new ValidationError('Die Menge muss größer als 0 sein.'));
    },
  );

  it('stores each symptom only once', async () => {
    const { Husten, Fieber } = symptomIds;
    await store.addEntry(
      entry({ symptoms: [symptom('Husten'), symptom('Fieber'), symptom('Husten')] }),
    );

    const [day] = await store.listHistory();
    expect(day?.entries[0]?.symptomIds).toEqual([Husten, Fieber]);
  });

  it('trims the note and leaves out a blank one', async () => {
    await store.addEntry(cough({ time: '08:00', note: '  wird stärker ' }));
    await store.addEntry(cough({ time: '09:00', note: '   ' }));

    const [day] = await store.listHistory();
    expect(day?.entries.map((e) => e.note)).toEqual([undefined, 'wird stärker']);
    expect(day?.entries[0]).not.toHaveProperty('note');
  });

  it('rejects an entry for a person that was deleted meanwhile', async () => {
    await store.deletePerson(mia.id);

    await expect(store.addEntry(cough())).rejects.toThrow(
      new ValidationError('Diese Person gibt es nicht mehr.'),
    );
    expect(await store.listHistory()).toEqual([]);
  });

  it('rejects a medication or symptom that is not in the catalog', async () => {
    const unknownId = crypto.randomUUID();

    await expect(store.addEntry(entry({ dose: { medication: { id: unknownId } } }))).rejects.toThrow(
      new ValidationError('Dieses Medikament gibt es nicht mehr.'),
    );
    await expect(
      store.addEntry(entry({ symptoms: [symptom('Husten'), { id: unknownId }] })),
    ).rejects.toThrow(new ValidationError('Ein gewähltes Symptom gibt es nicht mehr.'));
    expect(await store.listHistory()).toEqual([]);
  });

  it('adds a new medication typed by name to the catalog together with the entry', async () => {
    const saved = await store.addEntry(
      entry({ dose: { medication: { name: ' Fenistil ', unit: 'drop' }, amount: 10 } }),
    );

    const fenistil = (await store.listMedications()).find((m) => m.name === 'Fenistil');
    expect(fenistil).toMatchObject({
      unit: 'drop',
      archived: false,
      createdAt: clock.toISOString(),
      updatedAt: clock.toISOString(),
    });
    expect(fenistil?.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(fenistil).not.toHaveProperty('minIntervalHours');
    expect(saved.dose).toEqual({ medicationId: fenistil?.id, amount: 10 });
  });

  it('adds new symptoms typed by name to the catalog together with the entry', async () => {
    const saved = await store.addEntry(
      entry({ symptoms: [symptom('Husten'), { name: 'Juckreiz ' }, { name: 'Heiserkeit' }] }),
    );

    const added = (await store.listSymptoms()).filter((s) => !(s.name in symptomIds));
    expect(added.map((s) => [s.name, s.archived, s.createdAt])).toEqual([
      ['Heiserkeit', false, clock.toISOString()],
      ['Juckreiz', false, clock.toISOString()],
    ]);
    const idOf = (name: string) => added.find((s) => s.name === name)?.id;
    expect(saved.symptomIds).toEqual([symptomIds.Husten, idOf('Juckreiz'), idOf('Heiserkeit')]);
  });

  it('reuses a medication whose name matches a typed name regardless of case', async () => {
    const saved = await store.addEntry(
      entry({ dose: { medication: { name: 'IBUPROFEN', unit: 'mg' }, amount: 150 } }),
    );

    expect(saved.dose).toEqual({ medicationId: ibuprofen.id, amount: 150 });
    expect(await store.listMedications()).toEqual([
      ibuprofen,
      expect.objectContaining({ name: 'Paracetamol' }),
    ]);
  });

  it('rejects a typed medication name that exists with another unit', async () => {
    await expect(
      store.addEntry(entry({ dose: { medication: { name: 'ibuprofen', unit: 'ml' }, amount: 5 } })),
    ).rejects.toThrow(new ValidationError('„Ibuprofen“ gibt es schon mit der Einheit mg.'));
    expect(await store.listHistory()).toEqual([]);
  });

  it('reuses a symptom whose name matches a typed name regardless of case, and stores it once', async () => {
    const saved = await store.addEntry(
      entry({
        symptoms: [{ name: 'fieber' }, symptom('Fieber'), { name: 'Juckreiz' }, { name: 'JUCKREIZ' }],
      }),
    );

    const symptoms = await store.listSymptoms();
    expect(symptoms).toHaveLength(Object.keys(symptomIds).length + 1);
    const juckreiz = symptoms.find((s) => s.name === 'Juckreiz');
    expect(saved.symptomIds).toEqual([symptomIds.Fieber, juckreiz?.id]);
  });

  it.each([
    ['   ', 'Bitte gib einen Namen ein.'],
    ['x'.repeat(61), 'Der Name darf höchstens 60 Zeichen lang sein.'],
  ])('rejects the new medication or symptom name %j', async (name, message) => {
    await expect(
      store.addEntry(entry({ dose: { medication: { name, unit: 'mg' } } })),
    ).rejects.toThrow(new ValidationError(message));
    await expect(store.addEntry(entry({ symptoms: [{ name }] }))).rejects.toThrow(
      new ValidationError(message),
    );
  });

  it('rejects a new medication without a valid unit', async () => {
    const medication = { name: 'Fenistil', unit: 'Löffel' } as unknown as MedicationRef;

    await expect(store.addEntry(entry({ dose: { medication } }))).rejects.toThrow(
      new ValidationError('Bitte wähle eine Einheit für das neue Medikament.'),
    );
  });

  describe('adds no catalog item when the entry is rejected', () => {
    /** New names in every catalog slot of an entry, with `fields` on top. */
    function withNewNames(fields: Partial<NewEntry>): NewEntry {
      return entry({
        dose: { medication: { name: 'Fenistil', unit: 'drop' } },
        symptoms: [{ name: 'Juckreiz' }],
        ...fields,
      });
    }

    it.each<[string, () => Partial<NewEntry>]>([
      ['an invalid temperature', () => ({ temperatureC: 50 })],
      ['a deleted person', () => ({ personId: crypto.randomUUID() })],
      [
        'an unknown medication',
        () => ({ dose: { medication: { id: crypto.randomUUID() } } }),
      ],
      [
        'an unknown symptom',
        () => ({ symptoms: [{ name: 'Juckreiz' }, { id: crypto.randomUUID() }] }),
      ],
    ])('for %s', async (_, fields) => {
      const catalog = [await store.listMedications(), await store.listSymptoms()];

      await expect(store.addEntry(withNewNames(fields()))).rejects.toThrow(ValidationError);

      expect([await store.listMedications(), await store.listSymptoms()]).toEqual(catalog);
      expect(await store.listHistory()).toEqual([]);
    });
  });

  describe('suggestions', () => {
    let ben: Person;

    beforeEach(async () => {
      ben = await store.addPerson({ name: 'Ben' });
    });

    /** Adds `count` entries with a dose of `medication` for `person`. */
    async function give(person: Person, medication: MedicationRef, count: number) {
      for (let i = 0; i < count; i++) {
        await store.addEntry(entry({ personId: person.id, dose: { medication } }));
      }
    }

    /** Adds `count` entries with the seeded symptoms `names` for `person`. */
    async function report(person: Person, names: string[], count: number) {
      for (let i = 0; i < count; i++) {
        await store.addEntry(entry({ personId: person.id, symptoms: names.map(symptom) }));
      }
    }

    it('order medications by the number of doses this person got, then by name', async () => {
      await give(mia, { name: 'Paracetamol', unit: 'mg' }, 2);
      await give(mia, { id: ibuprofen.id }, 1);
      await give(ben, { id: ibuprofen.id }, 3);
      await give(ben, { name: 'Amoxicillin', unit: 'ml' }, 1);

      const forMia = await store.listSuggestions(mia.id);
      const forBen = await store.listSuggestions(ben.id);

      expect(forMia.medications.map((m) => m.name)).toEqual([
        'Paracetamol',
        'Ibuprofen',
        'Amoxicillin',
      ]);
      expect(forBen.medications.map((m) => m.name)).toEqual([
        'Ibuprofen',
        'Amoxicillin',
        'Paracetamol',
      ]);
    });

    it('order symptoms by the number of entries this person had them in, then by name', async () => {
      await report(mia, ['Husten', 'Fieber'], 1);
      await report(mia, ['Husten'], 1);
      await report(ben, ['Schnupfen'], 3);

      const { symptoms } = await store.listSuggestions(mia.id);

      expect(symptoms.map((s) => s.name)).toEqual([
        'Husten',
        'Fieber',
        'Ausschlag',
        'Bauchweh',
        'Durchfall',
        'Erbrechen',
        'Halsschmerzen',
        'Kopfschmerzen',
        'Ohrenschmerzen',
        'Schnupfen',
        'Schwindel',
        'Übelkeit',
      ]);
    });

    it('notify watchers when an entry is added', async () => {
      const seen: string[] = [];
      const subscription = store.watchSuggestions(mia.id).subscribe((suggestions) => {
        seen.push(suggestions.symptoms[0]!.name);
      });

      await vi.waitFor(() => expect(seen).toEqual(['Ausschlag']));
      await report(mia, ['Husten'], 1);
      await vi.waitFor(() => expect(seen).toEqual(['Ausschlag', 'Husten']));

      subscription.unsubscribe();
    });
  });

  describe('last amount', () => {
    /** Adds a dose of Ibuprofen for Mia, one minute after the previous entry, with `fields` on top. */
    async function give(amount: number | undefined, fields: Partial<NewEntry> = {}) {
      clock = new Date(clock.getTime() + 60_000);
      await store.addEntry(
        entry({
          dose: { medication: { id: ibuprofen.id }, ...(amount !== undefined && { amount }) },
          ...fields,
        }),
      );
    }

    it('is the amount of the latest dose by date, then time', async () => {
      await give(150, { date: '2026-11-27', time: '20:00' });
      await give(100, { date: '2026-11-26', time: '22:00' });
      await give(200, { date: '2026-11-27', time: '08:00' });

      expect(await store.lastAmount(mia.id, ibuprofen.id)).toBe(150);
    });

    it('takes an untimed dose as given at the start of its day', async () => {
      await give(150, { date: '2026-11-27', time: '00:01' });
      await give(100, { date: '2026-11-27', time: null });

      expect(await store.lastAmount(mia.id, ibuprofen.id)).toBe(150);
    });

    it('takes the most recently logged dose when date and time are equal', async () => {
      await give(150, { time: '00:00' });
      await give(100, { time: null });
      expect(await store.lastAmount(mia.id, ibuprofen.id)).toBe(100);

      await give(250, { time: '09:30' });
      await give(200, { time: '09:30' });
      expect(await store.lastAmount(mia.id, ibuprofen.id)).toBe(200);
    });

    it('is nothing if the latest dose had no amount', async () => {
      await give(150, { time: '08:00' });
      await give(undefined, { time: '09:00' });

      expect(await store.lastAmount(mia.id, ibuprofen.id)).toBeUndefined();
    });

    it('only looks at doses of that medication for that person', async () => {
      const ben = await store.addPerson({ name: 'Ben' });
      await give(150, { personId: ben.id });
      await give(500, { dose: { medication: { name: 'Paracetamol', unit: 'mg' }, amount: 500 } });

      expect(await store.lastAmount(mia.id, ibuprofen.id)).toBeUndefined();
      expect(await store.lastAmount(ben.id, ibuprofen.id)).toBe(150);
    });
  });

  describe('dose status', () => {
    /** Adds a dose of Ibuprofen for Mia, with `fields` on top. */
    async function give(fields: Partial<NewEntry> = {}) {
      return store.addEntry(entry({ dose: { medication: { id: ibuprofen.id } }, ...fields }));
    }

    it('shows a timed dose with its amount, symptoms and the minutes since', async () => {
      const given = await give({
        dose: { medication: { id: ibuprofen.id }, amount: 150 },
        symptoms: [symptom('Fieber'), symptom('Kopfschmerzen')],
        time: '06:40',
      });

      const [line, ...rest] = await store.listDoseStatus(mia.id);

      expect(rest).toEqual([]);
      expect(line).toMatchObject({
        entryId: given.id,
        medication: { id: ibuprofen.id, name: 'Ibuprofen', unit: 'mg' },
        amount: 150,
        date: '2026-11-28',
        time: '06:40',
        symptomIds: [symptomIds['Fieber'], symptomIds['Kopfschmerzen']],
        elapsedMinutes: 200,
      });
    });

    it('shows a timed dose for 24 hours', async () => {
      await give({ date: '2026-11-27', time: '09:59' });
      expect(await store.listDoseStatus(mia.id)).toEqual([]);

      await give({ date: '2026-11-27', time: '10:00' });
      expect((await store.listDoseStatus(mia.id)).map((l) => l.elapsedMinutes)).toEqual([1440]);

      clock = new Date('2026-11-28T10:01:00');
      expect(await store.listDoseStatus(mia.id)).toEqual([]);
    });

    it('shows an untimed dose dated today or yesterday, without minutes since', async () => {
      await give({ date: '2026-11-27', time: null });

      clock = new Date('2026-11-28T23:59:00');
      const [line] = await store.listDoseStatus(mia.id);
      expect(line?.date).toBe('2026-11-27');
      expect(line).not.toHaveProperty('elapsedMinutes');

      clock = new Date('2026-11-29T00:00:00');
      expect(await store.listDoseStatus(mia.id)).toEqual([]);
    });

    it('does not show an untimed dose dated two days ago', async () => {
      await give({ date: '2026-11-26', time: null });

      expect(await store.listDoseStatus(mia.id)).toEqual([]);
    });

    it("shows only each medication's latest dose of this person, newest first", async () => {
      const paracetamol: MedicationRef = { name: 'Paracetamol', unit: 'mg' };
      const fenistil: MedicationRef = { name: 'Fenistil', unit: 'drop' };
      const ben = await store.addPerson({ name: 'Ben' });
      await give({ dose: { medication: { id: ibuprofen.id }, amount: 100 }, time: '06:00' });
      await give({ dose: { medication: { id: ibuprofen.id }, amount: 150 }, time: '08:00' });
      await give({ dose: { medication: paracetamol }, date: '2026-11-27', time: '23:00' });
      await give({ dose: { medication: fenistil }, time: null });
      await give({ personId: ben.id, time: '09:00' });

      const lines = await store.listDoseStatus(mia.id);

      expect(lines.map((l) => [l.medication.name, l.date, l.time, l.amount])).toEqual([
        ['Ibuprofen', '2026-11-28', '08:00', 150],
        ['Fenistil', '2026-11-28', null, undefined],
        ['Paracetamol', '2026-11-27', '23:00', undefined],
      ]);
    });

    it('does not show a dose timed later than now, e.g. after the clock was set back', async () => {
      await give({ time: '10:00' });

      clock = new Date('2026-11-28T09:59:00');

      expect(await store.listDoseStatus(mia.id)).toEqual([]);
    });

    describe('earliest next dose', () => {
      it('is the dose time plus the minimum interval, as local date and time', async () => {
        await setMinInterval(ibuprofen.id, 6);
        await give({ time: '08:15' });

        const [line] = await store.listDoseStatus(mia.id);

        expect(line?.earliestNext).toEqual({ date: '2026-11-28', time: '14:15' });
      });

      it('can fall on a later day and takes decimal hours', async () => {
        await setMinInterval(ibuprofen.id, 30.5);
        await give({ date: '2026-11-27', time: '22:00' });

        const [line] = await store.listDoseStatus(mia.id);

        expect(line?.earliestNext).toEqual({ date: '2026-11-29', time: '04:30' });
      });

      it('rounds up to the next full minute', async () => {
        await setMinInterval(ibuprofen.id, 0.17);
        await give({ time: '09:50' });

        const [line] = await store.listDoseStatus(mia.id);

        expect(line?.earliestNext).toEqual({ date: '2026-11-28', time: '10:01' });
      });

      it('is only shown while it lies in the future', async () => {
        await setMinInterval(ibuprofen.id, 4);
        await give({ time: '06:30' });

        clock = new Date('2026-11-28T10:29:00');
        expect((await store.listDoseStatus(mia.id))[0]?.earliestNext).toEqual({
          date: '2026-11-28',
          time: '10:30',
        });

        clock = new Date('2026-11-28T10:30:00');
        const [line] = await store.listDoseStatus(mia.id);
        expect(line?.time).toBe('06:30');
        expect(line).not.toHaveProperty('earliestNext');
      });

      it('is not shown without a minimum interval', async () => {
        await give({ time: '09:00' });

        const [line] = await store.listDoseStatus(mia.id);

        expect(line).not.toHaveProperty('earliestNext');
      });

      it('is never shown for an untimed dose', async () => {
        await setMinInterval(ibuprofen.id, 6);
        await give({ time: null });

        const [line] = await store.listDoseStatus(mia.id);

        expect(line?.time).toBeNull();
        expect(line).not.toHaveProperty('earliestNext');
      });

      it('follows a changed or cleared minimum interval', async () => {
        await setMinInterval(ibuprofen.id, 6);
        await give({ time: '08:00' });

        await setMinInterval(ibuprofen.id, 8);
        expect((await store.listDoseStatus(mia.id))[0]?.earliestNext?.time).toBe('16:00');

        await setMinInterval(ibuprofen.id, undefined);
        expect((await store.listDoseStatus(mia.id))[0]).not.toHaveProperty('earliestNext');
      });

      it('does not stop a dose from being saved before it', async () => {
        await setMinInterval(ibuprofen.id, 6);
        await give({ time: '08:00' });

        await give({ time: '09:00' });

        const [line] = await store.listDoseStatus(mia.id);
        expect(line).toMatchObject({ time: '09:00', earliestNext: { time: '15:00' } });
      });
    });

    describe('when watched', () => {
      beforeEach(async () => {
        store.close();
        store = await openIllnessLogStore(dbName, { now: () => clock, statusRefreshMs: 10 });
      });

      it('notifies watchers when a dose is added', async () => {
        const seen: string[][] = [];
        const subscription = store
          .watchDoseStatus(mia.id)
          .subscribe(({ lines }) => seen.push(lines.map((l) => l.medication.name)));
        await vi.waitFor(() => expect(seen.at(-1)).toEqual([]));

        await give();
        await vi.waitFor(() => expect(seen.at(-1)).toEqual(['Ibuprofen']));

        subscription.unsubscribe();
      });

      it('updates the minutes since, the 24-hour window and the day as time passes', async () => {
        await give({ time: '09:30' });
        const seen: { today: string; elapsed: (number | undefined)[] }[] = [];
        const subscription = store
          .watchDoseStatus(mia.id)
          .subscribe(({ lines, today }) =>
            seen.push({ today, elapsed: lines.map((l) => l.elapsedMinutes) }),
          );
        await vi.waitFor(() => expect(seen.at(-1)).toEqual({ today: '2026-11-28', elapsed: [30] }));

        clock = new Date('2026-11-28T11:15:00');
        await vi.waitFor(() => expect(seen.at(-1)).toEqual({ today: '2026-11-28', elapsed: [105] }));

        clock = new Date('2026-11-29T09:00:00');
        await vi.waitFor(() =>
          expect(seen.at(-1)).toEqual({ today: '2026-11-29', elapsed: [1410] }),
        );

        clock = new Date('2026-11-29T09:31:00');
        await vi.waitFor(() => expect(seen.at(-1)).toEqual({ today: '2026-11-29', elapsed: [] }));

        subscription.unsubscribe();
      });
    });
  });

  it('shows each entry with its person, medication and symptoms', async () => {
    await store.addEntry(
      entry({
        dose: { medication: { id: ibuprofen.id }, amount: 150 },
        symptoms: [symptom('Fieber'), symptom('Bauchweh')],
      }),
    );

    const [day] = await store.listHistory();
    const [shown] = day!.entries;
    expect([shown?.person.name, shown?.person.color]).toEqual(['Mia', mia.color]);
    expect([shown?.medication?.name, shown?.medication?.unit]).toEqual(['Ibuprofen', 'mg']);
    expect(shown?.symptoms.map((s) => s.name)).toEqual(['Fieber', 'Bauchweh']);
  });

  it('notifies watchers of the history when an entry is added', async () => {
    const seen: number[] = [];
    const subscription = store.watchHistory().subscribe((days) => {
      seen.push(days.flatMap((day) => day.entries).length);
    });

    await vi.waitFor(() => expect(seen).toEqual([0]));
    await store.addEntry(cough());
    await vi.waitFor(() => expect(seen).toEqual([0, 1]));

    subscription.unsubscribe();
  });

  /** The notes of the entries of `days`, newest first. */
  const notes = (days: HistoryDay[]) => days.flatMap((day) => day.entries.map((e) => e.note));

  /** The entries of the whole history, newest first. */
  async function historyEntries() {
    return (await store.listHistory()).flatMap((day) => day.entries);
  }

  describe('history filtered by person', () => {
    it("lists only that person's entries, and all entries without a filter", async () => {
      const leo = await store.addPerson({ name: 'Leo' });
      await store.addEntry(cough({ note: 'Mia' }));
      await store.addEntry(cough({ personId: leo.id, date: '2026-11-27', note: 'Leo' }));

      expect(notes(await store.listHistory(leo.id))).toEqual(['Leo']);
      expect(notes(await store.listHistory(mia.id))).toEqual(['Mia']);
      expect(notes(await store.listHistory())).toEqual(['Mia', 'Leo']);
    });

    it("notifies watchers only of that person's entries", async () => {
      const leo = await store.addPerson({ name: 'Leo' });
      const seen: (string | undefined)[][] = [];
      const subscription = store.watchHistory(leo.id).subscribe((days) => seen.push(notes(days)));

      await vi.waitFor(() => expect(seen).toEqual([[]]));
      await store.addEntry(cough({ note: 'Mia' }));
      await store.addEntry(cough({ personId: leo.id, note: 'Leo' }));
      await vi.waitFor(() => expect(seen.at(-1)).toEqual(['Leo']));

      expect(seen.flat()).not.toContain('Mia');
      subscription.unsubscribe();
    });
  });

  describe('recent entries', () => {
    /** Adds a cough entry with `note` as its label, one minute after the previous one. */
    async function add(fields: Partial<NewEntry> & { note: string }) {
      clock = new Date(clock.getTime() + 60_000);
      return store.addEntry(cough(fields));
    }

    it('are the newest entries of all persons in history order, at most the limit', async () => {
      const leo = await store.addPerson({ name: 'Leo' });
      await add({ date: '2026-11-26', time: null, note: 'Mia Do ganztags' });
      await add({ personId: leo.id, date: '2026-11-28', time: '07:15', note: 'Leo Sa 07:15' });
      await add({ date: '2026-11-27', time: '21:45', note: 'Mia Fr 21:45' });
      await add({ personId: leo.id, date: '2026-11-28', time: null, note: 'Leo Sa ganztags' });
      await add({ date: '2026-11-28', time: '09:30', note: 'Mia Sa 09:30, älter' });
      await add({ personId: leo.id, date: '2026-11-28', time: '09:30', note: 'Leo Sa 09:30, neuer' });
      await add({ personId: leo.id, date: '2026-11-27', time: '08:00', note: 'Leo Fr 08:00' });

      const recent = await store.listRecentEntries(5);

      expect(recent.map((e) => e.note)).toEqual([
        'Leo Sa ganztags',
        'Leo Sa 09:30, neuer',
        'Mia Sa 09:30, älter',
        'Leo Sa 07:15',
        'Mia Fr 21:45',
      ]);
    });

    it('are all entries when there are fewer than the limit, and none without entries', async () => {
      expect(await store.listRecentEntries(5)).toEqual([]);

      await add({ date: '2026-11-27', note: 'Fr' });
      await add({ date: '2026-11-28', note: 'Sa' });

      expect((await store.listRecentEntries(5)).map((e) => e.note)).toEqual(['Sa', 'Fr']);
    });

    it('show each entry with its person, medication and symptoms', async () => {
      await store.addEntry(
        entry({
          dose: { medication: { id: ibuprofen.id }, amount: 150 },
          symptoms: [symptom('Fieber'), symptom('Bauchweh')],
        }),
      );

      const [shown] = await store.listRecentEntries(5);
      expect([shown?.person.name, shown?.person.color]).toEqual(['Mia', mia.color]);
      expect([shown?.medication?.name, shown?.medication?.unit]).toEqual(['Ibuprofen', 'mg']);
      expect(shown?.symptoms.map((s) => s.name)).toEqual(['Fieber', 'Bauchweh']);
    });

    it('notify watchers when an entry is added, edited or deleted', async () => {
      await add({ date: '2026-11-27', note: 'Fr' });
      const seen: (string | undefined)[][] = [];
      const subscription = store
        .watchRecentEntries(1)
        .subscribe(({ entries }) => seen.push(entries.map((e) => e.note)));
      await vi.waitFor(() => expect(seen.at(-1)).toEqual(['Fr']));

      const newer = await add({ date: '2026-11-28', note: 'Sa' });
      await vi.waitFor(() => expect(seen.at(-1)).toEqual(['Sa']));

      await store.updateEntry(newer.id, cough({ date: '2026-11-28', note: 'Sa, korrigiert' }));
      await vi.waitFor(() => expect(seen.at(-1)).toEqual(['Sa, korrigiert']));

      await store.deleteEntry(newer.id);
      await vi.waitFor(() => expect(seen.at(-1)).toEqual(['Fr']));

      subscription.unsubscribe();
    });

    it('are emitted again with the new day after midnight, so "heute" and "gestern" keep up', async () => {
      store.close();
      store = await openIllnessLogStore(dbName, { now: () => clock, statusRefreshMs: 10 });
      await add({ date: '2026-11-28', note: 'Sa' });
      const seen: string[] = [];
      const subscription = store.watchRecentEntries(1).subscribe(({ today }) => seen.push(today));
      await vi.waitFor(() => expect(seen.at(-1)).toBe('2026-11-28'));

      clock = new Date('2026-11-29T00:00:30');

      await vi.waitFor(() => expect(seen.at(-1)).toBe('2026-11-29'));
      subscription.unsubscribe();
    });

    it('report a failing read under "Letzte Einträge"', async () => {
      const problems: string[] = [];
      onTestFinished(store.onReadProblem((p) => problems.push(`${p.data}: ${p.kind}`)));
      store.close();

      const subscription = store.watchRecentEntries(5).subscribe({ error: () => {} });
      await vi.waitFor(() => expect(problems).toEqual(['Letzte Einträge: failed']));

      subscription.unsubscribe();
    });
  });

  describe('editing', () => {
    /** The only entry of the history. */
    async function onlyEntry() {
      const entries = await historyEntries();
      expect(entries).toHaveLength(1);
      return entries[0]!;
    }

    it('replaces all fields, the person included, removes left-out ones and refreshes updatedAt', async () => {
      const leo = await store.addPerson({ name: 'Leo' });
      const saved = await store.addEntry(
        entry({
          dose: { medication: { id: ibuprofen.id }, amount: 150 },
          symptoms: [symptom('Fieber')],
          temperatureC: 39.2,
          note: 'trinkt wenig',
        }),
      );
      clock = new Date('2026-11-28T11:00:00');

      await store.updateEntry(saved.id, {
        personId: leo.id,
        date: '2026-11-27',
        time: null,
        symptoms: [symptom('Husten'), symptom('Schnupfen')],
      });

      const edited = await onlyEntry();
      expect(edited).toEqual({
        id: saved.id,
        createdAt: saved.createdAt,
        updatedAt: clock.toISOString(),
        personId: leo.id,
        date: '2026-11-27',
        time: null,
        symptomIds: [symptomIds.Husten, symptomIds.Schnupfen],
        person: leo,
        symptoms: [
          expect.objectContaining({ name: 'Husten' }),
          expect.objectContaining({ name: 'Schnupfen' }),
        ],
      });
    });

    it('rejects what logging rejects and leaves the entry unchanged', async () => {
      const saved = await store.addEntry(cough());
      const before = await onlyEntry();

      await expect(store.updateEntry(saved.id, entry({ note: 'nur Notiz' }))).rejects.toThrow(
        new ValidationError('Bitte erfasse eine Gabe, ein Symptom oder eine Temperatur.'),
      );
      await expect(store.updateEntry(saved.id, cough({ time: '10:01' }))).rejects.toThrow(
        new ValidationError('Der Zeitpunkt darf nicht in der Zukunft liegen.'),
      );
      await expect(
        store.updateEntry(saved.id, cough({ personId: crypto.randomUUID() })),
      ).rejects.toThrow(new ValidationError('Diese Person gibt es nicht mehr.'));

      expect(await onlyEntry()).toEqual(before);
    });

    it('adds a medication typed by name to the catalog, like logging', async () => {
      const saved = await store.addEntry(cough());

      await store.updateEntry(
        saved.id,
        cough({ dose: { medication: { name: 'Nurofen Saft', unit: 'ml' }, amount: 5 } }),
      );

      const edited = await onlyEntry();
      expect([edited.medication?.name, edited.medication?.unit, edited.dose?.amount]).toEqual([
        'Nurofen Saft',
        'ml',
        5,
      ]);
    });

    it('rejects an entry that was deleted meanwhile', async () => {
      const saved = await store.addEntry(cough());
      await store.deleteEntry(saved.id);

      await expect(store.updateEntry(saved.id, cough())).rejects.toThrow(
        new ValidationError('Diesen Eintrag gibt es nicht mehr.'),
      );
      expect(await store.listHistory()).toEqual([]);
    });
  });

  describe('deleting', () => {
    it('removes the entry and leaves the others', async () => {
      const kept = await store.addEntry(cough({ note: 'bleibt' }));
      const removed = await store.addEntry(cough({ note: 'weg' }));

      await store.deleteEntry(removed.id);

      expect((await historyEntries()).map((e) => e.id)).toEqual([kept.id]);
    });
  });

  describe('overview', () => {
    /** Logs a dose of `medicationId` for Mia on `date`. */
    function give(medicationId: string, date = '2026-11-28') {
      return store.addEntry(entry({ date, time: null, dose: { medication: { id: medicationId } } }));
    }

    it('counts doses per medication, most first, then by name, archived ones included', async () => {
      const paracetamol = (await store.listMedications()).find((m) => m.name === 'Paracetamol')!;
      await give(paracetamol.id, '2026-11-26');
      await give(ibuprofen.id, '2026-11-26');
      await give(paracetamol.id, '2026-11-27');
      await give(ibuprofen.id, '2026-11-27');
      await give(ibuprofen.id, '2026-11-27');
      const nasal = await store.addEntry(
        entry({ dose: { medication: { name: 'Nasenspray', unit: 'spray' } } }),
      );
      await store.addEntry(
        entry({ dose: { medication: { name: 'Augentropfen', unit: 'drop' } } }),
      );
      await store.deleteMedication(nasal.dose!.medicationId);

      const { medications } = await store.getOverview(mia.id);

      expect(medications.map((line) => [line.medication.name, line.doses])).toEqual([
        ['Ibuprofen', 3],
        ['Paracetamol', 2],
        ['Augentropfen', 1],
        ['Nasenspray', 1],
      ]);
    });

    it('counts symptoms by distinct days, most first, then by name, archived ones included', async () => {
      /** Logs an entry for Mia on `date` with the seeded symptoms `names`. */
      const report = (date: string, time: string | null, ...names: string[]) =>
        store.addEntry(entry({ date, time, symptoms: names.map(symptom) }));
      await report('2026-11-26', '08:00', 'Fieber', 'Husten');
      await report('2026-11-26', '20:00', 'Fieber');
      await report('2026-11-26', null, 'Fieber');
      await report('2026-11-27', '08:00', 'Husten', 'Bauchweh');
      await report('2026-11-28', '08:00', 'Fieber');
      await store.deleteSymptom(symptomIds.Bauchweh!);

      const { symptoms } = await store.getOverview(mia.id);

      expect(symptoms.map((line) => [line.symptom.name, line.days])).toEqual([
        ['Fieber', 2],
        ['Husten', 2],
        ['Bauchweh', 1],
      ]);
    });

    it('covers the 30 calendar days ending today, by the store clock', async () => {
      clock = new Date('2026-11-28T23:59:00');
      const report = (date: string) =>
        store.addEntry(entry({ date, time: null, symptoms: [symptom('Husten')] }));
      await give(ibuprofen.id, '2026-10-29');
      await report('2026-10-29');
      await give(ibuprofen.id, '2026-10-30');
      await report('2026-10-30');
      await give(ibuprofen.id, '2026-11-28');
      await report('2026-11-28');

      const counts = async () => {
        const { medications, symptoms } = await store.getOverview(mia.id);
        return [medications[0]?.doses ?? 0, symptoms[0]?.days ?? 0];
      };

      expect(await counts()).toEqual([2, 2]);
      clock = new Date('2026-11-29T00:00:00');
      expect(await counts()).toEqual([1, 1]);
      // Entries dated after today, e.g. once the clock went back, are not counted.
      clock = new Date('2026-11-27T12:00:00');
      expect(await counts()).toEqual([2, 2]);
    });

    it("counts only that person's entries", async () => {
      const leo = await store.addPerson({ name: 'Leo' });
      await give(ibuprofen.id);
      await store.addEntry(
        entry({ personId: leo.id, dose: { medication: { id: ibuprofen.id } }, symptoms: [symptom('Husten')] }),
      );

      expect(await store.getOverview(mia.id)).toEqual({
        medications: [{ medication: ibuprofen, doses: 1 }],
        symptoms: [],
      });
    });

    describe('when watched', () => {
      beforeEach(async () => {
        store.close();
        store = await openIllnessLogStore(dbName, { now: () => clock, statusRefreshMs: 10 });
      });

      /** Watches Mia's overview, recording the Ibuprofen doses of every emission. */
      function watchDoses() {
        const seen: number[] = [];
        const subscription = store
          .watchOverview(mia.id)
          .subscribe((overview) => seen.push(overview.medications[0]?.doses ?? 0));
        return { seen, subscription };
      }

      it('notifies watchers when an entry changes', async () => {
        const { seen, subscription } = watchDoses();
        await vi.waitFor(() => expect(seen.at(-1)).toBe(0));

        const given = await give(ibuprofen.id);
        await vi.waitFor(() => expect(seen.at(-1)).toBe(1));
        await store.deleteEntry(given.id);
        await vi.waitFor(() => expect(seen.at(-1)).toBe(0));

        subscription.unsubscribe();
      });

      it('moves the window on when a new day begins', async () => {
        await give(ibuprofen.id, '2026-10-30');
        const { seen, subscription } = watchDoses();
        await vi.waitFor(() => expect(seen.at(-1)).toBe(1));

        clock = new Date('2026-11-29T00:00:00');
        await vi.waitFor(() => expect(seen.at(-1)).toBe(0));

        subscription.unsubscribe();
      });
    });
  });
});

describe('catalog maintenance', () => {
  /** The store's clock; tests move it forward explicitly. */
  let clock: Date;
  let mia: Person;
  let ibuprofen: Medication;
  let paracetamol: Medication;
  let symptomIds: Record<string, string>;

  beforeEach(async () => {
    clock = new Date('2026-11-28T10:00:00');
    store.close();
    store = await openIllnessLogStore(dbName, { now: () => clock });
    mia = await store.addPerson({ name: 'Mia' });
    const medications = await store.listMedications();
    ibuprofen = medications.find((m) => m.name === 'Ibuprofen')!;
    paracetamol = medications.find((m) => m.name === 'Paracetamol')!;
    symptomIds = Object.fromEntries((await store.listSymptoms()).map((s) => [s.name, s.id]));
    clock = new Date('2026-11-28T11:00:00');
  });

  /** An entry for Mia today at 09:30 with `fields` on top. */
  function entry(fields: Partial<NewEntry>): NewEntry {
    return { personId: mia.id, date: '2026-11-28', time: '09:30', symptoms: [], ...fields };
  }

  /** Logs a dose of `medication` for Mia. */
  function give(medication: MedicationRef, amount?: number) {
    return store.addEntry(
      entry({ dose: { medication, ...(amount !== undefined && { amount }) } }),
    );
  }

  /** Logs an entry for Mia with the seeded symptoms `names`. */
  function report(...names: string[]) {
    return store.addEntry(entry({ symptoms: names.map((name) => ({ id: symptomIds[name]! })) }));
  }

  async function medicationNamed(name: string): Promise<Medication | undefined> {
    return (await store.listMedications()).find((m) => m.name === name);
  }

  async function symptomNamed(name: string): Promise<Symptom | undefined> {
    return (await store.listSymptoms()).find((s) => s.name === name);
  }

  /** The entries of the history, newest first. */
  async function historyEntries() {
    return (await store.listHistory()).flatMap((day) => day.entries);
  }

  describe('renaming', () => {
    it('renames a medication, trims the name and refreshes updatedAt', async () => {
      await store.updateMedication(ibuprofen.id, { name: '  Nurofen ', unit: 'mg' });

      expect(await medicationNamed('Nurofen')).toEqual({
        ...ibuprofen,
        name: 'Nurofen',
        updatedAt: clock.toISOString(),
      });
    });

    it('renames a symptom and refreshes updatedAt', async () => {
      await store.updateSymptom(symptomIds.Bauchweh!, { name: 'Bauchschmerzen' });

      expect(await symptomNamed('Bauchschmerzen')).toMatchObject({
        id: symptomIds.Bauchweh,
        updatedAt: clock.toISOString(),
      });
      expect(await symptomNamed('Bauchweh')).toBeUndefined();
    });

    it('lets entries show the new name', async () => {
      await store.addEntry(
        entry({ dose: { medication: { id: ibuprofen.id } }, symptoms: [{ id: symptomIds.Husten! }] }),
      );

      await store.updateMedication(ibuprofen.id, { name: 'Nurofen', unit: 'mg' });
      await store.updateSymptom(symptomIds.Husten!, { name: 'Reizhusten' });

      const [shown] = await historyEntries();
      expect(shown?.medication?.name).toBe('Nurofen');
      expect(shown?.symptoms.map((s) => s.name)).toEqual(['Reizhusten']);
    });

    it('lets an item keep its own name in a different case', async () => {
      await store.updateMedication(ibuprofen.id, { name: 'IBUPROFEN', unit: 'mg' });
      await store.updateSymptom(symptomIds.Fieber!, { name: 'fieber' });

      expect(await medicationNamed('IBUPROFEN')).toBeDefined();
      expect(await symptomNamed('fieber')).toBeDefined();
    });

    it('rejects the name of another medication regardless of case and suggests merging', async () => {
      await expect(
        store.updateMedication(ibuprofen.id, { name: 'paracetamol', unit: 'mg' }),
      ).rejects.toThrow(
        new ValidationError(
          'Es gibt bereits ein Medikament „Paracetamol“. Sind beide dasselbe, führe sie zusammen.',
        ),
      );
      expect(await medicationNamed('Ibuprofen')).toEqual(ibuprofen);
    });

    it('rejects the name of another symptom regardless of case and suggests merging', async () => {
      await expect(
        store.updateSymptom(symptomIds.Bauchweh!, { name: 'ÜBELKEIT' }),
      ).rejects.toThrow(
        new ValidationError(
          'Es gibt bereits ein Symptom „Übelkeit“. Sind beide dasselbe, führe sie zusammen.',
        ),
      );
    });

    it('allows a symptom to take the name of a medication', async () => {
      await store.updateSymptom(symptomIds.Fieber!, { name: 'Ibuprofen' });

      expect(await symptomNamed('Ibuprofen')).toBeDefined();
    });

    it.each([
      ['   ', 'Bitte gib einen Namen ein.'],
      ['x'.repeat(61), 'Der Name darf höchstens 60 Zeichen lang sein.'],
    ])('rejects the name %j', async (name, message) => {
      await expect(store.updateMedication(ibuprofen.id, { name, unit: 'mg' })).rejects.toThrow(
        new ValidationError(message),
      );
      await expect(store.updateSymptom(symptomIds.Fieber!, { name })).rejects.toThrow(
        new ValidationError(message),
      );
    });

    it('rejects a symptom that was deleted meanwhile', async () => {
      await expect(store.updateSymptom('gone', { name: 'Fieber' })).rejects.toThrow(
        new ValidationError('Dieses Symptom gibt es nicht mehr.'),
      );
    });
  });

  describe('unit', () => {
    it('can be changed while no dose uses the medication', async () => {
      await store.addEntry(entry({ symptoms: [{ id: symptomIds.Fieber! }] }));

      await store.updateMedication(ibuprofen.id, { name: 'Ibuprofen', unit: 'ml' });

      expect((await medicationNamed('Ibuprofen'))?.unit).toBe('ml');
    });

    it('cannot be changed once a dose uses the medication', async () => {
      await give({ id: ibuprofen.id }, 150);

      await expect(
        store.updateMedication(ibuprofen.id, { name: 'Ibuprofen', unit: 'ml' }),
      ).rejects.toThrow(
        new ValidationError(
          'Die Einheit von „Ibuprofen“ lässt sich nicht mehr ändern, weil schon Gaben damit erfasst sind.',
        ),
      );
      expect(await medicationNamed('Ibuprofen')).toEqual(ibuprofen);
    });

    it('does not stop renaming a medication in use', async () => {
      await give({ id: ibuprofen.id }, 150);

      await store.updateMedication(ibuprofen.id, { name: 'Nurofen', unit: 'mg' });

      expect((await medicationNamed('Nurofen'))?.unit).toBe('mg');
    });

    it('must be one of the units', async () => {
      const fields = { name: 'Ibuprofen', unit: 'Löffel' } as unknown as MedicationFields;

      await expect(store.updateMedication(ibuprofen.id, fields)).rejects.toThrow(
        new ValidationError('Bitte wähle eine Einheit.'),
      );
    });
  });

  describe('deleting', () => {
    it('removes an unused medication or symptom and reports it as deleted', async () => {
      expect(await store.deleteMedication(ibuprofen.id)).toBe('deleted');
      expect(await store.deleteSymptom(symptomIds.Fieber!)).toBe('deleted');

      expect(await medicationNamed('Ibuprofen')).toBeUndefined();
      expect(await symptomNamed('Fieber')).toBeUndefined();
    });

    it('archives a medication a dose uses and reports it as archived', async () => {
      await give({ id: ibuprofen.id }, 150);

      expect(await store.deleteMedication(ibuprofen.id)).toBe('archived');

      expect(await medicationNamed('Ibuprofen')).toEqual({
        ...ibuprofen,
        archived: true,
        updatedAt: clock.toISOString(),
      });
    });

    it('archives a symptom an entry uses and reports it as archived', async () => {
      await report('Husten', 'Fieber');

      expect(await store.deleteSymptom(symptomIds.Fieber!)).toBe('archived');

      expect((await symptomNamed('Fieber'))?.archived).toBe(true);
    });

    it('no longer offers an archived item as a suggestion', async () => {
      await store.addEntry(
        entry({ dose: { medication: { id: ibuprofen.id } }, symptoms: [{ id: symptomIds.Husten! }] }),
      );

      await store.deleteMedication(ibuprofen.id);
      await store.deleteSymptom(symptomIds.Husten!);

      const suggestions = await store.listSuggestions(mia.id);
      expect(suggestions.medications.map((m) => m.name)).toEqual(['Paracetamol']);
      expect(suggestions.symptoms.map((s) => s.name)).not.toContain('Husten');
    });

    it('still shows an archived item in the history', async () => {
      await store.addEntry(
        entry({ dose: { medication: { id: ibuprofen.id } }, symptoms: [{ id: symptomIds.Husten! }] }),
      );

      await store.deleteMedication(ibuprofen.id);
      await store.deleteSymptom(symptomIds.Husten!);

      const [shown] = await historyEntries();
      expect(shown?.medication?.name).toBe('Ibuprofen');
      expect(shown?.symptoms.map((s) => s.name)).toEqual(['Husten']);
    });

    it('rejects an item that was deleted meanwhile', async () => {
      await expect(store.deleteMedication('gone')).rejects.toThrow(
        new ValidationError('Dieses Medikament gibt es nicht mehr.'),
      );
      await expect(store.deleteSymptom('gone')).rejects.toThrow(
        new ValidationError('Dieses Symptom gibt es nicht mehr.'),
      );
    });

    it('removes an archived item once no entry uses it any more', async () => {
      const given = await give({ id: ibuprofen.id });
      await store.deleteMedication(ibuprofen.id);
      await store.deletePerson(given.personId);

      expect(await store.deleteMedication(ibuprofen.id)).toBe('deleted');
      expect(await medicationNamed('Ibuprofen')).toBeUndefined();
    });
  });

  describe('archived items', () => {
    beforeEach(async () => {
      await store.addEntry(
        entry({ dose: { medication: { id: ibuprofen.id } }, symptoms: [{ id: symptomIds.Husten! }] }),
      );
      await store.deleteMedication(ibuprofen.id);
      await store.deleteSymptom(symptomIds.Husten!);
      clock = new Date('2026-11-28T12:00:00');
    });

    it('can be restored and are offered as suggestions again', async () => {
      await store.restoreMedication(ibuprofen.id);
      await store.restoreSymptom(symptomIds.Husten!);

      expect(await medicationNamed('Ibuprofen')).toEqual({
        ...ibuprofen,
        updatedAt: clock.toISOString(),
      });
      expect((await symptomNamed('Husten'))?.archived).toBe(false);
      const suggestions = await store.listSuggestions(mia.id);
      expect(suggestions.medications[0]?.name).toBe('Ibuprofen');
      expect(suggestions.symptoms[0]?.name).toBe('Husten');
    });

    it('reject restoring an item that was deleted meanwhile', async () => {
      await expect(store.restoreMedication('gone')).rejects.toThrow(
        new ValidationError('Dieses Medikament gibt es nicht mehr.'),
      );
      await expect(store.restoreSymptom('gone')).rejects.toThrow(
        new ValidationError('Dieses Symptom gibt es nicht mehr.'),
      );
    });

    it('are reused and restored when their name is typed while logging', async () => {
      const saved = await store.addEntry(
        entry({
          dose: { medication: { name: 'ibuprofen', unit: 'mg' } },
          symptoms: [{ name: 'HUSTEN' }],
        }),
      );

      expect(saved.dose?.medicationId).toBe(ibuprofen.id);
      expect(saved.symptomIds).toEqual([symptomIds.Husten]);
      expect(await medicationNamed('Ibuprofen')).toMatchObject({
        archived: false,
        updatedAt: clock.toISOString(),
      });
      expect((await symptomNamed('Husten'))?.archived).toBe(false);
    });

    it('stay archived when the entry with their typed name is rejected', async () => {
      await expect(
        store.addEntry(
          entry({ dose: { medication: { name: 'Ibuprofen', unit: 'ml' } }, symptoms: [{ name: 'Husten' }] }),
        ),
      ).rejects.toThrow(ValidationError);

      expect((await medicationNamed('Ibuprofen'))?.archived).toBe(true);
      expect((await symptomNamed('Husten'))?.archived).toBe(true);
    });
  });

  describe('merging', () => {
    it('moves every dose of a medication to another with the same unit and deletes it', async () => {
      const ben = await store.addPerson({ name: 'Ben' });
      const typo = await give({ name: 'IBU', unit: 'mg' }, 100);
      const other = await store.addEntry({
        ...entry({ dose: { medication: { name: 'IBU', unit: 'mg' } } }),
        personId: ben.id,
      });
      const kept = await give({ id: paracetamol.id }, 250);
      const ibu = (await medicationNamed('IBU'))!;

      await store.mergeMedication(ibu.id, ibuprofen.id);

      expect(await medicationNamed('IBU')).toBeUndefined();
      const byId = new Map((await historyEntries()).map((e) => [e.id, e]));
      expect(byId.get(typo.id)).toMatchObject({
        dose: { medicationId: ibuprofen.id, amount: 100 },
        updatedAt: clock.toISOString(),
      });
      expect(byId.get(other.id)?.dose).toEqual({ medicationId: ibuprofen.id });
      expect(byId.get(kept.id)).toMatchObject({
        dose: { medicationId: paracetamol.id, amount: 250 },
        updatedAt: kept.updatedAt,
      });
      expect(await store.lastAmount(mia.id, ibuprofen.id)).toBe(100);
    });

    it('rejects merging medications with different units and changes nothing', async () => {
      await give({ name: 'Ibuprofen Saft', unit: 'ml' }, 5);
      const syrup = (await medicationNamed('Ibuprofen Saft'))!;
      const before = [await store.listMedications(), await store.listHistory()];

      await expect(store.mergeMedication(syrup.id, ibuprofen.id)).rejects.toThrow(
        new ValidationError(
          '„Ibuprofen Saft“ (ml) und „Ibuprofen“ (mg) haben verschiedene Einheiten und lassen sich nicht zusammenführen.',
        ),
      );
      expect([await store.listMedications(), await store.listHistory()]).toEqual(before);
    });

    it('moves every entry of a symptom to another and deletes it', async () => {
      const both = await report('Bauchweh', 'Fieber', 'Übelkeit');
      const only = await report('Husten', 'Übelkeit');
      const neither = await report('Fieber');

      await store.mergeSymptom(symptomIds.Übelkeit!, symptomIds.Bauchweh!);

      expect(await symptomNamed('Übelkeit')).toBeUndefined();
      const byId = new Map((await historyEntries()).map((e) => [e.id, e]));
      expect(byId.get(both.id)?.symptomIds).toEqual([symptomIds.Bauchweh, symptomIds.Fieber]);
      expect(byId.get(only.id)).toMatchObject({
        symptomIds: [symptomIds.Husten, symptomIds.Bauchweh],
        updatedAt: clock.toISOString(),
      });
      expect(byId.get(neither.id)?.updatedAt).toBe(neither.updatedAt);
    });

    it('restores an archived target when the merged item was still offered', async () => {
      await give({ id: ibuprofen.id });
      await store.deleteMedication(ibuprofen.id);
      await give({ name: 'IBU', unit: 'mg' });
      const ibu = (await medicationNamed('IBU'))!;

      await store.mergeMedication(ibu.id, ibuprofen.id);

      expect((await medicationNamed('Ibuprofen'))?.archived).toBe(false);
    });

    it('keeps an archived target archived when the merged item was archived too', async () => {
      await report('Bauchweh', 'Übelkeit');
      await store.deleteSymptom(symptomIds.Bauchweh!);
      await store.deleteSymptom(symptomIds.Übelkeit!);

      await store.mergeSymptom(symptomIds.Übelkeit!, symptomIds.Bauchweh!);

      expect((await symptomNamed('Bauchweh'))?.archived).toBe(true);
    });

    it('rejects merging an item with itself', async () => {
      await expect(store.mergeMedication(ibuprofen.id, ibuprofen.id)).rejects.toThrow(
        new ValidationError('Ein Medikament lässt sich nicht mit sich selbst zusammenführen.'),
      );
      await expect(store.mergeSymptom(symptomIds.Fieber!, symptomIds.Fieber!)).rejects.toThrow(
        new ValidationError('Ein Symptom lässt sich nicht mit sich selbst zusammenführen.'),
      );
    });

    it('rejects an item that was deleted meanwhile', async () => {
      await expect(store.mergeMedication('gone', ibuprofen.id)).rejects.toThrow(
        new ValidationError('Dieses Medikament gibt es nicht mehr.'),
      );
      await expect(store.mergeSymptom(symptomIds.Fieber!, 'gone')).rejects.toThrow(
        new ValidationError('Dieses Symptom gibt es nicht mehr.'),
      );
      expect(await symptomNamed('Fieber')).toBeDefined();
    });
  });
});

describe('backup', () => {
  /** The store's clock. */
  let clock: Date;
  let mia: Person;
  let ibuprofen: Medication;
  let fieber: Symptom;

  beforeEach(async () => {
    clock = new Date('2026-11-28T10:00:00');
    store.close();
    store = await openIllnessLogStore(dbName, { now: () => clock });
    mia = await store.addPerson({ name: 'Mia', birthDate: '2019-03-14' });
    ibuprofen = (await store.listMedications()).find((m) => m.name === 'Ibuprofen')!;
    fieber = (await store.listSymptoms()).find((s) => s.name === 'Fieber')!;
    await store.updateMedication(ibuprofen.id, { name: 'Ibuprofen', unit: 'mg', minIntervalHours: 6 });
    await store.addEntry({
      personId: mia.id,
      date: '2026-11-28',
      time: '09:30',
      dose: { medication: { id: ibuprofen.id }, amount: 150 },
      symptoms: [{ id: fieber.id }],
      temperatureC: 39.7,
      note: 'trinkt wenig',
    });
    await store.updateSettings({ themePreference: 'dark', lastPersonId: mia.id });
  });

  it('exports all settings, persons, catalog items and entries, dated now', async () => {
    const backup = await store.exportBackup();

    expect(backup).toEqual({
      app: 'krankenbuch',
      version: 1,
      exportedAt: clock.toISOString(),
      settings: { themePreference: 'dark', lastPersonId: mia.id },
      persons: await store.listPersons(),
      medications: await store.listMedications(),
      symptoms: await store.listSymptoms(),
      entries: (await store.listHistory()).flatMap((day) =>
        day.entries.map(({ person, medication, symptoms, ...entry }) => entry),
      ),
    });
    expect(backup.entries).toHaveLength(1);
    expect(backup.medications.find((m) => m.id === ibuprofen.id)?.minIntervalHours).toBe(6);
  });

  /** A second, fresh install, e.g. a new phone; destroyed after the test. */
  async function otherDevice(): Promise<IllnessLogStore> {
    const other = await openIllnessLogStore(`illness-log-test-${crypto.randomUUID()}`, {
      now: () => clock,
    });
    onTestFinished(() => other.destroy());
    return other;
  }

  it('restores everything on another device from the file, replacing its data', async () => {
    const text = writeBackup(await store.exportBackup());
    const other = await otherDevice();
    await other.addPerson({ name: 'Ben' });
    await other.updateSettings({ themePreference: 'light' });

    await other.restoreBackup(readBackup(text));

    expect(await other.getSettings()).toEqual(await store.getSettings());
    expect(await other.listPersons()).toEqual(await store.listPersons());
    expect(await other.listMedications()).toEqual(await store.listMedications());
    expect(await other.listSymptoms()).toEqual(await store.listSymptoms());
    expect(await other.listHistory()).toEqual(await store.listHistory());
  });

  it('rejects a file that is no JSON or no Krankenbuch backup, and keeps all data', async () => {
    const before = await store.exportBackup();

    expect(() => readBackup('Ibuprofen 150 mg um 9:30')).toThrow(
      new ValidationError('Die Datei ist keine gültige Sicherung.'),
    );
    expect(() => readBackup(JSON.stringify({ format: 'chargelog-backup' }))).toThrow(
      new ValidationError('Die Datei ist keine Krankenbuch-Sicherung.'),
    );
    expect(() => readBackup('[]')).toThrow(
      new ValidationError('Die Datei ist keine Krankenbuch-Sicherung.'),
    );
    expect(await store.exportBackup()).toEqual(before);
  });

  it('rejects a backup of a newer app version', async () => {
    const backup = { ...(await store.exportBackup()), version: 2 };

    expect(() => readBackup(JSON.stringify(backup))).toThrow(
      new ValidationError(
        'Die Sicherung stammt aus einer neueren Version von Krankenbuch. Bitte aktualisiere die App.',
      ),
    );
  });

  /** A backup as parsed from its file, to be broken by a test. */
  type RawBackup = Record<string, unknown> & {
    settings: Record<string, unknown>;
    persons: Record<string, unknown>[];
    medications: Record<string, unknown>[];
    symptoms: Record<string, unknown>[];
    entries: (Record<string, unknown> & { dose: Record<string, unknown>; symptomIds: unknown[] })[];
  };

  it.each<[string, (b: RawBackup) => void]>([
    ['a missing export time', (b) => delete b.exportedAt],
    ['an invalid export time', (b) => (b.exportedAt = 'gestern')],
    ['an unknown version', (b) => (b.version = 0)],
    ['missing settings', (b) => delete (b as Record<string, unknown>).settings],
    ['an unknown theme', (b) => (b.settings.themePreference = 'blue')],
    ['missing persons', (b) => delete (b as Record<string, unknown>).persons],
    ['a record without an id', (b) => delete b.persons[0]!.id],
    ['a record with an invalid timestamp', (b) => (b.symptoms[0]!.updatedAt = 'gestern')],
    ['two records with the same id', (b) => b.symptoms.push({ ...b.symptoms[0]!, name: 'Neu' })],
    ['a blank person name', (b) => (b.persons[0]!.name = '  ')],
    ['a person name that is too long', (b) => (b.persons[0]!.name = 'M'.repeat(61))],
    ['two persons of the same name', (b) => b.persons.push({ ...b.persons[0]!, id: 'p2', name: 'MIA' })],
    ['an unknown person color', (b) => (b.persons[0]!.color = 'black')],
    ['an invalid birth date', (b) => (b.persons[0]!.birthDate = '2019-02-30')],
    ['an unknown unit', (b) => (b.medications[0]!.unit = 'g')],
    ['an invalid minimum interval', (b) => (b.medications[0]!.minIntervalHours = 0)],
    ['a catalog item without archived flag', (b) => delete b.medications[0]!.archived],
    ['two symptoms of the same name', (b) => (b.symptoms[1]!.name = 'fieber')],
    ['an entry of an unknown person', (b) => (b.entries[0]!.personId = 'gone')],
    ['a dose of an unknown medication', (b) => (b.entries[0]!.dose.medicationId = 'gone')],
    ['an entry with an unknown symptom', (b) => b.entries[0]!.symptomIds.push('gone')],
    ['an entry with a symptom twice', (b) => b.entries[0]!.symptomIds.push(fieber.id)],
    ['an invalid entry date', (b) => (b.entries[0]!.date = '28.11.2026')],
    ['an entry dated later than the day after the export', (b) => (b.entries[0]!.date = '2026-11-30')],
    ['a birth date later than the day after the export', (b) => (b.persons[0]!.birthDate = '2026-11-30')],
    ['an invalid entry time', (b) => (b.entries[0]!.time = '24:00')],
    ['a missing entry time', (b) => delete b.entries[0]!.time],
    ['a dose amount of 0', (b) => (b.entries[0]!.dose.amount = 0)],
    ['an implausible temperature', (b) => (b.entries[0]!.temperatureC = 397)],
    ['a note that is no text', (b) => (b.entries[0]!.note = 42)],
    [
      'an entry with neither dose, symptom nor temperature',
      (b) => {
        const e = b.entries[0]!;
        delete (e as Record<string, unknown>).dose;
        delete e.temperatureC;
        e.symptomIds = [];
      },
    ],
  ])('rejects a backup with %s', async (_, breakIt) => {
    const backup = JSON.parse(writeBackup(await store.exportBackup())) as RawBackup;
    breakIt(backup);

    expect(() => readBackup(JSON.stringify(backup))).toThrow(
      new ValidationError('Die Sicherung ist beschädigt oder unvollständig.'),
    );
  });

  it('accepts dates up to a day after the export, as device clocks may differ', async () => {
    const backup = await store.exportBackup();
    backup.entries[0]!.date = '2026-11-29';
    backup.persons[0]!.birthDate = '2026-11-29';

    await store.restoreBackup(readBackup(writeBackup(backup)));

    expect((await store.listHistory())[0]?.date).toBe('2026-11-29');
  });

  it('restores a backup whose last selected person no longer exists without one', async () => {
    const backup = await store.exportBackup();
    backup.settings.lastPersonId = 'gone';

    await store.restoreBackup(readBackup(writeBackup(backup)));

    expect(await store.getSettings()).toEqual({ themePreference: 'dark' });
  });

  it('keeps all data when restoring fails midway', async () => {
    const before = await store.exportBackup();
    const other = await otherDevice();
    const broken = await other.exportBackup();
    const ben = await other.addPerson({ name: 'Ben' });
    // Not read from a file, so not checked: the second person can't be stored.
    broken.persons = [ben, ben];

    await expect(store.restoreBackup(broken)).rejects.toThrow();

    expect(await store.exportBackup()).toEqual(before);
  });

  describe('deleting all data', () => {
    /** What the user sees of the data, without ids and timestamps. */
    async function visibleData(s: IllnessLogStore) {
      const plain = <T extends { id: string; createdAt: string; updatedAt: string }>(items: T[]) =>
        items.map(({ id, createdAt, updatedAt, ...rest }) => rest);
      return {
        settings: await s.getSettings(),
        persons: plain(await s.listPersons()),
        medications: plain(await s.listMedications()),
        symptoms: plain(await s.listSymptoms()),
        history: await s.listHistory(),
      };
    }

    it('brings the app back to a fresh install, seed catalog included', async () => {
      await store.addEntry({
        personId: mia.id,
        date: '2026-11-28',
        time: null,
        symptoms: [{ name: 'Zahnweh' }],
      });
      await store.deleteSymptom(fieber.id);

      await store.deleteAllData();

      expect(await visibleData(store)).toEqual(await visibleData(await otherDevice()));
      expect((await store.listMedications()).map((m) => m.name)).toEqual([
        'Ibuprofen',
        'Paracetamol',
      ]);
    });

    it('stays a fresh install after the app is reopened', async () => {
      await store.deleteAllData();
      store.close();

      store = await openIllnessLogStore(dbName, { now: () => clock });

      expect(await visibleData(store)).toEqual(await visibleData(await otherDevice()));
    });
  });

  it('is saved as a file named after the local date of the export', async () => {
    clock = new Date('2026-11-28T23:30:00');

    const backup = await store.exportBackup();

    expect(backupFileName(backup)).toBe('krankenbuch-2026-11-28.json');
  });
});
