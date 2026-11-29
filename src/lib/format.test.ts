import { describe, expect, it } from 'vitest';
import {
  formatAge,
  formatAmount,
  formatCount,
  formatDayHeading,
  formatDecimalInput,
  formatEarliestNext,
  formatEntryDateTime,
  formatEntryTime,
  formatElapsed,
  formatHours,
  formatRelativeDay,
  formatBackupContents,
  formatRestoreSuccess,
  formatTemperature,
  formatUnit,
  parseDecimal,
} from './format';
import type { Unit } from './store/store';

describe('formatAge', () => {
  it.each([
    ['2026-11-20', '2026-11-28', 'unter 1 Monat'],
    ['2026-10-28', '2026-11-28', '1 Monat'],
    ['2026-01-29', '2026-11-28', '9 Monate'],
    ['2025-11-29', '2026-11-28', '11 Monate'],
    ['2025-11-28', '2026-11-28', '1 Jahr'],
    ['2019-05-02', '2026-11-28', '7 Jahre'],
    ['2019-11-29', '2026-11-28', '6 Jahre'],
    ['2020-02-29', '2027-02-28', '6 Jahre'],
    ['2020-02-29', '2027-03-01', '7 Jahre'],
  ])('is %s → %s: %s', (birthDate, today, expected) => {
    expect(formatAge(birthDate, today)).toBe(expected);
  });
});

describe('formatUnit', () => {
  it.each<[Unit, string]>([
    ['mg', 'mg'],
    ['ml', 'ml'],
    ['spray', 'Sprühstoß'],
    ['drop', 'Tropfen'],
    ['piece', 'Stück'],
  ])('shows %s as %s', (unit, expected) => {
    expect(formatUnit(unit)).toBe(expected);
  });
});

describe('formatAmount', () => {
  it.each<[number, Unit, string]>([
    [150, 'mg', '150 mg'],
    [1000, 'mg', '1000 mg'],
    [2.5, 'ml', '2,5 ml'],
    [0.25, 'ml', '0,25 ml'],
    [1, 'spray', '1 Sprühstoß'],
    [2, 'spray', '2 Sprühstöße'],
    [3, 'drop', '3 Tropfen'],
    [1, 'piece', '1 Stück'],
    [0.5, 'piece', '0,5 Stück'],
  ])('shows %d %s as %s', (amount, unit, expected) => {
    expect(formatAmount(amount, unit)).toBe(expected);
  });
});

describe('formatDecimalInput', () => {
  it.each([
    [150, '150'],
    [2.5, '2,5'],
    [0.125, '0,125'],
  ])('writes %d as %s', (value, expected) => {
    expect(formatDecimalInput(value)).toBe(expected);
  });
});

describe('formatTemperature', () => {
  it.each([
    [39.7, '39,7 °C'],
    [38, '38,0 °C'],
    [36.55, '36,6 °C'],
  ])('shows %d as %s', (temperatureC, expected) => {
    expect(formatTemperature(temperatureC)).toBe(expected);
  });
});

describe('parseDecimal', () => {
  it.each([
    ['39,7', 39.7],
    ['39.7', 39.7],
    [' 40 ', 40],
    ['2,50', 2.5],
    ['0,25', 0.25],
    ['', undefined],
    ['   ', undefined],
    ['abc', undefined],
    ['39,7 °C', undefined],
    ['39,7,1', undefined],
    [',5', undefined],
    ['-1', undefined],
    ['1e3', undefined],
  ])('reads %j as %d', (text, expected) => {
    expect(parseDecimal(text)).toBe(expected);
  });
});

describe('formatDayHeading', () => {
  it.each([
    ['2026-11-28', 'Sa., 28.11.2026'],
    ['2026-11-29', 'So., 29.11.2026'],
    ['2026-11-30', 'Mo., 30.11.2026'],
    ['2027-01-01', 'Fr., 01.01.2027'],
  ])('shows %s as %s', (date, expected) => {
    expect(formatDayHeading(date)).toBe(expected);
  });
});

