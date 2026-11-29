import { describe, expect, it } from 'vitest';
import { selectedPersonId } from './selectedPerson';

const mia = { id: 'mia' };
const ben = { id: 'ben' };

describe('selectedPersonId', () => {
  it('is the chosen person', () => {
    expect(selectedPersonId([mia, ben], 'ben')).toBe('ben');
  });

  it('is the only person when none is chosen', () => {
    expect(selectedPersonId([mia], undefined)).toBe('mia');
  });

  it('is nobody when none is chosen among several persons', () => {
    expect(selectedPersonId([mia, ben], undefined)).toBeUndefined();
  });

  it('ignores a chosen person who no longer exists', () => {
    expect(selectedPersonId([mia, ben], 'gone')).toBeUndefined();
    expect(selectedPersonId([mia], 'gone')).toBe('mia');
  });
});
