import { useBoundProp } from '@json-render/react';
import type { ChoiceOption } from '@weather-sdui/sdui-contract';
import { useId } from 'react';
import type { CatalogComponent } from './types.js';

/**
 * Radio buttons in a fieldset, so a screen reader hears the question, the options and which is
 * chosen, and arrow keys move between them. Drawn as one row of pill-shaped options.
 */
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
  const name = useId();
  const [current, setCurrent] = useBoundProp<string>(value, path);
  return (
    <fieldset className="ui-choice">
      <legend>{label}</legend>
      <div className="ui-choice-options">
        {options.map((option) => (
          <label key={option.value} className="ui-choice-option">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={current === option.value}
              disabled={!path}
              onChange={() => setCurrent(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
