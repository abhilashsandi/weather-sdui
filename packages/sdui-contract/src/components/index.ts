import { Alert } from './alert.js';
import { Button } from './button.js';
import { Choice } from './choice.js';
import { ForecastCard } from './forecast-card.js';
import { Grid } from './grid.js';
import { Heading } from './heading.js';
import { Hero } from './hero.js';
import { HourlyChart } from './hourly-chart.js';
import { Stack } from './stack.js';
import { Stat } from './stat.js';
import { Text } from './text.js';
import { TextField } from './text-field.js';

/**
 * Every component a screen may use, one file each. To add one: write its file here, add it to
 * this list, then give it a React component in `packages/ui-web/src/components`.
 */
export const components = { Stack, Grid, Hero, Heading, Text, Stat, ForecastCard, HourlyChart, TextField, Choice, Button, Alert };

export { ChoiceOption } from './choice.js';
export { HourPoint, HourPoints } from './hourly-chart.js';
export { defineComponent, Fixed, Words, type ComponentDefinition } from './fields.js';
