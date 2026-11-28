import Dexie, { liveQuery, type EntityTable, type Observable } from 'dexie';
import {
  DEFAULT_SETTINGS,
  SEED_MEDICATIONS,
  SEED_SYMPTOMS,
  type ThemePreference,
  type Unit,
} from './rules';

export { ValidationError, THEME_PREFERENCES, UNITS, type ThemePreference, type Unit } from './rules';

export interface Settings {
  themePreference: ThemePreference;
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
  color: string;
  /** Local calendar date, `YYYY-MM-DD`. */
  birthDate?: string;
}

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

interface SettingRow {
  key: keyof Settings;
  value: Settings[keyof Settings];
}

function settingRows(settings: Partial<Settings>): SettingRow[] {
  return Object.entries(settings).map(([key, value]) => ({ key, value }) as SettingRow);
}

function newMeta(now = new Date().toISOString()): RecordMeta {
  return { id: crypto.randomUUID(), createdAt: now, updatedAt: now };
}

class IllnessLogDb extends Dexie {
  settings!: EntityTable<SettingRow, 'key'>;
  persons!: EntityTable<Person, 'id'>;
  medications!: EntityTable<Medication, 'id'>;
  symptoms!: EntityTable<Symptom, 'id'>;
  entries!: EntityTable<Entry, 'id'>;

  constructor(name: string) {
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
        .bulkAdd(SEED_MEDICATIONS.map((m) => ({ ...newMeta(), ...m, archived: false })));
      await tx
        .table('symptoms')
        .bulkAdd(SEED_SYMPTOMS.map((name) => ({ ...newMeta(), name, archived: false })));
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
  /** All medications, archived ones included, sorted by name. */
  listMedications(): Promise<Medication[]>;
  /** All symptoms, archived ones included, sorted by name. */
  listSymptoms(): Promise<Symptom[]>;
  /** Calls `listener` for every watched read that fails or hangs; returns an unsubscribe function. */
  onReadProblem(listener: (problem: ReadProblem) => void): () => void;
  close(): void;
  /** Deletes the underlying database. Intended for tests. */
  destroy(): Promise<void>;
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'de');

export async function openIllnessLogStore(
  name = 'illness-log',
  { slowReadMs = 5000 }: StoreOptions = {},
): Promise<IllnessLogStore> {
  const db = new IllnessLogDb(name);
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
    const rows = await db.settings.toArray();
    const stored = Object.fromEntries(rows.map((row) => [row.key, row.value]));
    return { ...DEFAULT_SETTINGS, ...stored };
  }

  return {
    getSettings: readSettings,

    watchSettings() {
      return watch('Einstellungen', readSettings);
    },

    async updateSettings(changes) {
      await db.settings.bulkPut(settingRows(changes));
    },

    async listMedications() {
      return (await db.medications.toArray()).sort(byName);
    },

    async listSymptoms() {
      return (await db.symptoms.toArray()).sort(byName);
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
