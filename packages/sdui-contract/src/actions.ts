import { TONE } from '@weather-sdui/design-tokens';
import { z } from 'zod';
import { StateRef } from './state.js';

/*
 * Actions use json-render's binding shape: `{ "action": name, "params": {...} }`. The set is
 * closed. `callMutation` runs a GraphQL mutation that a module registered; its reply decides
 * what happens next (a new screen, a message), so there is no onSuccess or onError.
 */
const Scalar = z.union([z.string().max(200), z.number(), z.boolean()]);

/** A path inside this app, such as /weather. One leading slash, so never another site. */
export const AppPath = z.string().max(200).regex(/^\/(?![/\\])[A-Za-z0-9/_?=&.-]*$/, 'must be a path in this app, such as /weather');

/** A mutation name, such as changeCity. Which names exist is up to the registered modules. */
export const MutationName = z.string().regex(/^[a-z][A-Za-z0-9]{0,60}$/, 'must be a mutation name such as changeCity');

export const ACTION_PARAMS = {
  /** A fixed path, or one from state, such as a link the BFF built with the screen's own params. */
  navigate: z.strictObject({ to: z.union([AppPath, StateRef]) }),
  toast: z.strictObject({ message: z.string().min(1).max(200), tone: z.enum(TONE).optional() }),
  callMutation: z.strictObject({
    name: MutationName,
    /** Values can be fixed, or read from state: `{ "$state": "/form/city" }`. */
    variables: z.record(z.string().regex(/^[a-z][A-Za-z0-9]*$/), z.union([Scalar, StateRef])).optional(),
  }),
};

export type ActionName = keyof typeof ACTION_PARAMS;
export const ACTION_NAMES = Object.keys(ACTION_PARAMS) as ActionName[];

export const Action = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('navigate'), params: ACTION_PARAMS.navigate }),
  z.strictObject({ action: z.literal('toast'), params: ACTION_PARAMS.toast }),
  z.strictObject({ action: z.literal('callMutation'), params: ACTION_PARAMS.callMutation }),
]);

/** What an event runs: one action, or up to four in order. */
export const ActionList = z.union([Action, z.array(Action).min(1).max(4)]);

export type Action = z.infer<typeof Action>;
export type ActionList = z.infer<typeof ActionList>;
