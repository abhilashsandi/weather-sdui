import { HourPoints, type HourPoint } from '@weather-sdui/sdui-contract';
import { useId } from 'react';
import { resolved, type CatalogComponent } from './types.js';

const WIDTH = 640;
const HEIGHT = 200;
const PAD = 32;

/**
 * A line chart of the day's temperatures, from points in the screen's state. The same numbers
 * are in a table under "Show as a table", for screen readers and small screens.
 */
export const HourlyChart: CatalogComponent<'HourlyChart'> = ({ props }) => {
  const p = resolved(props);
  // json-render filled `hours` from state; it is checked again here, because state comes from data.
  const hours = HourPoints.safeParse(p.hours);
  return hours.success ? <Chart title={p.title} unit={p.unit} hours={hours.data} /> : null;
};

function Chart({ title, unit, hours }: { title: string; unit: string; hours: HourPoint[] }) {
  const titleId = useId();
  const temps = hours.map((hour) => hour.temperature);
  const low = Math.min(...temps) - 2;
  const high = Math.max(...temps) + 2;
  const x = (index: number) => PAD + (index * (WIDTH - 2 * PAD)) / Math.max(hours.length - 1, 1);
  const y = (temp: number) => HEIGHT - PAD - ((temp - low) / (high - low || 1)) * (HEIGHT - 2 * PAD);
  const line = hours.map((hour, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(hour.temperature).toFixed(1)}`).join(' ');

  return (
    <section className="ui-hourly" aria-labelledby={titleId}>
      <h2 id={titleId}>{title}</h2>
      <figure className="ui-data">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`Temperature today, from ${Math.round(Math.min(...temps))} to ${Math.round(Math.max(...temps))} ${unit}`}>
          <path d={line} className="ui-hourly-line" />
          {hours.map((hour, index) => (
            <g key={`${hour.time}-${index}`}>
              <circle cx={x(index)} cy={y(hour.temperature)} r="4" className="ui-hourly-dot" />
              <text x={x(index)} y={y(hour.temperature) - 10} textAnchor="middle" className="ui-hourly-value">
                {Math.round(hour.temperature)}°
              </text>
              <text x={x(index)} y={HEIGHT - 8} textAnchor="middle" className="ui-hourly-time">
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
                {hours.map((hour, index) => (
                  <tr key={`${hour.time}-${index}`}>
                    <td>{hour.time}</td>
                    <td>
                      {Math.round(hour.temperature)}
                      {unit}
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
    </section>
  );
}
