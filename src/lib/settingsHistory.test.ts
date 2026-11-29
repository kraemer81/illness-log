import { describe, expect, it, vi } from 'vitest';
import { leaveSubpageEntry, subpageEntry, subpageOf } from './settingsHistory';

/** A browser history whose current entry has `state`. */
function historyAt(state: unknown) {
  return { state, back: vi.fn() };
}

describe('subpage history entries', () => {
  it('name the subpage they were made for', () => {
    expect(subpageOf(subpageEntry('symptoms'))).toBe('symptoms');
  });

  it.each([null, {}, { other: 'medications' }, 'medications'])(
    'are not read from the state %j',
    (state) => {
      expect(subpageOf(state)).toBeUndefined();
    },
  );
});

describe('leaveSubpageEntry', () => {
  it('goes back from a subpage entry, e.g. one left over by a reload', () => {
    const history = historyAt(subpageEntry('medications'));

    leaveSubpageEntry(history);

    expect(history.back).toHaveBeenCalledOnce();
  });

  it.each([null, { other: 'medications' }])('leaves the entry with state %j alone', (state) => {
    const history = historyAt(state);

    leaveSubpageEntry(history);

    expect(history.back).not.toHaveBeenCalled();
  });
});
