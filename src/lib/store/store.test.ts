import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  openIllnessLogStore,
  PERSON_COLORS,
  ValidationError,
  type IllnessLogStore,
  type Medication,
  type NewEntry,
  type Person,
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

/** Logs `count` cough entries for `personId` today. */
async function addCoughEntries(personId: string, count: number) {
  const cough = (await store.listSymptoms()).find((s) => s.name === 'Husten')!;
  for (let i = 0; i < count; i++) {
    await store.addEntry({ personId, date: '2026-11-28', time: null, symptomIds: [cough.id] });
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

  /** A valid entry for Mia, today at 09:30, with `fields` on top. */
  function entry(fields: Partial<NewEntry> = {}): NewEntry {
    return { personId: mia.id, date: '2026-11-28', time: '09:30', symptomIds: [], ...fields };
  }

  it('stores a dose, symptoms, a temperature and a note, with a UUID and timestamps', async () => {
    const saved = await store.addEntry(
      entry({
        dose: { medicationId: ibuprofen.id, amount: 150 },
        symptomIds: [symptomIds.Fieber!, symptomIds.Bauchweh!],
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
      await store.addEntry(entry({ date, time, symptomIds: [symptomIds.Husten!], note }));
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
    return entry({ symptomIds: [symptomIds.Husten!], ...fields });
  }

  it('accepts a date up to today but rejects a date after today', async () => {
    await store.addEntry(cough({ date: '2026-11-28', time: '23:59' }));

    await expect(store.addEntry(cough({ date: '2026-11-29', time: '00:00' }))).rejects.toThrow(
      new ValidationError('Das Datum darf nicht in der Zukunft liegen.'),
    );
    expect((await store.listHistory()).map((day) => day.date)).toEqual(['2026-11-28']);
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
    await store.addEntry(entry({ dose: { medicationId: ibuprofen.id } }));

    const [day] = await store.listHistory();
    expect(day?.entries[0]?.dose).toEqual({ medicationId: ibuprofen.id });
  });

  it.each([0, -5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects the amount %d',
    async (amount) => {
      await expect(
        store.addEntry(entry({ dose: { medicationId: ibuprofen.id, amount } })),
      ).rejects.toThrow(new ValidationError('Die Menge muss größer als 0 sein.'));
    },
  );

  it('stores each symptom only once', async () => {
    const { Husten, Fieber } = symptomIds;
    await store.addEntry(entry({ symptomIds: [Husten!, Fieber!, Husten!] }));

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

    await expect(store.addEntry(entry({ dose: { medicationId: unknownId } }))).rejects.toThrow(
      new ValidationError('Dieses Medikament gibt es nicht mehr.'),
    );
    await expect(
      store.addEntry(entry({ symptomIds: [symptomIds.Husten!, unknownId] })),
    ).rejects.toThrow(new ValidationError('Ein gewähltes Symptom gibt es nicht mehr.'));
    expect(await store.listHistory()).toEqual([]);
  });

  it('shows each entry with its person, medication and symptoms', async () => {
    await store.addEntry(
      entry({
        dose: { medicationId: ibuprofen.id, amount: 150 },
        symptomIds: [symptomIds.Fieber!, symptomIds.Bauchweh!],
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
});
