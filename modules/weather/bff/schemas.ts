import { z } from 'zod';
import moduleJson from '../module.json' with { type: 'json' };
import { FEATURES } from '../features/index.js';
import { WeatherHomeState, WeatherStationState } from './state.js';
import { AlertsPageState } from './pages/alerts.js';
import { OutlookPageState } from './pages/outlook.js';

const DRAFT = 'https://json-schema.org/draft/2020-12/schema';

/**
 * The JSON Schema files this module keeps next to its code, by path from the module folder.
 * They are written from the Zod rules, so they cannot say something the code does not do:
 * `npm run schemas:update` writes them, and a test fails when one is out of date.
 */
export function generatedSchemas(): Record<string, object> {
  const files: Record<string, object> = {
    'schemas/weather.home.state.schema.json': {
      $schema: DRAFT,
      title: 'weather.home state',
      description: 'The data the BFF puts into screens/weather.home.json. Shared by every feature of this module.',
      ...withoutDraft(z.toJSONSchema(WeatherHomeState, { io: 'output' })),
    },
    'schemas/weather.station.state.schema.json': {
      $schema: DRAFT,
      title: 'weather.station state',
      description: 'The data the BFF puts into screens/weather.station.json: every reading, for people with the weather.station permission.',
      ...withoutDraft(z.toJSONSchema(WeatherStationState, { io: 'output' })),
    },
    'schemas/weather.alerts.state.schema.json': {
      $schema: DRAFT,
      title: 'weather.alerts state',
      description: 'The data the BFF puts into screens/weather.alerts.json.',
      ...withoutDraft(z.toJSONSchema(AlertsPageState, { io: 'output' })),
    },
    'schemas/weather.outlook.state.schema.json': {
      $schema: DRAFT,
      title: 'weather.outlook state',
      description: 'The data the BFF puts into screens/weather.outlook.json.',
      ...withoutDraft(z.toJSONSchema(OutlookPageState, { io: 'output' })),
    },
  };
  moduleJson.features.forEach((folder, index) => {
    const feature = FEATURES[index]!;
    files[`features/${folder}/${feature.manifest.input.schema}`] = {
      $schema: DRAFT,
      title: `${feature.manifest.title}: input`,
      description: `What a person types for "${feature.manifest.input.label}". The query parameter and state field are "${feature.manifest.input.param}".`,
      ...withoutDraft(z.toJSONSchema(feature.input, { io: 'input' })),
    };
  });
  return files;
}

/** Zod adds its own $schema line; ours goes first. */
const withoutDraft = ({ $schema: _, ...rest }: Record<string, unknown>) => rest;
