import { z } from 'zod';
import { defineComponent, Words } from './fields.js';

export const Hero = defineComponent({
  description: 'The large banner at the top of a page.',
  props: z.strictObject({
    title: Words.describe('The main heading, such as the city.'),
    value: Words.optional().describe('A large value, such as the temperature.'),
    summary: Words.optional().describe('One line below the value.'),
    caption: Words.optional().describe('Small print, such as when it was measured.'),
  }),
  example: { props: { title: 'New banner', value: '62°F', summary: 'One line below the value', caption: 'Small print' } },
});
