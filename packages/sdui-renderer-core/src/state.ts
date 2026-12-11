type State = Record<string, unknown>;

/**
 * What to write to a state store so it holds `next` instead of `previous`: one JSON Pointer per
 * top-level key, with undefined for a key that is gone. Updating the store, instead of drawing the
 * screen again from nothing, keeps the person's focus and place.
 */
export function stateUpdates(previous: State, next: State): State {
  const pointer = (key: string) => `/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`;
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
  return Object.fromEntries([...keys].map((key) => [pointer(key), Object.hasOwn(next, key) ? next[key] : undefined]));
}
