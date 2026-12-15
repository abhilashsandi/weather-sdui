import { z } from 'zod';
import { StateRef } from '../state.js';
import { defineComponent, Words } from './fields.js';

/** One point on the chart: numbers stay numbers, so the chart can scale them. */
export const HourPoint = z.strictObject({
  time: z.string().min(1).max(10).describe('Time label, such as 15:00.'),
  temperature: z.number().min(-100).max(150).describe('Temperature in the screen unit.'),
  rainChance: z.int().min(0).max(100).describe('Chance of rain, in percent.'),
  description: z.string().max(80).describe('The weather in a few words.'),
});
export type HourPoint = z.infer<typeof HourPoint>;

/** The points, written in the layout or read from state. */
export const HourPoints = z.array(HourPoint).min(1).max(24);

export const HourlyChart = defineComponent({
  since: '1.1.0',
  description: 'A line chart of temperatures through the day, with a table of the same numbers for screen readers.',
  props: z.strictObject({
    title: Words.describe('The heading above the chart.'),
    unit: Words.describe('The temperature unit, such as °F.'),
    hours: z.union([HourPoints, StateRef]).describe('The points, or { "$state": "/weather/hourly" }.'),
  }),
  example: {
    props: {
      title: 'Through the day',
      unit: '°F',
      hours: [
        { time: '09:00', temperature: 52, rainChance: 10, description: 'Cloudy' },
        { time: '12:00', temperature: 61, rainChance: 0, description: 'Sunny' },
        { time: '15:00', temperature: 64, rainChance: 0, description: 'Sunny' },
      ],
    },
  },
});
