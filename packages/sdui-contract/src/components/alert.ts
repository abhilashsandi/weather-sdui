import { z } from 'zod';
import { defineComponent, Words } from './fields.js';

export const Alert = defineComponent({
  description: 'A message about a problem or a change.',
  props: z.strictObject({
    tone: z.enum(['info', 'warning', 'danger']).describe('How serious it is.'),
    title: Words.describe('The main message.'),
    message: Words.optional().describe('More detail.'),
  }),
  example: { props: { tone: 'info', title: 'Good to know', message: 'More detail goes here.' } },
});
