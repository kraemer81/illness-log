/*
 * An open Einstellungen subpage has its own browser history entry, so the
 * system back gesture returns to the main page instead of closing the app.
 */

export type SettingsSubpage = 'medications' | 'symptoms';

const KEY = 'settingsSubpage';

/** The history state of an open subpage, for `history.pushState`. */
export function subpageEntry(page: SettingsSubpage): Record<typeof KEY, SettingsSubpage> {
  return { [KEY]: page };
}

/** The subpage of a history state made by `subpageEntry`, else `undefined`. */
export function subpageOf(state: unknown): SettingsSubpage | undefined {
  if (typeof state !== 'object' || state === null || !(KEY in state)) return undefined;
  return (state as Record<typeof KEY, SettingsSubpage>)[KEY];
}

/**
 * Goes back if the current history entry is a subpage's, e.g. when leaving
 * Einstellungen, or at startup after a reload on a subpage: the app starts on
 * its main state, so the leftover entry would make a later system back seem
 * to do nothing.
 */
export function leaveSubpageEntry(
  browserHistory: Pick<History, 'state' | 'back'> = history,
): void {
  if (subpageOf(browserHistory.state) !== undefined) browserHistory.back();
}
