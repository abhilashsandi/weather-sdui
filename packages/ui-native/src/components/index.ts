import type { Components } from '@json-render/react-native';
import type { catalog } from '@weather-sdui/sdui-contract';
import { Alert } from './Alert';
import { Button } from './Button';
import { Choice } from './Choice';
import { ForecastCard } from './ForecastCard';
import { Grid } from './Grid';
import { Heading } from './Heading';
import { Hero } from './Hero';
import { HourlyChart } from './HourlyChart';
import { Stack } from './Stack';
import { Stat } from './Stat';
import { Text } from './Text';
import { TextField } from './TextField';
import { withSkeleton } from '../Skeleton';

/** The React Native component for every catalog type, one file each. TypeScript fails if one is missing. */
export const components: Components<typeof catalog> = {
  Stack, Grid, Heading, Text, TextField, Choice, Button,
  // These show data, so skeletons cover them while the screen waits for more.
  Hero: withSkeleton(Hero),
  Stat: withSkeleton(Stat),
  ForecastCard: withSkeleton(ForecastCard),
  HourlyChart: withSkeleton(HourlyChart),
  Alert: withSkeleton(Alert),
};

export { Alert, Button, Choice, ForecastCard, Grid, Heading, Hero, HourlyChart, Stack, Stat, Text, TextField };
