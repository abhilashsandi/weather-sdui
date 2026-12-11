import createClient from 'openapi-fetch';
import type { components, paths } from './generated/weather-core.js';

/** The weather report in the backend's canonical model, as its OpenAPI contract defines it. */
export type WeatherReport = components['schemas']['WeatherReport'];
export type WeatherProblem = components['schemas']['Problem'];

export interface WeatherCoreOptions {
  baseUrl: string;
  /** For tests: a stand-in for the network. */
  fetch?: typeof fetch;
}

/**
 * A typed client for the weather backend, generated from contracts/openapi/weather-core.yaml.
 * Paths, query parameters and response bodies are checked by TypeScript against the contract.
 */
export function createWeatherCoreClient({ baseUrl, fetch: send }: WeatherCoreOptions) {
  return createClient<paths>({ baseUrl, ...(send && { fetch: send }) });
}

export type WeatherCoreClient = ReturnType<typeof createWeatherCoreClient>;
