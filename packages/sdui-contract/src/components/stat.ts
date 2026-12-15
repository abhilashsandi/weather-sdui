import { z } from 'zod';
import { defineComponent, Words } from './fields.js';

export const Stat = defineComponent({
  description: 'One measurement with its label.',
  props: z.strictObject({
    label: Words.describe('What is measured.'),
    value: Words.describe('The measurement, with its unit.'),
    detail: Words.optional().describe('Extra detail below it.'),
  }),
  example: { props: { label: 'Label', value: '42%', detail: 'Extra detail' } },
});
