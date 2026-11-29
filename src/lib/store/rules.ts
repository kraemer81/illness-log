/**
 * Domain rules shared by the store and the backup check: the default settings,
 * the seed catalog, and what makes a value valid.
 */
import type { MedicationRef, NewEntry, Settings, SymptomRef } from './store';

/**
 * A rejected store operation. The message is German and meant to be shown to
 * the user as-is.
 */
export class ValidationError extends Error {
  override name = 'ValidationError';
}

export const THEME_PREFERENCES = ['system', 'light', 'dark'] as const;

export type ThemePreference = (typeof THEME_PREFERENCES)[number];

/** Units a medication's dose amount can be given in; see GLOSSARY.md. */
export const UNITS = ['mg', 'ml', 'spray', 'drop', 'piece'] as const;

export type Unit = (typeof UNITS)[number];

/** The German names of the units, in singular and plural. */
export const UNIT_LABELS: Record<Unit, { one: string; other: string }> = {
  mg: { one: 'mg', other: 'mg' },
  ml: { one: 'ml', other: 'ml' },
  spray: { one: 'Sprühstoß', other: 'Sprühstöße' },
  drop: { one: 'Tropfen', other: 'Tropfen' },
  piece: { one: 'Stück', other: 'Stück' },
};

/** True for a real calendar date written as `YYYY-MM-DD`. */
export function isIsoDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

