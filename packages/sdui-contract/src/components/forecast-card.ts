import { z } from 'zod';
import { defineComponent, Words } from './fields.js';

export const ForecastCard = defineComponent({
  description: 'The weather for one day.',
  props: z.strictObject({
    day: Words.describe('Day name, such as Today.'),
    date: Words.describe('The date, written for people.'),
    high: Words.describe('Highest temperature, with its unit.'),
    low: Words.describe('Lowest temperature, with its unit.'),
    summary: Words.describe('The weather in a few words.'),
    rainChance: Words.optional().describe('Chance of rain, such as 20%.'),
  }),
});
