import Dexie, {
  liveQuery,
  type EntityTable,
  type Observable,
  type Observer,
  type Subscription,
  type Table,
} from 'dexie';
import {
  addDays,
  DEFAULT_SETTINGS,
  isIsoDate,
  localIsoDate,
  localMoment,
  localTime,
  minIntervalError,
  nameKey,
  normalizeEntry,
  offered,
  PERSON_COLORS,
  SEED_MEDICATIONS,
  SEED_SYMPTOMS,
  UNIT_LABELS,
  UNITS,
  ValidationError,
  validName,
  type PersonColor,
  type ThemePreference,
  type Unit,
} from './rules';
import { createBackup, type Backup } from './backup';

export { backupFileName, readBackup, writeBackup, type Backup } from './backup';
export {
  ValidationError,
  addDays,
  formatOneDecimal,
  localIsoDate,
  localTime,
  nameKey,
  offered,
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
  /**
   * The person last selected on the Erfassen tab; never names a deleted person.
   * No longer read or written by the app (spec #15), but kept so existing data
   * and backups stay valid.
   */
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

/** The editable fields of a medication; a missing minimum interval is removed. */
export type MedicationFields = Pick<Medication, 'name' | 'unit' | 'minIntervalHours'>;

/** The editable fields of a symptom. */
export type SymptomFields = Pick<Symptom, 'name'>;

/**
 * What deleting a catalog item did: an item entries still use is archived, so
 * no history is lost; an unused one is deleted.
 */
export type CatalogDeletion = 'archived' | 'deleted';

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

/** The newest entries, with the date that "heute" and "gestern" refer to. */
export interface RecentEntries {
  /** In history order. */
  entries: HistoryEntry[];
  /** Today's date (`YYYY-MM-DD`) when the entries were emitted. */
  today: string;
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

/** A person's dose status, with the date that "heute" and "gestern" refer to. */
export interface DoseStatus {
  /** Newest first; see `DoseStatusLine`. */
  lines: DoseStatusLine[];
  /** Today's date (`YYYY-MM-DD`) when the status was emitted. */
  today: string;
}

/** One medication in an overview: how many doses of it were given. */
export interface OverviewMedication {
  /** Archived ones included. */
  medication: Medication;
  doses: number;
}

/** One symptom in an overview: on how many distinct days it occurred. */
export interface OverviewSymptom {
  /** Archived ones included. */
  symptom: Symptom;
  days: number;
}

/**
 * What one person had over the 30 calendar days ending today, each list
 * sorted by count, highest first, then by name.
 */
export interface Overview {
  medications: OverviewMedication[];
  symptoms: OverviewSymptom[];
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
    this.on('populate', (tx) => seedCatalog(tx.table('medications'), tx.table('symptoms'), now()));
  }
}

/** Adds the catalog of a fresh install (ADR 0003). */
async function seedCatalog(
  medications: EntityTable<Medication, 'id'>,
  symptoms: EntityTable<Symptom, 'id'>,
  now: Date,
): Promise<void> {
  await medications.bulkAdd(
    SEED_MEDICATIONS.map((m) => ({ ...newMeta(now), ...m, archived: false })),
  );
  await symptoms.bulkAdd(SEED_SYMPTOMS.map((name) => ({ ...newMeta(now), name, archived: false })));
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
  /**
   * How often a watched dose status, overview or list of recent entries is
   * emitted again without a data change.
   */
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
   * Replaces the medication's editable fields; entries follow a new name.
   * Rejects with a German `ValidationError` a name another medication has
   * (regardless of case), a minimum interval outside > 0 to 72 hours, and a
   * changed unit while any dose uses the medication.
   */
  updateMedication(id: string, medication: MedicationFields): Promise<void>;
  /**
   * Replaces the symptom's editable fields; entries follow a new name. Rejects
   * a name another symptom has, regardless of case.
   */
  updateSymptom(id: string, symptom: SymptomFields): Promise<void>;
  /** Archives the medication while any dose uses it, else deletes it; reports which. */
  deleteMedication(id: string): Promise<CatalogDeletion>;
  /** Archives the symptom while any entry uses it, else deletes it; reports which. */
  deleteSymptom(id: string): Promise<CatalogDeletion>;
  /** Offers an archived medication as a suggestion again. */
  restoreMedication(id: string): Promise<void>;
  /** Offers an archived symptom as a suggestion again. */
  restoreSymptom(id: string): Promise<void>;
  /**
   * Moves every dose of the source medication to the target and deletes the
   * source, all at once. Rejects medications with different units. An
   * archived target is restored unless the source was archived too.
   */
  mergeMedication(sourceId: string, targetId: string): Promise<void>;
  /**
   * Moves every entry of the source symptom to the target and deletes the
   * source, all at once. An entry that had both keeps the target once. An
   * archived target is restored unless the source was archived too.
   */
  mergeSymptom(sourceId: string, targetId: string): Promise<void>;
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
   * Emits the dose status like `listDoseStatus` with today's date, again after
   * every change and at least once a minute, so elapsed times, the 24-hour
   * window and "heute"/"gestern" keep up.
   */
  watchDoseStatus(personId: string): Observable<DoseStatus>;
  /** Validates and stores a new entry; rejects with a German `ValidationError`. */
  addEntry(entry: NewEntry): Promise<Entry>;
  /**
   * Replaces all editable fields of the entry, the person included; left-out
   * optional fields are removed. Validates like `addEntry`.
   */
  updateEntry(id: string, entry: NewEntry): Promise<void>;
  deleteEntry(id: string): Promise<void>;
  /** The person's overview of the last 30 days; see `Overview`. */
  getOverview(personId: string): Promise<Overview>;
  /**
   * Emits the overview like `getOverview`, again after every change and at
   * least once a minute, so the window moves on when a new day begins.
   */
  watchOverview(personId: string): Observable<Overview>;
  /**
   * All entries, or only this person's, grouped by day, newest day first.
   * Within a day untimed entries come first, then timed entries by time
   * descending; ties put the most recently created entry first.
   */
  listHistory(personId?: string): Promise<HistoryDay[]>;
  /** Emits the history like `listHistory` and again after every change. */
  watchHistory(personId?: string): Observable<HistoryDay[]>;
  /** The first `limit` entries of the whole history, in history order, resolved like it. */
  listRecentEntries(limit: number): Promise<HistoryEntry[]>;
  /**
   * Emits the recent entries like `listRecentEntries` with today's date, again
   * after every change and at least once a minute, so "heute" and "gestern"
   * keep up past midnight.
   */
  watchRecentEntries(limit: number): Observable<RecentEntries>;
  /** A backup of all settings, persons, catalog items and entries, made now. */
  exportBackup(): Promise<Backup>;
  /** Replaces all data with the backup's in one transaction; nothing is merged (ADR 0001). */
  restoreBackup(backup: Backup): Promise<void>;
  /**
   * Brings the app back to a fresh install in one transaction: deletes all
   * persons, catalog items and entries, resets the settings and adds the
   * catalog of a fresh install again.
   */
  deleteAllData(): Promise<void>;
  /** Calls `listener` for every watched read that fails or hangs; returns an unsubscribe function. */
  onReadProblem(listener: (problem: ReadProblem) => void): () => void;
  close(): void;
  /** Deletes the underlying database. Intended for tests. */
  destroy(): Promise<void>;
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'de');

/** The tables of the catalog, one per kind of item. */
type CatalogKind = 'medications' | 'symptoms';

/** The German name of one item of a kind; both are neuter ("ein", "dieses"). */
const KIND_NAME: Record<CatalogKind, string> = {
  medications: 'Medikament',
  symptoms: 'Symptom',
};

/** Why a catalog item can't be changed: it was deleted meanwhile. */
const deletedMeanwhile = (kind: CatalogKind) =>
  new ValidationError(`Dieses ${KIND_NAME[kind]} gibt es nicht mehr.`);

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

/** How many calendar days an overview covers, today included. */
export const OVERVIEW_DAYS = 30;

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

/** The first day of the overview window at `moment`: today − 29. */
const overviewStart = (moment: Date) => addDays(localIsoDate(moment), -(OVERVIEW_DAYS - 1));

/**
 * A person's entries that were in the overview window when they were read,
 * with the whole catalog. As the window only moves on, they still include
 * every entry in the window later.
 */
interface OverviewEntries {
  entries: Entry[];
  medications: Medication[];
  symptoms: Symptom[];
}

/** The overview at `moment` from entries read at or before `moment`. */
function overview({ entries, medications, symptoms }: OverviewEntries, moment: Date): Overview {
  const since = overviewStart(moment);
  const today = localIsoDate(moment);
  const doses = new Map<string, number>();
  const symptomDays = new Map<string, Set<string>>();
  for (const e of entries.filter((e) => e.date >= since && e.date <= today)) {
    if (e.dose) doses.set(e.dose.medicationId, (doses.get(e.dose.medicationId) ?? 0) + 1);
    for (const id of e.symptomIds) {
      symptomDays.set(id, (symptomDays.get(id) ?? new Set()).add(e.date));
    }
  }
  /** The items counted at least once with their count, most first, then by name. */
  const counted = <T extends Medication | Symptom>(items: T[], count: (id: string) => number) =>
    items
      .map((item) => ({ item, count: count(item.id) }))
      .filter(({ count }) => count > 0)
      .sort((a, b) => b.count - a.count || byName(a.item, b.item));
  return {
    medications: counted(medications, (id) => doses.get(id) ?? 0).map(({ item, count }) => ({
      medication: item,
      doses: count,
    })),
    symptoms: counted(symptoms, (id) => symptomDays.get(id)?.size ?? 0).map(({ item, count }) => ({
      symptom: item,
      days: count,
    })),
  };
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

  function allTables() {
    return [db.settings, db.persons, db.medications, db.symptoms, db.entries];
  }

  /** Empties every table. Must run inside a transaction that includes all of them. */
  async function clearAll(): Promise<void> {
    await Promise.all(allTables().map((table) => table.clear()));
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
    const name = validName(person.name);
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
   * that name regardless of case and restores it if archived, else it is
   * added. A reused medication must have the typed unit, so an amount never
   * changes its meaning. Must run inside a transaction that includes the
   * medications table.
   */
  async function resolveMedication(ref: MedicationRef): Promise<string> {
    if ('id' in ref) {
      if (!(await db.medications.get(ref.id))) {
        throw deletedMeanwhile('medications');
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
    if (existing) {
      await restore('medications', existing.id);
      return existing.id;
    }
    const row: Medication = { ...newMeta(now()), name: ref.name, unit: ref.unit, archived: false };
    await db.medications.add(row);
    return row.id;
  }

  /**
   * The id of the referenced symptom. A new name reuses the symptom of that
   * name regardless of case and restores it if archived, else it is added.
   * Must run inside a transaction that includes the symptoms table.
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
    if (existing) {
      await restore('symptoms', existing.id);
      return existing.id;
    }
    const row: Symptom = { ...newMeta(now()), name: ref.name, archived: false };
    await db.symptoms.add(row);
    return row.id;
  }

  /** The table of one kind of catalog item. */
  function catalogTable(kind: CatalogKind): Table<Medication | Symptom, string> {
    return db.table(kind);
  }

  /**
   * Rejects `name` if another item of the same kind has it regardless of case,
   * suggesting to merge instead. Must run inside a transaction that includes
   * that kind's table.
   */
  async function rejectNameClash(kind: CatalogKind, name: string, ownId: string): Promise<void> {
    const key = nameKey(name);
    const clash = await catalogTable(kind)
      .filter((item) => item.id !== ownId && nameKey(item.name) === key)
      .first();
    if (clash) {
      throw new ValidationError(
        `Es gibt bereits ein ${KIND_NAME[kind]} „${clash.name}“. Sind beide dasselbe, führe sie zusammen.`,
      );
    }
  }

  /**
   * Whether any entry references the catalog item. Must run inside a
   * transaction that includes the entries table.
   */
  async function isInUse(kind: CatalogKind, id: string): Promise<boolean> {
    const index = kind === 'medications' ? 'dose.medicationId' : 'symptomIds';
    return (await db.entries.where(index).equals(id).count()) > 0;
  }

  /**
   * Takes the catalog item out of the archive. Must run inside a transaction
   * that includes that kind's table.
   */
  async function restore(kind: CatalogKind, id: string): Promise<void> {
    const item = await catalogTable(kind).get(id);
    if (!item) throw deletedMeanwhile(kind);
    if (item.archived) {
      await catalogTable(kind).update(id, { archived: false, updatedAt: now().toISOString() });
    }
  }

  /**
   * Moves every reference from the source catalog item to the target and
   * deletes the source. An archived target is restored unless the source was
   * archived too.
   */
  async function merge(kind: CatalogKind, sourceId: string, targetId: string): Promise<void> {
    const table = catalogTable(kind);
    await db.transaction('rw', table, db.entries, async () => {
      if (sourceId === targetId) {
        throw new ValidationError(
          `Ein ${KIND_NAME[kind]} lässt sich nicht mit sich selbst zusammenführen.`,
        );
      }
      const [source, target] = await Promise.all([table.get(sourceId), table.get(targetId)]);
      if (!source || !target) throw deletedMeanwhile(kind);
      const updatedAt = now().toISOString();
      if (kind === 'medications') {
        const [from, to] = [source as Medication, target as Medication];
        // Amounts in different units must never be mixed.
        if (from.unit !== to.unit) {
          throw new ValidationError(
            `„${from.name}“ (${UNIT_LABELS[from.unit].one}) und „${to.name}“ (${UNIT_LABELS[to.unit].one}) haben verschiedene Einheiten und lassen sich nicht zusammenführen.`,
          );
        }
        await db.entries
          .where('dose.medicationId')
          .equals(sourceId)
          .modify((e) => {
            e.dose!.medicationId = targetId;
            e.updatedAt = updatedAt;
          });
      } else {
        await db.entries
          .where('symptomIds')
          .equals(sourceId)
          .modify((e) => {
            e.symptomIds = [...new Set(e.symptomIds.map((id) => (id === sourceId ? targetId : id)))];
            e.updatedAt = updatedAt;
          });
      }
      // The merged item stays offered if either of the two was.
      if (!source.archived) await restore(kind, targetId);
      await table.delete(sourceId);
    });
  }

  async function deleteCatalogItem(kind: CatalogKind, id: string): Promise<CatalogDeletion> {
    const table = catalogTable(kind);
    return db.transaction('rw', table, db.entries, async () => {
      if (!(await table.get(id))) throw deletedMeanwhile(kind);
      if (!(await isInUse(kind, id))) {
        await table.delete(id);
        return 'deleted';
      }
      await table.update(id, { archived: true, updatedAt: now().toISOString() });
      return 'archived';
    });
  }

  /**
   * Validates `entry` and stores it as a whole: as a new entry, or in place of
   * the entry `replacedId`, keeping its id and creation time. Catalog items
   * typed by name are added. Anything thrown aborts the transaction, so a
   * rejected entry leaves no new catalog items behind.
   */
  async function writeEntry(entry: NewEntry, replacedId?: string): Promise<Entry> {
    const valid = normalizeEntry(entry, now());
    return db.transaction('rw', [db.persons, db.medications, db.symptoms, db.entries], async () => {
      let meta = newMeta(now());
      if (replacedId !== undefined) {
        const current = await db.entries.get(replacedId);
        if (!current) throw new ValidationError('Diesen Eintrag gibt es nicht mehr.');
        meta = { ...meta, id: replacedId, createdAt: current.createdAt };
      }
      if (!(await db.persons.get(valid.personId))) {
        throw new ValidationError('Diese Person gibt es nicht mehr.');
      }
      const { dose, symptoms, ...fields } = valid;
      const symptomIds: string[] = [];
      for (const ref of symptoms) symptomIds.push(await resolveSymptom(ref));
      const row: Entry = {
        ...meta,
        ...fields,
        ...(dose && {
          dose: {
            medicationId: await resolveMedication(dose.medication),
            ...(dose.amount !== undefined && { amount: dose.amount }),
          },
        }),
        symptomIds: [...new Set(symptomIds)],
      };
      // `put` replaces the whole record, so left-out optional fields disappear.
      await (replacedId === undefined ? db.entries.add(row) : db.entries.put(row));
      return row;
    });
  }


  /** This person's entries in the overview window at the moment of reading. */
  async function readOverviewEntries(personId: string): Promise<OverviewEntries> {
    const since = overviewStart(now());
    return db.transaction('r', [db.medications, db.symptoms, db.entries], async () => {
      const [entries, medications, symptoms] = await Promise.all([
        db.entries
          .where('[personId+date]')
          .between([personId, since], [personId, Dexie.maxKey])
          .toArray(),
        db.medications.toArray(),
        db.symptoms.toArray(),
      ]);
      return { entries, medications, symptoms };
    });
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
        medications: offered(medications).sort(byUse),
        symptoms: offered(symptoms).sort(byUse),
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

  /** All entries, or only this person's, resolved for display, in history order. */
  async function readHistoryEntries(personId?: string): Promise<HistoryEntry[]> {
    return db.transaction(
      'r',
      [db.persons, db.medications, db.symptoms, db.entries],
      async () => {
        const [entries, persons, medications, symptoms] = await Promise.all([
          personId === undefined
            ? db.entries.toArray()
            : db.entries.where('personId').equals(personId).toArray(),
          db.persons.toArray(),
          db.medications.toArray(),
          db.symptoms.toArray(),
        ]);
        const personById = new Map(persons.map((p) => [p.id, p]));
        const medicationById = new Map(medications.map((m) => [m.id, m]));
        const symptomById = new Map(symptoms.map((s) => [s.id, s]));
        return entries.sort(byHistoryOrder).map((entry): HistoryEntry => {
          const medication = entry.dose && medicationById.get(entry.dose.medicationId);
          return {
            ...entry,
            // Deleting a person deletes their entries, and catalog items in use
            // are archived rather than deleted, so every reference resolves.
            person: personById.get(entry.personId)!,
            ...(medication && { medication }),
            symptoms: entry.symptomIds.map((id) => symptomById.get(id)!),
          };
        });
      },
    );
  }

  async function readHistory(personId?: string): Promise<HistoryDay[]> {
    const days = new Map<string, HistoryEntry[]>();
    for (const entry of await readHistoryEntries(personId)) {
      days.set(entry.date, [...(days.get(entry.date) ?? []), entry]);
    }
    return [...days].map(([date, entries]) => ({ date, entries }));
  }

  async function readRecentEntries(limit: number): Promise<HistoryEntry[]> {
    return (await readHistoryEntries()).slice(0, limit);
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

    async updateMedication(id, medication) {
      const name = validName(medication.name);
      if (!UNITS.includes(medication.unit)) throw new ValidationError('Bitte wähle eine Einheit.');
      const hours = medication.minIntervalHours;
      const error = hours === undefined ? undefined : minIntervalError(hours);
      if (error) throw new ValidationError(error);
      await db.transaction('rw', db.medications, db.entries, async () => {
        const current = await db.medications.get(id);
        if (!current) throw deletedMeanwhile('medications');
        await rejectNameClash('medications', name, id);
        // A recorded amount must never change its meaning.
        if (medication.unit !== current.unit && (await isInUse('medications', id))) {
          throw new ValidationError(
            `Die Einheit von „${current.name}“ lässt sich nicht mehr ändern, weil schon Gaben damit erfasst sind.`,
          );
        }
        await db.medications.put({
          id,
          createdAt: current.createdAt,
          updatedAt: now().toISOString(),
          name,
          unit: medication.unit,
          ...(hours !== undefined && { minIntervalHours: hours }),
          archived: current.archived,
        });
      });
    },

    async updateSymptom(id, symptom) {
      const name = validName(symptom.name);
      await db.transaction('rw', db.symptoms, async () => {
        const current = await db.symptoms.get(id);
        if (!current) throw deletedMeanwhile('symptoms');
        await rejectNameClash('symptoms', name, id);
        await db.symptoms.put({ ...current, updatedAt: now().toISOString(), name });
      });
    },

    deleteMedication(id) {
      return deleteCatalogItem('medications', id);
    },

    deleteSymptom(id) {
      return deleteCatalogItem('symptoms', id);
    },

    async restoreMedication(id) {
      await db.transaction('rw', db.medications, () => restore('medications', id));
    },

    async restoreSymptom(id) {
      await db.transaction('rw', db.symptoms, () => restore('symptoms', id));
    },

    mergeMedication(sourceId, targetId) {
      return merge('medications', sourceId, targetId);
    },

    mergeSymptom(sourceId, targetId) {
      return merge('symptoms', sourceId, targetId);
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
      const latest = doses.reduce<Entry | undefined>(
        (found, e) => (found && doseOrderKey(found) >= doseOrderKey(e) ? found : e),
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
        (doses) => {
          const moment = now();
          return { lines: doseStatus(doses, moment), today: localIsoDate(moment) };
        },
        statusRefreshMs,
      );
    },

    addEntry(entry) {
      return writeEntry(entry);
    },

    async updateEntry(id, entry) {
      await writeEntry(entry, id);
    },

    async deleteEntry(id) {
      await db.entries.delete(id);
    },

    async getOverview(personId) {
      return overview(await readOverviewEntries(personId), now());
    },

    watchOverview(personId) {
      return ticking(
        watch('Übersicht', () => readOverviewEntries(personId)),
        (entries) => overview(entries, now()),
        statusRefreshMs,
      );
    },

    listHistory: readHistory,

    watchHistory(personId) {
      return watch('Verlauf', () => readHistory(personId));
    },

    listRecentEntries: readRecentEntries,

    watchRecentEntries(limit) {
      return ticking(
        watch('Letzte Einträge', () => readRecentEntries(limit)),
        (entries) => ({ entries, today: localIsoDate(now()) }),
        statusRefreshMs,
      );
    },

    async exportBackup() {
      return db.transaction('r', allTables(), async () =>
        createBackup(
          {
            settings: await readSettings(),
            persons: await readPersons(),
            medications: await readMedications(),
            symptoms: await readSymptoms(),
            entries: await db.entries.toArray(),
          },
          now(),
        ),
      );
    },

    async restoreBackup(backup) {
      await db.transaction('rw', allTables(), async () => {
        await clearAll();
        await db.settings.bulkAdd(settingRows(backup.settings));
        await db.persons.bulkAdd(backup.persons);
        await db.medications.bulkAdd(backup.medications);
        await db.symptoms.bulkAdd(backup.symptoms);
        await db.entries.bulkAdd(backup.entries);
      });
    },

    async deleteAllData() {
      await db.transaction('rw', allTables(), async () => {
        await clearAll();
        await seedCatalog(db.medications, db.symptoms, now());
      });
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