/** True for a real local time written as `HH:mm` (ADR 0002). */
export function isLocalTime(text: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(text);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The local calendar date of `date` as `YYYY-MM-DD` (ADR 0002). */
export function localIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The calendar date `days` days after `date` (both `YYYY-MM-DD`); negative goes back. */
export function addDays(date: string, days: number): string {
  const shifted = new Date(`${date}T00:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

/** The local time of `date` as `HH:mm` (ADR 0002). */
export function localTime(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The local moment of a `YYYY-MM-DD` date and an `HH:mm` time (ADR 0002). */
export function localMoment(date: string, time: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(year!, month! - 1, day!, hours, minutes);
}

/** Plausible body temperatures in °C; anything outside is taken for a typo. */
export const MIN_TEMPERATURE_C = 34;
export const MAX_TEMPERATURE_C = 43;

/** A temperature as stored: rounded to one decimal. */
export function roundTemperature(temperatureC: number): number {
  return Math.round(temperatureC * 10) / 10;
}

/** A number with a decimal comma and exactly one decimal, e.g. "38,0", "39,7". */
export function formatOneDecimal(value: number): string {
  return value.toFixed(1).replace('.', ',');
}

/** The values of an entry checked alike when logging and when reading a backup. */
export interface EntryValues {
  date: string;
  time: string | null;
  dose?: { amount?: number };
  symptomCount: number;
  /** Already rounded to one decimal. */
  temperatureC?: number;
}

/**
 * Why an entry's values can't be stored, as a German message, or `undefined`
 * if they are valid (ADR 0002, 0004). Whether the entry lies in the future is
 * checked separately, as that depends on the clock.
 */
export function entryValuesError(entry: EntryValues): string | undefined {
  if (!entry.dose && entry.symptomCount === 0 && entry.temperatureC === undefined) {
    return 'Bitte erfasse eine Gabe, ein Symptom oder eine Temperatur.';
  }
  if (!isIsoDate(entry.date)) return 'Bitte gib ein gültiges Datum ein.';
  if (entry.time !== null && !isLocalTime(entry.time)) return 'Bitte gib eine gültige Uhrzeit ein.';
  const amount = entry.dose?.amount;
  if (amount !== undefined && !(amount > 0 && Number.isFinite(amount))) {
    return 'Die Menge muss größer als 0 sein.';
  }
  const { temperatureC } = entry;
  if (
    temperatureC !== undefined &&
    !(temperatureC >= MIN_TEMPERATURE_C && temperatureC <= MAX_TEMPERATURE_C)
  ) {
    return `Die Temperatur muss zwischen ${formatOneDecimal(MIN_TEMPERATURE_C)} und ${formatOneDecimal(MAX_TEMPERATURE_C)} °C liegen.`;
  }
  return undefined;
}

/** A note as stored: trimmed, and left out if blank. */
export function noteField(note: string | undefined): { note?: string } {
  const trimmed = note?.trim();
  return trimmed ? { note: trimmed } : {};
}

/**
 * Normalises an entry's own fields and rejects values the user has to correct
 * (ADR 0002, 0004), a date or time later than `now` included. References to
 * persons and catalog items are checked separately, as they need the database.
 */
export function normalizeEntry(entry: NewEntry, now: Date): NewEntry {
  const temperatureC =
    entry.temperatureC === undefined ? undefined : roundTemperature(entry.temperatureC);
  const error = entryValuesError({ ...entry, symptomCount: entry.symptoms.length, temperatureC });
  if (error) throw new ValidationError(error);
  if (entry.date > localIsoDate(now)) {
    throw new ValidationError('Das Datum darf nicht in der Zukunft liegen.');
  }
  if (entry.time !== null && localMoment(entry.date, entry.time) > now) {
    throw new ValidationError('Der Zeitpunkt darf nicht in der Zukunft liegen.');
  }
  const amount = entry.dose?.amount;
  return {
    personId: entry.personId,
    date: entry.date,
    time: entry.time,
    ...(entry.dose && {
      dose: {
        medication: normalizeMedicationRef(entry.dose.medication),
        ...(amount !== undefined && { amount }),
      },
    }),
    symptoms: entry.symptoms.map(normalizeSymptomRef),
    ...(temperatureC !== undefined && { temperatureC }),
    ...noteField(entry.note),
  };
}

function normalizeMedicationRef(ref: MedicationRef): MedicationRef {
  if ('id' in ref) return { id: ref.id };
  if (!UNITS.includes(ref.unit)) {
    throw new ValidationError('Bitte wähle eine Einheit für das neue Medikament.');
  }
  return { name: validName(ref.name), unit: ref.unit };
}

function normalizeSymptomRef(ref: SymptomRef): SymptomRef {
  if ('id' in ref) return { id: ref.id };
  return { name: validName(ref.name) };
}

/**
 * The trimmed name of a person or catalog item, or a German ValidationError;
 * uniqueness is up to the store.
 */
export function validName(name: string): string {
  const trimmed = name.trim();
  const error = nameError(trimmed);
  if (error) throw new ValidationError(error);
  return trimmed;
}

/** Longest minimum interval of a medication, in hours. */
export const MAX_MIN_INTERVAL_HOURS = 72;

/**
 * Why a minimum interval in hours can't be used, as a German message, or
 * `undefined` if it is valid. The upper bound only catches typos; it is no
 * medical limit (ADR 0005).
 */
export function minIntervalError(hours: number): string | undefined {
  if (!(hours > 0 && hours <= MAX_MIN_INTERVAL_HOURS)) {
    return `Der Mindestabstand muss größer als 0 und höchstens ${MAX_MIN_INTERVAL_HOURS} Stunden sein.`;
  }
  return undefined;
}

/** Longest name of a person, medication or symptom, after trimming. */
export const MAX_NAME_LENGTH = 60;

/**
 * Why a trimmed name of a person or catalog item can't be used, as a German
 * message, or `undefined` if it is valid. Uniqueness is checked separately.
 */
export function nameError(name: string): string | undefined {
  if (name === '') return 'Bitte gib einen Namen ein.';
  if (name.length > MAX_NAME_LENGTH) {
    return `Der Name darf höchstens ${MAX_NAME_LENGTH} Zeichen lang sein.`;
  }
  return undefined;
}

/** Names of persons and of catalog items of one kind are unique regardless of case. */
export function nameKey(name: string): string {
  return name.toLocaleLowerCase('de');
}

/** The catalog items still offered when logging: all but the archived ones. */
export function offered<T extends { archived: boolean }>(items: T[]): T[] {
  return items.filter((item) => !item.archived);
}

/**
 * The fixed palette persons are colored from, as keys; the UI maps each key to
 * a color that works in light and dark mode.
 */
export const PERSON_COLORS = [
  'red',
  'orange',
  'yellow',
  'green',
  'teal',
  'blue',
  'purple',
  'pink',
] as const;

export type PersonColor = (typeof PERSON_COLORS)[number];

/** The settings of a fresh install. */
export const DEFAULT_SETTINGS: Settings = {
  themePreference: 'system',
};

/**
 * The catalog of a fresh install (ADR 0003). Deliberately without minimum
 * intervals: the app never suggests medical limits (ADR 0005).
 */
export const SEED_MEDICATIONS: readonly { name: string; unit: Unit }[] = [
  { name: 'Ibuprofen', unit: 'mg' },
  { name: 'Paracetamol', unit: 'mg' },
];

export const SEED_SYMPTOMS: readonly string[] = [
  'Fieber',
  'Kopfschmerzen',
  'Bauchweh',
  'Übelkeit',
  'Erbrechen',
  'Durchfall',
  'Schwindel',
  'Husten',
  'Schnupfen',
  'Halsschmerzen',
  'Ohrenschmerzen',
  'Ausschlag',
];
