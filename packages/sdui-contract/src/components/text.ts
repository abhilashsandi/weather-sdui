import { TONE } from '@weather-sdui/design-tokens';
import { z } from 'zod';
import { defineComponent, Words } from './fields.js';

export const Text = defineComponent({
  description: 'A paragraph.',
  props: z.strictObject({
    text: Words.describe('The words to show.'),
    tone: z.enum(TONE).optional().describe('The colour of the text.'),
  }),
  example: { props: { text: 'New text', tone: 'default' } },
});
