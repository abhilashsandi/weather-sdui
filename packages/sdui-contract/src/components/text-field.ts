import { z } from 'zod';
import { BindStateRef } from '../state.js';
import { defineComponent, Fixed } from './fields.js';

export const TextField = defineComponent({
  description: 'A text box. Bind its value to state with $bindState.',
  props: z.strictObject({
    label: Fixed.describe('The label above the box.'),
    value: z.union([z.string().max(200), BindStateRef]).describe('Use { "$bindState": "/form/field" } so typing changes state.'),
    placeholder: Fixed.optional(),
    maxLength: z.int().positive().max(200).optional(),
  }),
  example: { props: { label: 'New field', value: { $bindState: '/added/text-field' }, placeholder: 'Type here', maxLength: 60 } },
});
