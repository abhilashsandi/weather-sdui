/** One place in a screen's state. */
export interface StateRow {
  path: string;
  /** What is there: a value, or how many items or fields. */
  shown: string;
  value: unknown;
  /** Whether it is a plain value, with nothing below it. */
  leaf: boolean;
}

/** Every path in a value, such as /weather/temperature, depth first, with a short view of what is there. */
export function rowsOf(value: unknown, path = '', out: StateRow[] = []): StateRow[] {
  if (Array.isArray(value)) {
    if (path) out.push({ path, shown: `a list of ${value.length}`, value, leaf: false });
    value.forEach((item, index) => rowsOf(item, `${path}/${index}`, out));
  } else if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    if (path) out.push({ path, shown: `${keys.length} ${keys.length === 1 ? 'field' : 'fields'}`, value, leaf: false });
    for (const key of keys) rowsOf((value as Record<string, unknown>)[key], `${path}/${key}`, out);
  } else {
    out.push({ path, shown: JSON.stringify(value) ?? 'null', value, leaf: true });
  }
  return out;
}
