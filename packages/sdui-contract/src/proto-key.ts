import { z } from 'zod';

/** True if any object in the value has an own "__proto__" key, as `JSON.parse` can create. */
export function hasProtoKey(value: unknown): boolean {
  const seen = new Set<object>();
  const stack: unknown[] = [value];
  while (stack.length > 0) {
    const item = stack.pop();
    if (typeof item !== 'object' || item === null || seen.has(item)) continue;
    seen.add(item);
    if (Object.hasOwn(item, '__proto__')) return true;
    for (const child of Object.values(item)) stack.push(child);
  }
  return false;
}

/** Zod records skip an own "__proto__" key without checking it, so refuse it first. */
export const rejectProtoKeys = <T extends z.ZodType>(schema: T) =>
  z
    .unknown()
    .refine((value) => !hasProtoKey(value), 'must not contain a "__proto__" key')
    .pipe(schema);
