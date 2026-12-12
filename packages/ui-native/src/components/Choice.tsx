import { useBoundProp } from '@json-render/react-native';
import { COLORS } from '@weather-sdui/design-tokens';
import type { ChoiceOption } from '@weather-sdui/sdui-contract';
import { useId } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CatalogComponent } from './types';

/** A row of pill-shaped options; screen readers hear a radio group and which option is chosen. */
export const Choice: CatalogComponent<'Choice'> = ({ props, bindings }) => (
  <Group
    label={props.label}
    value={typeof props.value === 'string' ? props.value : undefined}
    options={Array.isArray(props.options) ? props.options : []}
    path={bindings?.value}
  />
);

interface GroupProps {
  label: string;
  value: string | undefined;
  options: ChoiceOption[];
  /** The state path from `$bindState`. Without one the choice cannot be changed. */
  path: string | undefined;
}

function Group({ label, value, options, path }: GroupProps) {
  const [current, setCurrent] = useBoundProp<string>(value, path);
  const labelId = `choice-${useId()}`;
  return (
    <View style={styles.group}>
      <Text style={styles.label} nativeID={labelId}>{label}</Text>
      {/* accessibilityLabelledBy works on Android only; the label names the group on iOS too. */}
      <View role="radiogroup" accessibilityLabel={label} accessibilityLabelledBy={labelId} style={styles.options}>
        {options.map((option) => {
          const chosen = current === option.value;
          return (
            <Pressable
              key={option.value}
              role="radio"
              aria-checked={chosen}
              accessibilityState={{ checked: chosen, disabled: !path }}
              disabled={!path}
              onPress={() => setCurrent(option.value)}
              style={[styles.option, chosen ? styles.chosen : styles.open]}
            >
              <Text style={[styles.optionText, { color: chosen ? '#fff' : COLORS.ink }]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 6 },
  label: { fontWeight: '600', color: COLORS.ink },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  // 44 points high, the usual smallest touch target.
  option: { minHeight: 44, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, justifyContent: 'center' },
  open: { backgroundColor: COLORS.surface, borderColor: COLORS.muted },
  chosen: { backgroundColor: COLORS.accentStrong, borderColor: COLORS.accentStrong },
  optionText: { fontWeight: '600', fontSize: 15 },
});
