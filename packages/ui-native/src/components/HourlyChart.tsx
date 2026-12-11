import { COLORS } from '@weather-sdui/design-tokens';
import { HourPoints, type HourPoint } from '@weather-sdui/sdui-contract';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';
import { shared } from '../theme';
import { resolved, type CatalogComponent } from './types';

// Narrower than the web chart's 640, so the labels stay readable when it is scaled to a phone.
const WIDTH = 360;
const HEIGHT = 180;
const PAD = 22;

/**
 * A line chart of the day's temperatures, from points in the screen's state, drawn with
 * react-native-svg. The same numbers are under "Show as a table", for screen readers.
 */
export const HourlyChart: CatalogComponent<'HourlyChart'> = ({ props }) => {
  const p = resolved(props);
  // json-render filled `hours` from state; it is checked again here, because state comes from data.
  const hours = HourPoints.safeParse(p.hours);
  return hours.success ? <Chart title={p.title} unit={p.unit} hours={hours.data} /> : null;
};

function Chart({ title, unit, hours }: { title: string; unit: string; hours: HourPoint[] }) {
  const [table, setTable] = useState(false);
  const temps = hours.map((hour) => hour.temperature);
  const low = Math.min(...temps) - 2;
  const high = Math.max(...temps) + 2;
  const x = (index: number) => PAD + (index * (WIDTH - 2 * PAD)) / Math.max(hours.length - 1, 1);
  const y = (temp: number) => HEIGHT - PAD - ((temp - low) / (high - low || 1)) * (HEIGHT - 2 * PAD);
  const line = hours.map((hour, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(hour.temperature).toFixed(1)}`).join(' ');
  const summary = `Temperature today, from ${Math.round(Math.min(...temps))} to ${Math.round(Math.max(...temps))} ${unit}`;

  return (
    <View>
      <Text style={[shared.sectionTitle, { marginBottom: 16 }]} role="heading">
        {title}
      </Text>
      <View style={shared.card}>
        <View accessible accessibilityLabel={summary} role="img" style={{ width: '100%', aspectRatio: WIDTH / HEIGHT }}>
          <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
            <Path d={line} fill="none" stroke={COLORS.accent} strokeWidth={3} strokeLinejoin="round" />
            {hours.map((hour, index) => (
              <G key={`${hour.time}-${index}`}>
                <Circle cx={x(index)} cy={y(hour.temperature)} r={4} fill={COLORS.surface} stroke={COLORS.accent} strokeWidth={2} />
                <SvgText x={x(index)} y={y(hour.temperature) - 10} textAnchor="middle" fontSize={13} fontWeight="600" fill={COLORS.ink}>
                  {`${Math.round(hour.temperature)}°`}
                </SvgText>
                <SvgText x={x(index)} y={HEIGHT - 8} textAnchor="middle" fontSize={11} fill={COLORS.muted}>
                  {hour.time}
                </SvgText>
              </G>
            ))}
          </Svg>
        </View>
        <Pressable role="button" aria-expanded={table} onPress={() => setTable(!table)} style={styles.toggle}>
          <Text style={styles.toggleText}>{table ? 'Hide the table' : 'Show as a table'}</Text>
        </Pressable>
        {table ? (
          <View>
            {hours.map((hour, index) => (
              <View key={`${hour.time}-${index}`} style={styles.row}>
                <Text style={[shared.body, styles.time]}>{hour.time}</Text>
                <Text style={[shared.body, styles.cell]}>{`${Math.round(hour.temperature)}${unit}`}</Text>
                <Text style={[shared.body, styles.cell]}>{`${hour.rainChance}%`}</Text>
                <Text style={[shared.body, styles.weather]}>{hour.description}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: { minHeight: 44, justifyContent: 'center', marginTop: 8 },
  toggleText: { color: COLORS.accent, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 8, paddingVertical: 6, borderTopWidth: 1, borderTopColor: COLORS.line },
  time: { width: 64 },
  cell: { width: 64 },
  weather: { flex: 1 },
});
