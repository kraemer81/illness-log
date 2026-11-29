/**
 * The person Erfassen logs for: the one chosen on the tab, else the only
 * person if there is exactly one, else nobody. A chosen person who no longer
 * exists is ignored.
 */
export function selectedPersonId(
  persons: readonly { id: string }[],
  chosenId: string | undefined,
): string | undefined {
  if (chosenId && persons.some((p) => p.id === chosenId)) return chosenId;
  return persons.length === 1 ? persons[0]!.id : undefined;
}
