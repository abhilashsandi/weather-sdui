'use client';

import type { WidgetProps } from '@weather-sdui/ui-web';
import { useEffect, useId, useState } from 'react';

interface Hour {
  time: string;
  temperature: number;
  rainChance: number;
  description: string;
}

type Loaded = { kind: 'loading' } | { kind: 'ok'; hours: Hour[]; units: string } | { kind: 'none'; message: string };

const QUERY = `query HourlyWeather($city: String!, $units: TemperatureUnit) {
  weather(city: $city, units: $units) {
    __typename
    ... on WeatherReport { units hours { time temperature rainChance description } }
    ... on WeatherUnavailable { message }
  }
}`;

const WIDTH = 640;
const HEIGHT = 200;
const PAD = 32;

/**
 * Hand-built, not server-driven: a chart is a poor fit for screen JSON. It asks GraphQL for
 * exactly the fields it needs, for the city and units the screen above was built for.
 */
export function HourlyChart({ params }: WidgetProps) {
  const city = params.city ?? '';
  const units = params.units === 'C' ? 'C' : 'F';
  const [loaded, setLoaded] = useState<Loaded>({ kind: 'loading' });
  const titleId = useId();

  useEffect(() => {
    if (!city) return;
    const controller = new AbortController();
    setLoaded({ kind: 'loading' });
    fetch('/api/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: QUERY, variables: { city, units } }),
      signal: controller.signal,
    })
      .then((response) => response.json())
      .then(({ data }) => {
        const weather = data?.weather;
        if (weather?.__typename === 'WeatherReport') setLoaded({ kind: 'ok', hours: weather.hours, units: weather.units });
        else setLoaded({ kind: 'none', message: weather?.message ?? 'No hourly forecast.' });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoaded({ kind: 'none', message: 'The hourly forecast could not be loaded.' });
        void error;
      });
    return () => controller.abort();
  }, [city, units]);

  // Shown once there is something to show. Without weather the screen above already says why.
  if (!city || loaded.kind !== 'ok') return null;
  return (
    <section className="hourly" aria-labelledby={titleId}>
      <h2 id={titleId}>Today, hour by hour</h2>
      <Chart hours={loaded.hours} units={loaded.units} />
    </section>
  );
}

function Chart({ hours, units }: { hours: Hour[]; units: string }) {
  const temps = hours.map((hour) => hour.temperature);
  const low = Math.min(...temps) - 2;
  const high = Math.max(...temps) + 2;
  const x = (index: number) => PAD + (index * (WIDTH - 2 * PAD)) / Math.max(hours.length - 1, 1);
  const y = (temp: number) => HEIGHT - PAD - ((temp - low) / (high - low || 1)) * (HEIGHT - 2 * PAD);
  const line = hours.map((hour, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(hour.temperature).toFixed(1)}`).join(' ');

  return (
    <figure>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`Temperature today, from ${Math.round(Math.min(...temps))} to ${Math.round(Math.max(...temps))} °${units}`}>
        <path d={line} className="hourly-line" />
        {hours.map((hour, index) => (
          <g key={hour.time}>
            <circle cx={x(index)} cy={y(hour.temperature)} r="4" className="hourly-dot" />
            <text x={x(index)} y={y(hour.temperature) - 10} textAnchor="middle" className="hourly-value">
              {Math.round(hour.temperature)}°
            </text>
            <text x={x(index)} y={HEIGHT - 8} textAnchor="middle" className="hourly-time">
              {hour.time}
            </text>
          </g>
        ))}
      </svg>
      <figcaption>
        <details>
          <summary>Show as a table</summary>
          <table>
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Temperature</th>
                <th scope="col">Rain</th>
                <th scope="col">Weather</th>
              </tr>
            </thead>
            <tbody>
              {hours.map((hour) => (
                <tr key={hour.time}>
                  <td>{hour.time}</td>
                  <td>
                    {Math.round(hour.temperature)}°{units}
                  </td>
                  <td>{hour.rainChance}%</td>
                  <td>{hour.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </figcaption>
    </figure>
  );
}
