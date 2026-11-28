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
