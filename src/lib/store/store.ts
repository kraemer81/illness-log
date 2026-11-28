import Dexie, {
  liveQuery,
  type EntityTable,
  type Observable,
  type Observer,
  type Subscription,
} from 'dexie';
import {
  addDays,
  DEFAULT_SETTINGS,
  isIsoDate,
  localIsoDate,
  localMoment,
  localTime,
  minIntervalError,
  nameError,
  nameKey,
  normalizeEntry,
  PERSON_COLORS,
  SEED_MEDICATIONS,
  SEED_SYMPTOMS,
  UNIT_LABELS,
  ValidationError,
  type PersonColor,
  type ThemePreference,
  type Unit,
} from './rules';

export {
  ValidationError,
  addDays,
  localIsoDate,
  localTime,
  nameKey,
  PERSON_COLORS,
  roundTemperature,
  THEME_PREFERENCES,
  UNIT_LABELS,
  UNITS,
  type PersonColor,
  type ThemePreference,
  type Unit,
} from './rules';

export interface Settings {
  themePreference: ThemePreference;
  /** The person last selected on the Erfassen tab; never names a deleted person. */
  lastPersonId?: string;
}

/** Fields every stored record has (ADR 0001). */
interface RecordMeta {
  /** UUID. */
  id: string;
  /** ISO timestamp of creation. */
  createdAt: string;
  /** ISO timestamp of the last change. */
  updatedAt: string;
}

export interface Person extends RecordMeta {
  /** Unique regardless of case. */
  name: string;
  color: PersonColor;
  /** Local calendar date, `YYYY-MM-DD`. */
  birthDate?: string;
}

/** The editable fields of a person; a missing birth date is removed. */
export type PersonFields = Pick<Person, 'name' | 'color' | 'birthDate'>;

/** A person to add; the color defaults to the first palette color no other person uses. */
export type NewPerson = Omit<PersonFields, 'color'> & { color?: PersonColor };

export interface Medication extends RecordMeta {
  /** Unique among medications regardless of case. */
  name: string;
  unit: Unit;
  /** Hours; only used to show the earliest next dose (ADR 0005). */
  minIntervalHours?: number;
  /** Still referenced by entries, but no longer offered as a suggestion. */
  archived: boolean;
}

export interface Symptom extends RecordMeta {
  /** Unique among symptoms regardless of case. */
  name: string;
  archived: boolean;
}

/** The medication part of an entry. */
export interface Dose {
  medicationId: string;
  /** In the medication's unit. */
  amount?: number;
}

/**
 * One logged observation for one person (ADR 0004). Has at least one of
 * `dose`, a symptom, or `temperatureC`.
 */
export interface Entry extends RecordMeta {
  personId: string;
  /** Local calendar date, `YYYY-MM-DD` (ADR 0002). */
  date: string;
  /** Local time, `HH:mm`, or `null` for an untimed entry (ADR 0002). */
  time: string | null;
  dose?: Dose;
  symptomIds: string[];
  /** Body temperature in °C, one decimal. */
  temperatureC?: number;
  note?: string;
}

/** All medications and symptoms, archived ones included, each sorted by name. */
export interface Catalog {
  medications: Medication[];
  symptoms: Symptom[];
}

/** A medication chosen for an entry: an existing one by id, or a new one by name and unit. */
export type MedicationRef = { id: string } | { name: string; unit: Unit };

/** A symptom chosen for an entry: an existing one by id, or a new one by name. */
export type SymptomRef = { id: string } | { name: string };

/**
 * An entry to add: the editable fields of an entry, with catalog items
 * referenced by id or, if new, by name. New names are added to the catalog
 * together with the entry (ADR 0003).
 */
export interface NewEntry extends Pick<Entry, 'personId' | 'date' | 'time' | 'temperatureC' | 'note'> {
  dose?: { medication: MedicationRef; amount?: number };
  symptoms: SymptomRef[];
}

/**
 * The catalog items to offer when logging for one person: non-archived ones,
 * the most used by that person first (medications by number of doses,
 * symptoms by number of entries), then by name.
 */
