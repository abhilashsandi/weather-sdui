import type { Components } from '@json-render/react';
import type { catalog } from '@weather-sdui/sdui-contract';
import { Alert } from './Alert.js';
import { Button } from './Button.js';
import { Choice } from './Choice.js';
import { ForecastCard } from './ForecastCard.js';
import { Grid } from './Grid.js';
import { Heading } from './Heading.js';
import { Hero } from './Hero.js';
import { HourlyChart } from './HourlyChart.js';
import { Stack } from './Stack.js';
import { Stat } from './Stat.js';
import { Text } from './Text.js';
import { TextField } from './TextField.js';

/** The React component for every catalog type, one file each. TypeScript fails if one is missing. */
export const components: Components<typeof catalog> = { Stack, Grid, Hero, Heading, Text, Stat, ForecastCard, HourlyChart, TextField, Choice, Button, Alert };

export { Alert, Button, Choice, ForecastCard, Grid, Heading, Hero, HourlyChart, Stack, Stat, Text, TextField };
