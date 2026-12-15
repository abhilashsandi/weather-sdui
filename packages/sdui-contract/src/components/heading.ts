import { z } from 'zod';
import { defineComponent, Words } from './fields.js';

export const Heading = defineComponent({
  description: 'A section heading, with an optional line below it.',
  props: z.strictObject({
    text: Words.describe('The heading.'),
    subtitle: Words.optional().describe('A line below it.'),
  }),
  example: { props: { text: 'New heading', subtitle: 'A line below it' } },
});
