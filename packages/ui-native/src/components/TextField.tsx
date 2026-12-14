import { useBoundProp } from '@json-render/react-native';
import { COLORS, RADIUS } from '@weather-sdui/design-tokens';
import { use } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { PendingContext } from '../pending';
import type { CatalogComponent } from './types';

export const TextField: CatalogComponent<'TextField'> = ({ props, bindings, emit }) => (
  <Field
    label={props.label}
    value={typeof props.value === 'string' ? props.value : undefined}
    placeholder={props.placeholder}
    maxLength={props.maxLength}
    path={bindings?.value}
    submit={() => emit('submit')}
  />
);

interface FieldProps {
  label: string;
  value: string | undefined;
  placeholder: string | undefined;
  maxLength: number | undefined;
  /** The state path from `$bindState`. Without one the field cannot be changed. */
  path: string | undefined;
  submit: () => void;
}

function Field({ label, value, placeholder, maxLength, path, submit }: FieldProps) {
  const [current, setCurrent] = useBoundProp<string>(value, path);
  // Typing goes on while a request is out; submitting waits for it, like the buttons.
  const pending = use(PendingContext);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={styles.input}
        value={current ?? ''}
        placeholder={placeholder}
        placeholderTextColor={COLORS.muted}
        maxLength={maxLength}
        editable={Boolean(path)}
        autoCorrect={false}
        returnKeyType="search"
        onChangeText={setCurrent}
        onSubmitEditing={pending ? undefined : submit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6, flexGrow: 1, flexBasis: 220, maxWidth: 384 },
  label: { fontWeight: '600', color: COLORS.ink },
  input: { minHeight: 44, paddingHorizontal: 14, fontSize: 16, color: COLORS.ink, borderWidth: 1, borderColor: COLORS.muted, borderRadius: RADIUS.sm, backgroundColor: COLORS.surface },
});
