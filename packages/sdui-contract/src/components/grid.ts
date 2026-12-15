import { z } from 'zod';
import { defineComponent } from './fields.js';

export const Grid = defineComponent({
  description: 'Puts its children in columns that wrap on narrow screens.',
  container: true,
  props: z.strictObject({
    minWidth: z.enum(['narrow', 'wide']).optional().describe('How narrow a column may get.'),
  }),
  example: { props: { minWidth: 'narrow' } },
});
