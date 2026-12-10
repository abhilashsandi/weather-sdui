import { useBoundProp } from '@json-render/react';
import { useId } from 'react';
import { handler, type CatalogComponent } from './types.js';

export const TextField: CatalogComponent<'TextField'> = ({ props, bindings, on }) => (
  <Field
    label={props.label}
    value={typeof props.value === 'string' ? props.value : undefined}
    placeholder={props.placeholder}
    maxLength={props.maxLength}
    path={bindings?.value}
    submit={handler(on('submit'))}
  />
);

interface FieldProps {
  label: string;
  value: string | undefined;
  placeholder: string | undefined;
  maxLength: number | undefined;
  /** The state path from `$bindState`. Without one the field cannot be changed. */
  path: string | undefined;
  submit: (() => void) | undefined;
}

function Field({ label, value, placeholder, maxLength, path, submit }: FieldProps) {
  const id = useId();
  const [current, setCurrent] = useBoundProp<string>(value, path);
  return (
    <div className="ui-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        value={current ?? ''}
        placeholder={placeholder}
        maxLength={maxLength}
        readOnly={!path}
        onChange={(event) => setCurrent(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) submit?.();
        }}
      />
    </div>
  );
}