export interface Suggestions {
  medications: Medication[];
  symptoms: Symptom[];
}

/** An entry together with the person and catalog items it references, for display. */
export interface HistoryEntry extends Entry {
  person: Person;
  /** The dose's medication, archived ones included. */
  medication?: Medication;
  /** In the order of `symptomIds`, archived ones included. */
  symptoms: Symptom[];
}

/** All entries of one local calendar date, in display order. */
export interface HistoryDay {
  /** `YYYY-MM-DD`. */
  date: string;
  entries: HistoryEntry[];
}

/** A local calendar date and time (ADR 0002). */
export interface LocalDateTime {
  /** `YYYY-MM-DD`. */
  date: string;
  /** `HH:mm`. */
  time: string;
}

/**
 * One medication in a person's dose status: its latest recent dose. Recent is
 * a timed dose within the 24 hours before now, or an untimed dose dated today
 * or yesterday.
 */
export interface DoseStatusLine {
  /** The entry holding the dose. */
  entryId: string;
  medication: Medication;
  /** In the medication's unit. */
  amount?: number;
  /** `YYYY-MM-DD`. */
  date: string;
  /** `HH:mm`, or `null` for an untimed dose. */
  time: string | null;
  /** The symptoms of the entry holding the dose. */
  symptomIds: string[];
  /** Whole minutes since a timed dose; unset for an untimed one. */
  elapsedMinutes?: number;
  /**
   * When the next dose is possible: the timed dose plus the medication's
   * minimum interval, rounded up to the full minute. Only set while that
   * moment lies in the future; never for an untimed dose (ADR 0005).
   */
  earliestNext?: LocalDateTime;
}

interface SettingRow {
  key: keyof Settings;
  value: Settings[keyof Settings];
}

function settingRows(settings: Partial<Settings>): SettingRow[] {
  return Object.entries(settings).map(([key, value]) => ({ key, value }) as SettingRow);
}

function newMeta(now: Date): RecordMeta {
  const timestamp = now.toISOString();
  return { id: crypto.randomUUID(), createdAt: timestamp, updatedAt: timestamp };
}

class IllnessLogDb extends Dexie {
  settings!: EntityTable<SettingRow, 'key'>;
  persons!: EntityTable<Person, 'id'>;
  medications!: EntityTable<Medication, 'id'>;
  symptoms!: EntityTable<Symptom, 'id'>;
  entries!: EntityTable<Entry, 'id'>;

  constructor(name: string, now: () => Date) {
    super(name);
    this.version(1).stores({
      settings: 'key',
      persons: 'id',
      medications: 'id',
      symptoms: 'id',
      entries: 'id, personId, date, [personId+date], dose.medicationId, *symptomIds',
    });
    // Runs only when the database is created, never after a later reopen.
    this.on('populate', async (tx) => {
      await tx
        .table('medications')
        .bulkAdd(SEED_MEDICATIONS.map((m) => ({ ...newMeta(now()), ...m, archived: false })));
      await tx
        .table('symptoms')
        .bulkAdd(SEED_SYMPTOMS.map((name) => ({ ...newMeta(now()), name, archived: false })));
    });
  }
}

/**
 * A read that failed or is taking unusually long. Without it, a broken read
 * just leaves the UI empty. `data` names what was being read, in German.
 */
export interface ReadProblem {
  data: string;
  kind: 'failed' | 'slow';
  /** Technical details, e.g. the error name and message. */
  detail: string;
}

export interface StoreOptions {
  /** After how long an unfinished read is reported as slow. */
  slowReadMs?: number;
  /** The current time, for timestamps and "today". Defaults to the real time. */
  now?: () => Date;
  /** How often a watched dose status is re-evaluated without a data change. */
  statusRefreshMs?: number;
}

/**
 * The Krankenbuch store: the single entry point for all domain behaviour and
 * persistence. UI code talks to this module only, never to Dexie directly.
 */
