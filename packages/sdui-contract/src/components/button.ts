import { EMPHASIS } from '@weather-sdui/design-tokens';
import { z } from 'zod';
import { defineComponent, Fixed } from './fields.js';

export const Button = defineComponent({
  description: 'A button. Its on.press says what it does.',
  props: z.strictObject({
    label: Fixed.describe('The words on the button.'),
    emphasis: z.enum(EMPHASIS).optional().describe('Default: primary.'),
  }),
  example: {
    props: { label: 'Press me', emphasis: 'secondary' },
    on: { press: { action: 'toast', params: { message: 'You pressed the button.' } } },
  },
});
