import type { z } from 'zod';
import type { ActionList } from '../actions.js';
import type { componentProps, ComponentType } from '../catalog.js';

export interface Example<T extends ComponentType = ComponentType> {
  props: z.input<(typeof componentProps)[T]>;
  on?: { press?: ActionList };
  /** For a prop bound with $bindState: its value before anyone types or chooses. */
  start?: string;
}

/**
 * What the studio's "Add a component" puts in a layout, for every component: valid as it is, with
 * the optional props filled in too, so a person sees what can be set. TypeScript fails when a
 * component has none.
 */
export const examples: { [T in ComponentType]: Example<T> } = {
  Stack: { props: { direction: 'vertical', gap: 'md', align: 'start' } },
  Grid: { props: { minWidth: 'narrow' } },
  Hero: { props: { title: 'New banner', value: '62°F', summary: 'One line below the value', caption: 'Small print' } },
  Heading: { props: { text: 'New heading', subtitle: 'A line below it' } },
  Text: { props: { text: 'New text', tone: 'default' } },
  Stat: { props: { label: 'Label', value: '42%', detail: 'Extra detail' } },
  ForecastCard: { props: { day: 'Today', date: 'January 1', high: '62°F', low: '46°F', summary: 'Sunny', rainChance: '20%' } },
  HourlyChart: {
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
  TextField: { props: { label: 'New field', value: { $bindState: '/added/text-field' }, placeholder: 'Type here', maxLength: 60 } },
  Choice: {
    props: {
      label: 'Pick one',
      value: { $bindState: '/added/choice' },
      options: [
        { value: 'first', label: 'First' },
        { value: 'second', label: 'Second' },
      ],
    },
    start: 'first',
  },
  Button: {
    props: { label: 'Press me', emphasis: 'secondary' },
    on: { press: { action: 'toast', params: { message: 'You pressed the button.' } } },
  },
  Alert: { props: { tone: 'info', title: 'Good to know', message: 'More detail goes here.' } },
};