export interface IllnessLogStore {
  getSettings(): Promise<Settings>;
  /** Emits the current settings and again after every change. */
  watchSettings(): Observable<Settings>;
  updateSettings(changes: Partial<Settings>): Promise<void>;
  /** All persons in creation order. */
  listPersons(): Promise<Person[]>;
  /** Emits all persons in creation order and again after every change. */
  watchPersons(): Observable<Person[]>;
  addPerson(person: NewPerson): Promise<Person>;
  /** Replaces the person's editable fields. */
  updatePerson(id: string, person: PersonFields): Promise<void>;
  /** Deletes the person together with all of their entries. */
  deletePerson(id: string): Promise<void>;
  /** Number of entries logged for this person. */
  countEntries(personId: string): Promise<number>;
  /** All medications, archived ones included, sorted by name. */
  listMedications(): Promise<Medication[]>;
  /** All symptoms, archived ones included, sorted by name. */
  listSymptoms(): Promise<Symptom[]>;
  /** Emits the catalog and again after every change. */
  watchCatalog(): Observable<Catalog>;
  /**
   * Sets the medication's minimum interval in hours (> 0, at most 72, decimals
   * allowed), or removes it when `hours` is `undefined`. Rejects with a German
   * `ValidationError`.
   */
  setMinInterval(medicationId: string, hours: number | undefined): Promise<void>;
  /** The catalog items to offer when logging for this person. */
  listSuggestions(personId: string): Promise<Suggestions>;
  /** Emits the suggestions like `listSuggestions` and again after every change. */
  watchSuggestions(personId: string): Observable<Suggestions>;
  /**
   * The amount of this person's latest dose of this medication (by date, then
   * time with an untimed dose at the start of its day, then creation), or
   * `undefined` if there is none or it had no amount. Never from another person.
   */
  lastAmount(personId: string, medicationId: string): Promise<number | undefined>;
  /** Per medication the person's latest recent dose, newest first; see `DoseStatusLine`. */
  listDoseStatus(personId: string): Promise<DoseStatusLine[]>;
  /**
   * Emits the dose status like `listDoseStatus`, again after every change and
   * at least once a minute, so elapsed times and the 24-hour window keep up.
   */
  watchDoseStatus(personId: string): Observable<DoseStatusLine[]>;
  /** Validates and stores a new entry; rejects with a German `ValidationError`. */
  addEntry(entry: NewEntry): Promise<Entry>;
  /**
   * All entries grouped by day, newest day first. Within a day untimed entries
   * come first, then timed entries by time descending; ties put the most
   * recently created entry first.
   */
  listHistory(): Promise<HistoryDay[]>;
  /** Emits the history like `listHistory` and again after every change. */
  watchHistory(): Observable<HistoryDay[]>;
  /** Calls `listener` for every watched read that fails or hangs; returns an unsubscribe function. */
  onReadProblem(listener: (problem: ReadProblem) => void): () => void;
  close(): void;
  /** Deletes the underlying database. Intended for tests. */
  destroy(): Promise<void>;
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'de');

/**
 * Display order of entries: newest day first; within a day untimed entries
 * first, then by time descending; ties by creation, newest first.
 */
function byHistoryOrder(a: Entry, b: Entry): number {
  return (
    b.date.localeCompare(a.date) ||
    Number(b.time === null) - Number(a.time === null) ||
    (b.time ?? '').localeCompare(a.time ?? '') ||
    b.createdAt.localeCompare(a.createdAt)
  );
}

/**
 * Sorts doses like the moment they were given, an untimed dose at the start
 * of its day, then by creation.
 */
const doseOrderKey = (e: Entry) => `${e.date}T${e.time ?? '00:00'}|${e.createdAt}`;

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/**
 * A person's doses that were or could be recent when they were read. As time
 * only moves on, they still include every dose that is recent later.
 */
interface RecentDoses {
  entries: Entry[];
  medicationById: Map<string, Medication>;
}

