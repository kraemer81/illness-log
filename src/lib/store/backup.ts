/** The Krankenbuch backup file: its format, and the check of a file read back. */
import {
  addDays,
  entryValuesError,
  isIsoDate,
  localIsoDate,
  minIntervalError,
  nameError,
  nameKey,
  noteField,
  PERSON_COLORS,
  roundTemperature,
  THEME_PREFERENCES,
  UNITS,
  ValidationError,
  type PersonColor,
  type ThemePreference,
  type Unit,
} from './rules';
import type { Entry, Medication, Person, Settings, Symptom } from './store';

/** Identifies a Krankenbuch backup file. */
const BACKUP_APP = 'krankenbuch';
/** Version of the backup's structure; raised whenever it changes incompatibly. */
const BACKUP_VERSION = 1;

/** Everything the store holds, as written to and read from a backup file (ADR 0001). */
export interface Backup {
  app: typeof BACKUP_APP;
  version: typeof BACKUP_VERSION;
  /** When the backup was made, ISO 8601. */
  exportedAt: string;
  settings: Settings;
  persons: Person[];
  medications: Medication[];
  symptoms: Symptom[];
  entries: Entry[];
}

/** The data a backup holds. */
export type BackupData = Omit<Backup, 'app' | 'version' | 'exportedAt'>;

/** A backup of `data`, made at `exportedAt`. */
export function createBackup(data: BackupData, exportedAt: Date): Backup {
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: exportedAt.toISOString(), ...data };
}

/** The name of the backup's file: `krankenbuch-YYYY-MM-DD.json`, after the local date of the export. */
export function backupFileName(backup: Backup): string {
  return `${BACKUP_APP}-${localIsoDate(new Date(backup.exportedAt))}.json`;
}

/** The text of a backup file. */
export function writeBackup(backup: Backup): string {
  return JSON.stringify(backup, null, 2);
}

/**
 * Parses and checks the text of a backup file: its shape, the value rules of
 * every record and that every entry's person, medication and symptoms exist.
 * Throws a `ValidationError` with a German message if it is no Krankenbuch
 * backup or not valid, so nothing is written.
 *
 * Unlike when logging (ADR 0002), dates are checked against the export
 * rather than now, with a day to spare: the backup may come from a device
 * whose clock or time zone differs, and refusing all data for that would be
 * worse than an entry that lies slightly ahead.
 */
export function readBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ValidationError('Die Datei ist keine gültige Sicherung.');
  }
  if (!isRecord(data) || data.app !== BACKUP_APP) {
    throw new ValidationError('Die Datei ist keine Krankenbuch-Sicherung.');
  }
  if (typeof data.version === 'number' && data.version > BACKUP_VERSION) {
    throw new ValidationError(
      'Die Sicherung stammt aus einer neueren Version von Krankenbuch. Bitte aktualisiere die App.',
    );
  }
  assertBackup(data.version === BACKUP_VERSION, isTimestamp(data.exportedAt));
  const exportedAt = data.exportedAt as string;
  const latestDate = addDays(localIsoDate(new Date(exportedAt)), 1);
  const persons = parsePersons(data.persons, latestDate);
  const medications = parseMedications(data.medications);
  const symptoms = parseSymptoms(data.symptoms);
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt,
    settings: parseSettings(data.settings, persons),
    persons,
    medications,
    symptoms,
    entries: parseEntries(data.entries, { persons, medications, symptoms }, latestDate),
  };
}

function corruptBackup(): ValidationError {
  return new ValidationError('Die Sicherung ist beschädigt oder unvollständig.');
}

/** Throws a corrupt-backup error unless every condition holds. */
function assertBackup(...conditions: boolean[]): void {
  if (!conditions.every(Boolean)) throw corruptBackup();
}

/** A last selected person the backup doesn't contain is left out, like a deleted one. */
function parseSettings(data: unknown, persons: Person[]): Settings {
  assertBackup(isRecord(data));
  const { themePreference, lastPersonId } = data as Record<string, unknown>;
  assertBackup(
    isOneOf(THEME_PREFERENCES, themePreference),
    lastPersonId === undefined || typeof lastPersonId === 'string',
  );
  const lastPersonExists = persons.some((p) => p.id === lastPersonId);
  return {
    themePreference: themePreference as ThemePreference,
    ...(lastPersonExists && { lastPersonId: lastPersonId as string }),
  };
}

/**
 * The records of one table: each checked and rebuilt by `read` from its
 * fields, with an id and timestamps (ADR 0001), and no two with the same id.
 */
function parseRecords<T extends { id: string }>(
  data: unknown,
  read: (fields: Record<string, unknown>) => Omit<T, 'id' | 'createdAt' | 'updatedAt'>,
): T[] {
  assertBackup(Array.isArray(data));
  const records = (data as unknown[]).map((item) => {
    assertBackup(isRecord(item));
    const fields = item as Record<string, unknown>;
    const { id, createdAt, updatedAt } = fields;
    assertBackup(typeof id === 'string' && id !== '', isTimestamp(createdAt), isTimestamp(updatedAt));
    return { id, createdAt, updatedAt, ...read(fields) } as unknown as T;
  });
  assertBackup(isUnique(records.map((r) => r.id)));
  return records;
}

