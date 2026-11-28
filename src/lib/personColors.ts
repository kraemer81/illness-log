import type { PersonColor } from './store/store';

/** German names of the palette colors, e.g. for screen readers. */
export const PERSON_COLOR_LABELS: Record<PersonColor, string> = {
  red: 'Rot',
  orange: 'Orange',
  yellow: 'Gelb',
  green: 'Grün',
  teal: 'Türkis',
  blue: 'Blau',
  purple: 'Lila',
  pink: 'Pink',
};

/** The CSS color of a palette key; the tokens in app.css adapt to light and dark mode. */
export function personColorCss(color: PersonColor): string {
  return `var(--color-person-${color})`;
}