/** The dose status at `moment` from doses read at or before `moment`. */
function doseStatus({ entries, medicationById }: RecentDoses, moment: Date): DoseStatusLine[] {
  const today = localIsoDate(moment);
  const yesterday = addDays(today, -1);
  const elapsedMs = (e: Entry) => moment.getTime() - localMoment(e.date, e.time!).getTime();
  const isRecent = (e: Entry) =>
    e.time === null
      ? e.date === today || e.date === yesterday
      : elapsedMs(e) >= 0 && elapsedMs(e) <= DAY_MS;
  /** The timed dose plus the minimum interval, if set and still ahead of `moment`. */
  const earliestNext = (e: Entry, medication: Medication) => {
    if (e.time === null || medication.minIntervalHours === undefined) return undefined;
    const givenMs = localMoment(e.date, e.time).getTime();
    const nextMs = givenMs + Math.round(medication.minIntervalHours * HOUR_MS);
    const next = new Date(Math.ceil(nextMs / MINUTE_MS) * MINUTE_MS);
    if (next <= moment) return undefined;
    return { date: localIsoDate(next), time: localTime(next) } satisfies LocalDateTime;
  };
  const latest = new Map<string, Entry>();
  for (const e of entries.filter(isRecent)) {
    const found = latest.get(e.dose!.medicationId);
    if (!found || doseOrderKey(e) > doseOrderKey(found)) latest.set(e.dose!.medicationId, e);
  }
  return [...latest.values()]
    .sort((a, b) => doseOrderKey(b).localeCompare(doseOrderKey(a)))
    .map((e) => {
      const medication = medicationById.get(e.dose!.medicationId)!;
      const next = earliestNext(e, medication);
      return {
        entryId: e.id,
        medication,
        ...(e.dose!.amount !== undefined && { amount: e.dose!.amount }),
        date: e.date,
        time: e.time,
        symptomIds: e.symptomIds,
        ...(e.time !== null && { elapsedMinutes: Math.floor(elapsedMs(e) / MINUTE_MS) }),
        ...(next && { earliestNext: next }),
      };
    });
}

/**
 * Emits `map` of every value of `source`, and again every `intervalMs` for the
 * latest value, so a result that depends on the clock keeps up with it.
 */
function ticking<T, R>(source: Observable<T>, map: (value: T) => R, intervalMs: number): Observable<R> {
  const observable: Observable<R> = {
    subscribe(
      observerOrNext?: Observer<R> | ((value: R) => void) | null,
      error?: ((error: unknown) => void) | null,
      complete?: (() => void) | null,
    ): Subscription {
      const observer: Observer<R> =
        typeof observerOrNext === 'object' && observerOrNext !== null
          ? observerOrNext
          : {
              next: observerOrNext ?? undefined,
              error: error ?? undefined,
              complete: complete ?? undefined,
            };
      let latest: { value: T } | undefined;
      const emit = () => latest && observer.next?.(map(latest.value));
      const timer = setInterval(emit, intervalMs);
      const inner = source.subscribe({
        next(value) {
          latest = { value };
          emit();
        },
        error(e) {
          clearInterval(timer);
          observer.error?.(e);
        },
        complete() {
          clearInterval(timer);
          observer.complete?.();
        },
      });
      return {
        unsubscribe() {
          clearInterval(timer);
          inner.unsubscribe();
        },
        get closed() {
          return inner.closed;
        },
      };
    },
    [Symbol.observable]: () => observable,
  };
  return observable;
}

