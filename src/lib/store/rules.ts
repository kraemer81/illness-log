/**
 * Domain rules shared by the store and the backup check: the default settings,
 * the seed catalog, and what makes a value valid.
 */
import type { Settings } from './store';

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

/** True for a real calendar date written as `YYYY-MM-DD`. */
export function isIsoDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

/** The local calendar date of `date` as `YYYY-MM-DD` (ADR 0002). */
export function localIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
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
