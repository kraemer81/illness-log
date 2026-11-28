/** German formatting of values for display. */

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
