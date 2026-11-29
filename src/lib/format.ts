/** German formatting of values for display. */

import {
  addDays,
  formatOneDecimal,
  roundTemperature,
  UNIT_LABELS,
  type LocalDateTime,
  type Unit,
} from './store/store';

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

/** The German name of a unit, e.g. as the suffix of an amount field. */
export function formatUnit(unit: Unit): string {
  return UNIT_LABELS[unit].one;
}

/** A number with a decimal comma and at most two decimals, e.g. "2,5". */
export function formatDecimal(value: number): string {
  return value.toLocaleString('de-DE', { maximumFractionDigits: 2, useGrouping: false });
}

/**
 * A number as it is typed into a field: decimal comma, every decimal kept,
 * e.g. "2,5" or "0,125".
 */
export function formatDecimalInput(value: number): string {
  return String(value).replace('.', ',');
}

/** An amount with its unit, e.g. "150 mg", "2,5 ml", "2 Sprühstöße". */
export function formatAmount(amount: number, unit: Unit): string {
  const { one, other } = UNIT_LABELS[unit];
  return `${formatDecimal(amount)} ${amount === 1 ? one : other}`;
}

/** A body temperature with exactly one decimal, e.g. "39,7 °C", "38,0 °C". */
export function formatTemperature(temperatureC: number): string {
  return `${formatOneDecimal(roundTemperature(temperatureC))} °C`;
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

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

/** The parts of a `YYYY-MM-DD` date as shown, e.g. weekday "Sa", day "28", month "11". */
function dateParts(date: string) {
  const [year, month, day] = date.split('-');
  const weekday = WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]!;
  return { year, month, day, weekday };
}

/** "heute" or "gestern" for `date` seen on `today` (both `YYYY-MM-DD`), else `undefined`. */
function todayOrYesterday(date: string, today: string): string | undefined {
  if (date === today) return 'heute';
  if (date === addDays(today, -1)) return 'gestern';
  return undefined;
}

/** The heading of a day in the history, e.g. "Sa., 28.11.2026" for `2026-11-28`. */
export function formatDayHeading(date: string): string {
  const { year, month, day, weekday } = dateParts(date);
  return `${weekday}., ${day}.${month}.${year}`;
}

/** The time since a dose, e.g. "vor 25 min", "vor 3 h 20 min", "vor 2 h". */
export function formatElapsed(minutes: number): string {
  if (minutes < 1) return 'gerade eben';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `vor ${rest} min`;
  return rest === 0 ? `vor ${hours} h` : `vor ${hours} h ${rest} min`;
}

/** "heute" or "gestern" for `date` seen on `today` (both `YYYY-MM-DD`), else its day heading. */
export function formatRelativeDay(date: string, today: string): string {
  return todayOrYesterday(date, today) ?? formatDayHeading(date);
}

/** The time of an entry, or "ganztags" for an untimed one. */
export function formatEntryTime(time: string | null): string {
  return time ?? 'ganztags';
}

/**
 * When an entry was, seen on `today` (both `YYYY-MM-DD`): "heute" or "gestern",
 * else a short weekday with day and month, followed by the time or "ganztags",
 * e.g. "heute 14:30", "gestern ganztags", "Mo 23.11. 08:10".
 */
export function formatEntryDateTime(date: string, time: string | null, today: string): string {
  const { month, day, weekday } = dateParts(date);
  return `${todayOrYesterday(date, today) ?? `${weekday} ${day}.${month}.`} ${formatEntryTime(time)}`;
}

/**
 * When the next dose is possible, seen on `today`, e.g. "frühestens ab 18:30",
 * "frühestens ab morgen 02:30", "frühestens ab Mo., 30.11.2026 08:00".
 */
export function formatEarliestNext(next: LocalDateTime, today: string): string {
  if (next.date === today) return `frühestens ab ${next.time}`;
  if (next.date === addDays(today, 1)) return `frühestens ab morgen ${next.time}`;
  return `frühestens ab ${formatDayHeading(next.date)} ${next.time}`;
}

/** A number of hours with a decimal comma, e.g. "6 h", "4,5 h". */
export function formatHours(hours: number): string {
  return `${formatDecimal(hours)} h`;
}

/** A count with its noun, singular for exactly 1, e.g. "1 Person", "3 Personen". */
export function formatCount(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** What a backup holds, e.g. "3 Personen und 120 Einträge", "1 Person und 1 Eintrag". */
export function formatBackupContents(persons: number, entries: number): string {
  const personCount = formatCount(persons, 'Person', 'Personen');
  const entryCount = formatCount(entries, 'Eintrag', 'Einträge');
  return `${personCount} und ${entryCount}`;
}

/**
 * The message after restoring a backup,
 * e.g. "Sicherung wiederhergestellt: 3 Personen und 120 Einträge."
 */
export function formatRestoreSuccess(persons: number, entries: number): string {
  return `Sicherung wiederhergestellt: ${formatBackupContents(persons, entries)}.`;
}
