import { SPACE } from '@weather-sdui/design-tokens';
import { z } from 'zod';
import { defineComponent } from './fields.js';

export const Stack = defineComponent({
  description: 'Puts its children below or beside each other.',
  container: true,
  props: z.strictObject({
    direction: z.enum(['vertical', 'horizontal']).optional().describe('Default: vertical.'),
    gap: z.enum(SPACE).optional().describe('Space between the children.'),
    align: z.enum(['start', 'center', 'end']).optional().describe('Where the children sit across.'),
  }),
  example: { props: { direction: 'vertical', gap: 'md', align: 'start' } },
});
