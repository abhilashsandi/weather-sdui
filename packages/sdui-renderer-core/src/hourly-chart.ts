import type { HourPoint } from '@weather-sdui/sdui-contract';

export interface ChartSize {
  width: number;
  height: number;
  /** Room on every side, for the labels. */
  pad: number;
}

/** Where everything on the hourly chart goes. Each app draws it with its own SVG and its own size. */
export function hourlyChart(hours: HourPoint[], unit: string, { width, height, pad }: ChartSize) {
  const temps = hours.map((hour) => hour.temperature);
  const [lowest, highest] = [Math.min(...temps), Math.max(...temps)];
  // Two degrees of space above and below the line.
  const [low, high] = [lowest - 2, highest + 2];
  const points = hours.map((hour, index) => ({
    ...hour,
    x: pad + (index * (width - 2 * pad)) / Math.max(hours.length - 1, 1),
    y: height - pad - ((hour.temperature - low) / (high - low || 1)) * (height - 2 * pad),
    label: `${Math.round(hour.temperature)}°`,
  }));
  return {
    points,
    /** The SVG path through the points. */
    line: points.map(({ x, y }, index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' '),
    /** The chart in words, for screen readers. */
    summary: `Temperature today, from ${Math.round(lowest)} to ${Math.round(highest)} ${unit}`,
  };
}