describe('formatElapsed', () => {
  it.each([
    [0, 'gerade eben'],
    [1, 'vor 1 min'],
    [25, 'vor 25 min'],
    [59, 'vor 59 min'],
    [60, 'vor 1 h'],
    [61, 'vor 1 h 1 min'],
    [200, 'vor 3 h 20 min'],
    [1440, 'vor 24 h'],
  ])('shows %d minutes as %s', (minutes, expected) => {
    expect(formatElapsed(minutes)).toBe(expected);
  });
});

describe('formatRelativeDay', () => {
  it.each([
    ['2026-11-28', '2026-11-28', 'heute'],
    ['2026-11-27', '2026-11-28', 'gestern'],
    ['2026-02-28', '2026-03-01', 'gestern'],
    ['2026-12-31', '2027-01-01', 'gestern'],
    ['2026-11-26', '2026-11-28', 'Do., 26.11.2026'],
  ])('shows %s on %s as %s', (date, today, expected) => {
    expect(formatRelativeDay(date, today)).toBe(expected);
  });
});

describe('formatEarliestNext', () => {
  it.each([
    ['2026-11-28', '18:30', '2026-11-28', 'frühestens ab 18:30'],
    ['2026-11-29', '02:30', '2026-11-28', 'frühestens ab morgen 02:30'],
    ['2027-01-01', '00:00', '2026-12-31', 'frühestens ab morgen 00:00'],
    ['2026-11-30', '08:00', '2026-11-28', 'frühestens ab Mo., 30.11.2026 08:00'],
    ['2026-12-01', '22:15', '2026-11-28', 'frühestens ab Di., 01.12.2026 22:15'],
  ])('shows %s %s on %s as %s', (date, time, today, expected) => {
    expect(formatEarliestNext({ date, time }, today)).toBe(expected);
  });
});

describe('formatEntryTime', () => {
  it.each<[string | null, string]>([
    ['14:30', '14:30'],
    [null, 'ganztags'],
  ])('shows %s as %s', (time, expected) => {
    expect(formatEntryTime(time)).toBe(expected);
  });
});

describe('formatEntryDateTime', () => {
  it.each<[string, string | null, string, string]>([
    ['2026-11-28', '14:30', '2026-11-28', 'heute 14:30'],
    ['2026-11-28', null, '2026-11-28', 'heute ganztags'],
    ['2026-11-27', null, '2026-11-28', 'gestern ganztags'],
    ['2026-12-31', '23:05', '2027-01-01', 'gestern 23:05'],
    ['2026-11-23', '08:10', '2026-11-28', 'Mo 23.11. 08:10'],
    ['2026-11-26', null, '2026-11-28', 'Do 26.11. ganztags'],
    ['2026-01-01', '09:00', '2026-11-28', 'Do 01.01. 09:00'],
  ])('shows %s %s on %s as %s', (date, time, today, expected) => {
    expect(formatEntryDateTime(date, time, today)).toBe(expected);
  });
});

describe('formatHours', () => {
  it.each([
    [6, '6 h'],
    [4.5, '4,5 h'],
    [0.25, '0,25 h'],
    [72, '72 h'],
  ])('shows %d as %s', (hours, expected) => {
    expect(formatHours(hours)).toBe(expected);
  });
});

describe('formatCount', () => {
  it.each<[number, string, string, string]>([
    [14, 'Medikament', 'Medikamente', '14 Medikamente'],
    [1, 'Medikament', 'Medikamente', '1 Medikament'],
    [1, 'Symptom', 'Symptome', '1 Symptom'],
    [0, 'Symptom', 'Symptome', '0 Symptome'],
  ])('counts %d as %s/%s: %s', (count, one, other, expected) => {
    expect(formatCount(count, one, other)).toBe(expected);
  });
});

describe('formatBackupContents', () => {
  it.each([
    [3, 120, '3 Personen und 120 Einträge'],
    [1, 1, '1 Person und 1 Eintrag'],
    [0, 0, '0 Personen und 0 Einträge'],
  ])('describes %d persons and %d entries as %s', (persons, entries, expected) => {
    expect(formatBackupContents(persons, entries)).toBe(expected);
  });
});

describe('formatRestoreSuccess', () => {
  it('names the restored backup and what it held', () => {
    expect(formatRestoreSuccess(1, 120)).toBe(
      'Sicherung wiederhergestellt: 1 Person und 120 Einträge.',
    );
  });
});
