import { z } from 'zod';
import { BindStateRef, StateRef } from '../state.js';
import { defineComponent, Fixed } from './fields.js';

/** One option of a Choice: the value written to state, and the words people see. */
export const ChoiceOption = z.strictObject({
  value: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, 'must be a short lower-case name such as zip'),
  label: Fixed,
});
export type ChoiceOption = z.infer<typeof ChoiceOption>;

export const Choice = defineComponent({
  description:
    'Picks one of a few options, shown as radio buttons. Bind its value with $bindState; the options can be fixed or read from state with $state.',
  since: '1.2.0',
  props: z.strictObject({
    label: Fixed.describe('What is being chosen, such as "Search by".'),
    value: z.union([z.string().max(40), BindStateRef]).describe('Use { "$bindState": "/search/by" } so choosing changes state.'),
    options: z.union([z.array(ChoiceOption).min(1).max(6), StateRef]).describe('The options, in order, or { "$state": "/search/options" }.'),
  }),
  example: {
    props: {
      label: 'Pick one',
      value: { $bindState: '/added/choice' },
      options: [
        { value: 'first', label: 'First' },
        { value: 'second', label: 'Second' },
      ],
    },
    start: 'first',
  },
});
