import { HourPoints, type HourPoint } from '@weather-sdui/sdui-contract';
import { hourlyChart } from '@weather-sdui/sdui-renderer-core';
import { useId } from 'react';
import { resolved, type CatalogComponent } from './types.js';

const SIZE = { width: 640, height: 200, pad: 32 };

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
  const { points, line, summary } = hourlyChart(hours, unit, SIZE);

  return (
    <section className="ui-hourly" aria-labelledby={titleId}>
      <h2 id={titleId}>{title}</h2>
      <figure className="ui-data">
        <svg viewBox={`0 0 ${SIZE.width} ${SIZE.height}`} role="img" aria-label={summary}>
          <path d={line} className="ui-hourly-line" />
          {points.map(({ x, y, label, time }, index) => (
            <g key={`${time}-${index}`}>
              <circle cx={x} cy={y} r="4" className="ui-hourly-dot" />
              <text x={x} y={y - 10} textAnchor="middle" className="ui-hourly-value">
                {label}
              </text>
              <text x={x} y={SIZE.height - 8} textAnchor="middle" className="ui-hourly-time">
                {time}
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