/** A valid name, trimmed; uniqueness is checked per table. */
function parseName(name: unknown): string {
  assertBackup(typeof name === 'string');
  const trimmed = (name as string).trim();
  assertBackup(nameError(trimmed) === undefined);
  return trimmed;
}

function assertUniqueNames(items: { name: string }[]): void {
  assertBackup(isUnique(items.map((item) => nameKey(item.name))));
}

/** Dates are `YYYY-MM-DD`, so later dates compare as greater strings. */
function isDateUpTo(value: unknown, latestDate: string): value is string {
  return typeof value === 'string' && isIsoDate(value) && value <= latestDate;
}

function parsePersons(data: unknown, latestDate: string): Person[] {
  const persons = parseRecords<Person>(data, ({ name, color, birthDate }) => {
    assertBackup(
      isOneOf(PERSON_COLORS, color),
      birthDate === undefined || isDateUpTo(birthDate, latestDate),
    );
    return {
      name: parseName(name),
      color: color as PersonColor,
      ...(birthDate !== undefined && { birthDate: birthDate as string }),
    };
  });
  assertUniqueNames(persons);
  return persons;
}

function parseMedications(data: unknown): Medication[] {
  const medications = parseRecords<Medication>(
    data,
    ({ name, unit, minIntervalHours, archived }) => {
      assertBackup(
        isOneOf(UNITS, unit),
        minIntervalHours === undefined ||
          (isNumber(minIntervalHours) && minIntervalError(minIntervalHours) === undefined),
        typeof archived === 'boolean',
      );
      return {
        name: parseName(name),
        unit: unit as Unit,
        ...(minIntervalHours !== undefined && { minIntervalHours: minIntervalHours as number }),
        archived: archived as boolean,
      };
    },
  );
  assertUniqueNames(medications);
  return medications;
}

function parseSymptoms(data: unknown): Symptom[] {
  const symptoms = parseRecords<Symptom>(data, ({ name, archived }) => {
    assertBackup(typeof archived === 'boolean');
    return { name: parseName(name), archived: archived as boolean };
  });
  assertUniqueNames(symptoms);
  return symptoms;
}

/** The backup's entries, each of one of the backup's persons and catalog items. */
function parseEntries(
  data: unknown,
  { persons, medications, symptoms }: Pick<BackupData, 'persons' | 'medications' | 'symptoms'>,
  latestDate: string,
): Entry[] {
  const personIds = new Set(persons.map((p) => p.id));
  const medicationIds = new Set(medications.map((m) => m.id));
  const symptomIds = new Set(symptoms.map((s) => s.id));
  return parseRecords<Entry>(data, (e) => {
    const dose = e.dose === undefined ? undefined : parseDose(e.dose, medicationIds);
    assertBackup(
      typeof e.personId === 'string' && personIds.has(e.personId),
      isDateUpTo(e.date, latestDate),
      e.time === null || typeof e.time === 'string',
      Array.isArray(e.symptomIds),
      e.temperatureC === undefined || isNumber(e.temperatureC),
      e.note === undefined || typeof e.note === 'string',
    );
    const entrySymptomIds = e.symptomIds as unknown[];
    assertBackup(
      entrySymptomIds.every((id) => typeof id === 'string' && symptomIds.has(id)),
      isUnique(entrySymptomIds),
    );
    const temperatureC =
      e.temperatureC === undefined ? undefined : roundTemperature(e.temperatureC as number);
    const values = {
      date: e.date as string,
      time: e.time as string | null,
      ...(dose && { dose }),
      ...(temperatureC !== undefined && { temperatureC }),
    };
    assertBackup(
      entryValuesError({ ...values, symptomCount: entrySymptomIds.length }) === undefined,
    );
    return {
      personId: e.personId as string,
      ...values,
      symptomIds: entrySymptomIds as string[],
      ...noteField(e.note as string | undefined),
    };
  });
}

function parseDose(data: unknown, medicationIds: Set<string>): Entry['dose'] {
  assertBackup(isRecord(data));
  const { medicationId, amount } = data as Record<string, unknown>;
  assertBackup(
    typeof medicationId === 'string' && medicationIds.has(medicationId),
    amount === undefined || isNumber(amount),
  );
  return {
    medicationId: medicationId as string,
    ...(amount !== undefined && { amount: amount as number }),
  };
}

function isOneOf<T>(values: readonly T[], value: unknown): value is T {
  return (values as readonly unknown[]).includes(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** An ISO 8601 timestamp as written by `Date.toISOString`. */
function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) && value.includes('T');
}

function isUnique(values: unknown[]): boolean {
  return new Set(values).size === values.length;
}
