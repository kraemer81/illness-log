import { describe, expect, it } from 'vitest';
import { formatAge } from './format';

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