export async function openIllnessLogStore(
  name = 'illness-log',
  { slowReadMs = 5000, now = () => new Date(), statusRefreshMs = 60_000 }: StoreOptions = {},
): Promise<IllnessLogStore> {
  const db = new IllnessLogDb(name, now);
  await db.open();

  const readProblemListeners = new Set<(problem: ReadProblem) => void>();
  function reportReadProblem(problem: ReadProblem) {
    readProblemListeners.forEach((listener) => listener(problem));
  }

  /** `liveQuery` that reports a failing or hanging `read` of `data`. */
  function watch<T>(data: string, read: () => Promise<T>): Observable<T> {
    return liveQuery(async () => {
      const slowTimer = setTimeout(
        () => reportReadProblem({ data, kind: 'slow', detail: `> ${slowReadMs} ms` }),
        slowReadMs,
      );
      try {
        return await read();
      } catch (e) {
        reportReadProblem({ data, kind: 'failed', detail: String(e) });
        throw e;
      } finally {
        clearTimeout(slowTimer);
      }
    });
  }

  async function readSettings(): Promise<Settings> {
    return db.transaction('r', db.settings, db.persons, async () => {
      const rows = await db.settings.toArray();
      const { lastPersonId, ...stored }: Partial<Settings> = Object.fromEntries(
        rows.map((row) => [row.key, row.value]),
      );
      // A deleted person's id is ignored rather than cleaned up on delete.
      const lastPersonExists = lastPersonId !== undefined && (await db.persons.get(lastPersonId));
      return { ...DEFAULT_SETTINGS, ...stored, ...(lastPersonExists && { lastPersonId }) };
    });
  }

  /**
   * Normalises a person's fields and rejects values the user has to correct.
   * `ownId` is the person being edited. Must run inside a transaction that
   * includes the persons table.
   */
  async function validatePerson(person: NewPerson, ownId?: string): Promise<NewPerson> {
    const name = person.name.trim();
    const error = nameError(name);
    if (error) throw new ValidationError(error);
    const key = nameKey(name);
    const clash = await db.persons.filter((p) => p.id !== ownId && nameKey(p.name) === key).first();
    if (clash) {
      throw new ValidationError(`Es gibt bereits eine Person mit dem Namen „${clash.name}“.`);
    }
    if (person.color !== undefined && !PERSON_COLORS.includes(person.color)) {
      throw new ValidationError('Bitte wähle eine Farbe aus der Palette.');
    }
    if (person.birthDate !== undefined) {
      if (!isIsoDate(person.birthDate)) {
        throw new ValidationError('Bitte gib ein gültiges Geburtsdatum ein.');
      }
      if (person.birthDate > localIsoDate(now())) {
        throw new ValidationError('Das Geburtsdatum darf nicht in der Zukunft liegen.');
      }
    }
    return {
      name,
      ...(person.color !== undefined && { color: person.color }),
      ...(person.birthDate !== undefined && { birthDate: person.birthDate }),
    };
  }

  /**
   * The id of the referenced medication. A new name reuses the medication of
   * that name regardless of case, else it is added. A reused medication must
   * have the typed unit, so an amount never changes its meaning. Must run
   * inside a transaction that includes the medications table.
   */
  async function resolveMedication(ref: MedicationRef): Promise<string> {
    if ('id' in ref) {
      if (!(await db.medications.get(ref.id))) {
        throw new ValidationError('Dieses Medikament gibt es nicht mehr.');
      }
      return ref.id;
    }
    const key = nameKey(ref.name);
    const existing = await db.medications.filter((m) => nameKey(m.name) === key).first();
    if (existing && existing.unit !== ref.unit) {
      throw new ValidationError(
        `„${existing.name}“ gibt es schon mit der Einheit ${UNIT_LABELS[existing.unit].one}.`,
      );
    }
    if (existing) return existing.id;
    const row: Medication = { ...newMeta(now()), name: ref.name, unit: ref.unit, archived: false };
    await db.medications.add(row);
    return row.id;
  }

  /**
   * The id of the referenced symptom. A new name reuses the symptom of that
   * name regardless of case, else it is added. Must run inside a transaction
   * that includes the symptoms table.
   */
  async function resolveSymptom(ref: SymptomRef): Promise<string> {
    if ('id' in ref) {
      if (!(await db.symptoms.get(ref.id))) {
        throw new ValidationError('Ein gewähltes Symptom gibt es nicht mehr.');
      }
      return ref.id;
    }
    const key = nameKey(ref.name);
    const existing = await db.symptoms.filter((s) => nameKey(s.name) === key).first();
    if (existing) return existing.id;
    const row: Symptom = { ...newMeta(now()), name: ref.name, archived: false };
    await db.symptoms.add(row);
    return row.id;
  }

  /** The first palette color no person uses, else the first color. */
  async function unusedColor(): Promise<PersonColor> {
    const used = new Set((await db.persons.toArray()).map((p) => p.color));
    return PERSON_COLORS.find((color) => !used.has(color)) ?? PERSON_COLORS[0];
  }

  async function readPersons(): Promise<Person[]> {
    return (await db.persons.toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async function readMedications(): Promise<Medication[]> {
    return (await db.medications.toArray()).sort(byName);
  }

  async function readSymptoms(): Promise<Symptom[]> {
    return (await db.symptoms.toArray()).sort(byName);
  }

  async function readSuggestions(personId: string): Promise<Suggestions> {
    return db.transaction('r', [db.medications, db.symptoms, db.entries], async () => {
      const [entries, medications, symptoms] = await Promise.all([
        db.entries.where('personId').equals(personId).toArray(),
        db.medications.toArray(),
        db.symptoms.toArray(),
      ]);
      const uses = new Map<string, number>();
      for (const entry of entries) {
        for (const id of [entry.dose?.medicationId, ...entry.symptomIds]) {
          if (id !== undefined) uses.set(id, (uses.get(id) ?? 0) + 1);
        }
      }
      const byUse = (a: Medication | Symptom, b: Medication | Symptom) =>
        (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || byName(a, b);
      return {
        medications: medications.filter((m) => !m.archived).sort(byUse),
        symptoms: symptoms.filter((s) => !s.archived).sort(byUse),
      };
    });
  }

  /** This person's doses dated yesterday or later, which covers every recent dose. */
  async function readRecentDoses(personId: string): Promise<RecentDoses> {
    const since = addDays(localIsoDate(now()), -1);
    return db.transaction('r', [db.medications, db.entries], async () => {
      const [entries, medications] = await Promise.all([
        db.entries
          .where('[personId+date]')
          .between([personId, since], [personId, Dexie.maxKey])
          .filter((e) => e.dose !== undefined)
          .toArray(),
        db.medications.toArray(),
      ]);
      return { entries, medicationById: new Map(medications.map((m) => [m.id, m])) };
    });
  }

  async function readHistory(): Promise<HistoryDay[]> {
    return db.transaction(
      'r',
      [db.persons, db.medications, db.symptoms, db.entries],
      async () => {
        const [entries, persons, medications, symptoms] = await Promise.all([
          db.entries.toArray(),
          db.persons.toArray(),
          db.medications.toArray(),
          db.symptoms.toArray(),
        ]);
        const personById = new Map(persons.map((p) => [p.id, p]));
        const medicationById = new Map(medications.map((m) => [m.id, m]));
        const symptomById = new Map(symptoms.map((s) => [s.id, s]));
        const days = new Map<string, HistoryEntry[]>();
        for (const entry of entries.sort(byHistoryOrder)) {
          const medication = entry.dose && medicationById.get(entry.dose.medicationId);
          const shown: HistoryEntry = {
            ...entry,
            // Deleting a person deletes their entries, and catalog items in use
            // are archived rather than deleted, so every reference resolves.
            person: personById.get(entry.personId)!,
            ...(medication && { medication }),
            symptoms: entry.symptomIds.map((id) => symptomById.get(id)!),
          };
          days.set(entry.date, [...(days.get(entry.date) ?? []), shown]);
        }
        return [...days].map(([date, entries]) => ({ date, entries }));
      },
    );
  }

  return {
    getSettings: readSettings,

    watchSettings() {
      return watch('Einstellungen', readSettings);
    },

    async updateSettings(changes) {
      await db.settings.bulkPut(settingRows(changes));
    },

    listPersons: readPersons,

    watchPersons() {
      return watch('Personen', readPersons);
    },

    async addPerson(person) {
      return db.transaction('rw', db.persons, async () => {
        const valid = await validatePerson(person);
        const row: Person = {
          ...newMeta(now()),
          ...valid,
          color: valid.color ?? (await unusedColor()),
        };
        await db.persons.add(row);
        return row;
      });
    },

    async updatePerson(id, person) {
      await db.transaction('rw', db.persons, async () => {
        const current = await db.persons.get(id);
        if (!current) throw new ValidationError('Diese Person gibt es nicht mehr.');
        const valid = await validatePerson(person, id);
        await db.persons.put({
          id,
          createdAt: current.createdAt,
          updatedAt: now().toISOString(),
          ...valid,
          color: valid.color ?? current.color,
        });
      });
    },

    async deletePerson(id) {
      await db.transaction('rw', db.persons, db.entries, async () => {
        await db.entries.where('personId').equals(id).delete();
        await db.persons.delete(id);
      });
    },

    countEntries(personId) {
      return db.entries.where('personId').equals(personId).count();
    },

    listMedications: readMedications,

    listSymptoms: readSymptoms,

    watchCatalog() {
      return watch('Katalog', async () => {
        const [medications, symptoms] = await Promise.all([readMedications(), readSymptoms()]);
        return { medications, symptoms };
      });
    },

    async setMinInterval(medicationId, hours) {
      const error = hours === undefined ? undefined : minIntervalError(hours);
      if (error) throw new ValidationError(error);
      await db.transaction('rw', db.medications, async () => {
        const current = await db.medications.get(medicationId);
        if (!current) throw new ValidationError('Dieses Medikament gibt es nicht mehr.');
        const { minIntervalHours: _, ...unchanged } = current;
        await db.medications.put({
          ...unchanged,
          updatedAt: now().toISOString(),
          ...(hours !== undefined && { minIntervalHours: hours }),
        });
      });
    },

    listSuggestions: readSuggestions,

    watchSuggestions(personId) {
      return watch('Vorschläge', () => readSuggestions(personId));
    },

    async lastAmount(personId, medicationId) {
      const doses = await db.entries
        .where('personId')
        .equals(personId)
        .filter((e) => e.dose?.medicationId === medicationId)
        .toArray();
      /** Sorts like the dose's moment, untimed at the start of its day, then creation. */
      const sortKey = (e: Entry) => `${e.date}T${e.time ?? '00:00'}|${e.createdAt}`;
      const latest = doses.reduce<Entry | undefined>(
        (found, e) => (found && sortKey(found) >= sortKey(e) ? found : e),
        undefined,
      );
      return latest?.dose?.amount;
    },

    async listDoseStatus(personId) {
      return doseStatus(await readRecentDoses(personId), now());
    },

    watchDoseStatus(personId) {
      return ticking(
        watch('Zuletzt gegeben', () => readRecentDoses(personId)),
        (doses) => doseStatus(doses, now()),
        statusRefreshMs,
      );
    },

    async addEntry(entry) {
      const valid = normalizeEntry(entry, now());
      return db.transaction('rw', [db.persons, db.medications, db.symptoms, db.entries], async () => {
        // Anything thrown below aborts the transaction, so a failed entry
        // leaves no new catalog items behind.
        if (!(await db.persons.get(valid.personId))) {
          throw new ValidationError('Diese Person gibt es nicht mehr.');
        }
        const { dose, symptoms, ...fields } = valid;
        const symptomIds: string[] = [];
        for (const ref of symptoms) symptomIds.push(await resolveSymptom(ref));
        const row: Entry = {
          ...newMeta(now()),
          ...fields,
          ...(dose && {
            dose: {
              medicationId: await resolveMedication(dose.medication),
              ...(dose.amount !== undefined && { amount: dose.amount }),
            },
          }),
          symptomIds: [...new Set(symptomIds)],
        };
        await db.entries.add(row);
        return row;
      });
    },

    listHistory: readHistory,

    watchHistory() {
      return watch('Verlauf', readHistory);
    },

    onReadProblem(listener) {
      readProblemListeners.add(listener);
      return () => readProblemListeners.delete(listener);
    },

    close() {
      db.close();
    },

    async destroy() {
      await db.delete();
    },
  };
}
