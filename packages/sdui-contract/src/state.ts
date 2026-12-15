import { z } from 'zod';

const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);

/** A place in the screen's `state`, as a JSON Pointer such as `/form/city`. Plain names only. */
export const StatePath = z
  .string()
  .regex(/^(\/[A-Za-z0-9_-]+)+$/, 'must look like /form/field')
  .refine((path) => !path.split('/').some((part) => FORBIDDEN.has(part)), 'must not name a prototype property');

/** json-render reads the value at the path: `{ "$state": "/form/city" }`. */
export const StateRef = z.strictObject({ $state: StatePath });

/** json-render reads the value and lets a text field write it: `{ "$bindState": "/form/city" }`. */
export const BindStateRef = z.strictObject({ $bindState: StatePath });

/** Text that is fixed, or read from state when the screen is drawn: `{ "$state": "/weather/temp" }`. */
export const textOrState = (text: z.ZodString) => z.union([text, StateRef]);

const Scalar = z.union([z.string(), z.number(), z.boolean()]);

/**
 * When an element shows, in json-render's syntax. Only the simple forms: truthy, `not`, `eq`
 * and `neq` on one state path.
 */
export const VisibleCondition = z.union([
  z.boolean(),
  z.strictObject({ $state: StatePath, not: z.literal(true).optional() }),
  z.strictObject({ $state: StatePath, eq: Scalar }),
  z.strictObject({ $state: StatePath, neq: Scalar }),
]);

/**
 * Every state path a layout reads or writes: `$state` and `$bindState` anywhere in its elements,
 * including `visible` conditions and action variables. Sorted, without repeats.
 */
export function statePathsIn(spec: { elements: Record<string, unknown> }): string[] {
  const found = new Set<string>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== 'object') return;
    for (const [key, inner] of Object.entries(value)) {
      if ((key === '$state' || key === '$bindState') && typeof inner === 'string') found.add(inner);
      else walk(inner);
    }
  };
  walk(spec.elements);
  return [...found].sort();
}

/**
 * A copy of `value` with only what the paths name: each path is the steps below `value`, such as
 * ['days', '1', 'sunHours']. An empty path keeps everything below it. List items no path names
 * become null, so the named ones keep their index; trailing ones are dropped. Undefined when no
 * path finds anything.
 */
export function keepOnly(value: unknown, paths: readonly (readonly string[])[]): unknown {
  if (paths.length === 0) return undefined;
  if (paths.some((path) => path.length === 0)) return value;
  const below = (step: string) => paths.filter((path) => path[0] === step).map((path) => path.slice(1));
  if (Array.isArray(value)) {
    const kept = value.map((item, index) => keepOnly(item, below(String(index))) ?? null);
    while (kept.length > 0 && kept[kept.length - 1] === null) kept.pop();
    return kept.length > 0 ? kept : undefined;
  }
  if (value && typeof value === 'object') {
    const kept = Object.fromEntries(
      Object.entries(value)
        .map(([key, inner]) => [key, keepOnly(inner, below(key))] as const)
        .filter(([, inner]) => inner !== undefined),
    );
    return Object.keys(kept).length > 0 ? kept : undefined;
  }
  // A path goes below a plain value: there is nothing there.
  return undefined;
}

type JsonSchema = { type?: unknown; properties?: Record<string, JsonSchema>; items?: JsonSchema; additionalProperties?: unknown; anyOf?: JsonSchema[]; oneOf?: JsonSchema[] };

/**
 * Whether a JSON Schema (draft 2020-12, as Zod writes it) describes a value at a state path,
 * such as `/weather/days/0/high`. A number step reads an array item. Used to check that a layout
 * only asks for data its screen's state schema defines.
 */
export function schemaHasPath(schema: JsonSchema, path: string): boolean {
  let options: JsonSchema[] = [schema];
  for (const step of path.split('/').slice(1)) {
    const next: JsonSchema[] = [];
    const expand = (s: JsonSchema): JsonSchema[] => [s, ...(s.anyOf ?? []).flatMap(expand), ...(s.oneOf ?? []).flatMap(expand)];
    for (const option of options.flatMap(expand)) {
      if (/^\d+$/.test(step) && option.items) next.push(option.items);
      const property = option.properties?.[step];
      if (property) next.push(property);
    }
    if (next.length === 0) return false;
    options = next;
  }
  return true;
}
