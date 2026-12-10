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
