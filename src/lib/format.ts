/** German formatting of values for display. */

import { roundTemperature, type Unit } from './store/store';

/**
 * The age on `today` of someone born on `birthDate` (both `YYYY-MM-DD`):
 * full years, or full months below one year, e.g. "7 Jahre", "9 Monate".
 */
export function formatAge(birthDate: string, today: string): string {
  const [birthYear, birthMonth, birthDay] = birthDate.split('-').map(Number);
  const [year, month, day] = today.split('-').map(Number);
  const months = (year! - birthYear!) * 12 + (month! - birthMonth!) - (day! < birthDay! ? 1 : 0);
  const years = Math.floor(months / 12);
  if (years >= 1) return years === 1 ? '1 Jahr' : `${years} Jahre`;
  if (months >= 1) return months === 1 ? '1 Monat' : `${months} Monate`;
  return 'unter 1 Monat';
}

const UNIT_LABELS: Record<Unit, { one: string; other: string }> = {
  mg: { one: 'mg', other: 'mg' },
  ml: { one: 'ml', other: 'ml' },
  spray: { one: 'Sprühstoß', other: 'Sprühstöße' },
  drop: { one: 'Tropfen', other: 'Tropfen' },
  piece: { one: 'Stück', other: 'Stück' },
};

/** The German name of a unit, e.g. as the suffix of an amount field. */
export function formatUnit(unit: Unit): string {
  return UNIT_LABELS[unit].one;
}

/** A number with a decimal comma and at most two decimals, e.g. "2,5". */
export function formatDecimal(value: number): string {
  return value.toLocaleString('de-DE', { maximumFractionDigits: 2, useGrouping: false });
}

/** An amount with its unit, e.g. "150 mg", "2,5 ml", "2 Sprühstöße". */
export function formatAmount(amount: number, unit: Unit): string {
  const { one, other } = UNIT_LABELS[unit];
  return `${formatDecimal(amount)} ${amount === 1 ? one : other}`;
}

/** A body temperature with exactly one decimal, e.g. "39,7 °C", "38,0 °C". */
export function formatTemperature(temperatureC: number): string {
  return `${roundTemperature(temperatureC).toFixed(1).replace('.', ',')} °C`;
}

/**
 * A typed non-negative decimal number with a comma or a point, e.g. "39,7" or
 * "2.5"; `undefined` for anything else, a blank text included.
 */
export function parseDecimal(text: string): number | undefined {
  const trimmed = text.trim();
  if (!/^\d+([.,]\d+)?$/.test(trimmed)) return undefined;
  return Number(trimmed.replace(',', '.'));
}

const WEEKDAYS = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'];

/** The heading of a day in the history, e.g. "Sa., 28.11.2026" for `2026-11-28`. */
export function formatDayHeading(date: string): string {
  const [year, month, day] = date.split('-');
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return `${WEEKDAYS[weekday]}, ${day}.${month}.${year}`;
}
