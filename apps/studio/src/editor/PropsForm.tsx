'use client';

import { isComponentType } from '@weather-sdui/sdui-contract';
import { exampleProp, propFields, type OutlineRow, type PropField } from '@weather-sdui/sdui-contract/studio';
import { useId, useMemo, useState } from 'react';
import { PathInput } from './PathInput';
import type { StateRow } from './state-rows';

interface Props {
  element: OutlineRow;
  data: StateRow[];
  /** Undefined leaves the prop out. */
  onSet(prop: string, value: unknown): void;
}

/** rainChance becomes "Rain chance". */
const words = (name: string) => {
  const spaced = name.replace(/([A-Z])/g, ' $1').toLowerCase();
  return spaced[0]!.toUpperCase() + spaced.slice(1);
};

/** The path a prop is bound to, or undefined when its value is written in the layout. */
const boundTo = (value: unknown, key: string) =>
  value && typeof value === 'object' && key in value ? String((value as Record<string, unknown>)[key]) : undefined;

/** A form for one element's props, made from the component's own rules in the contract. */
export function PropsForm({ element, data, onSet }: Props) {
  const fields = isComponentType(element.type) ? propFields(element.type) : undefined;
  // A person can read text and numbers; a yes or no, or nothing, would show as blank.
  const texts = useMemo(() => data.filter((row) => row.leaf && (typeof row.value === 'string' || typeof row.value === 'number')), [data]);
  const lists = useMemo(() => data.filter((row) => Array.isArray(row.value)), [data]);
  if (!fields) return <p className="studio-muted">There is no component called &quot;{element.type}&quot;. Change its type in the JSON.</p>;

  return (
    <div className="props-form">
      {fields.map((field) => (
        <Field key={field.name} type={element.type} field={field} value={element.props[field.name]} rows={field.kind === 'list' ? lists : texts} onSet={(value) => onSet(field.name, value)} />
      ))}
      <p className="studio-muted">What a press does, and when the element shows, are set in the JSON (&quot;on&quot; and &quot;visible&quot;).</p>
    </div>
  );
}

function Field({ type, field, value, rows, onSet }: { type: string; field: PropField; value: unknown; rows: StateRow[]; onSet(value: unknown): void }) {
  const id = useId();
  const label = words(field.name);
  const bound = field.binding && boundTo(value, field.binding);
  // Live data was asked for, and no path has been chosen yet.
  const [choosing, setChoosing] = useState(false);
  const live = bound !== undefined || choosing;

  const toggle = (on: boolean) => {
    setChoosing(on);
    if (on || bound === undefined) return;
    // Back to fixed words: start from what is shown now.
    const now = rows.find((row) => row.path === bound)?.value;
    onSet(field.kind === 'text' && now !== undefined ? String(now).slice(0, field.maxLength) : exampleProp(type, field.name));
  };

  let input;
  if (field.binding === '$bindState') {
    input = <PathInput label={label} path={bound ?? ''} rows={rows} allowNew onPick={(path) => onSet({ $bindState: path })} />;
  } else if (live) {
    input = <PathInput label={label} path={bound ?? ''} rows={rows} onPick={(path) => onSet({ $state: path })} />;
  } else if (field.kind === 'choice') {
    input = (
      <select aria-label={label} aria-describedby={`${id}-about`} value={typeof value === 'string' ? value : ''} onChange={(event) => onSet(event.target.value || undefined)}>
        {(field.optional || typeof value !== 'string') && <option value="">Not set</option>}
        {field.options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    );
  } else if (field.kind === 'list') {
    input = <p className="studio-muted">{Array.isArray(value) ? `A list of ${value.length}, written in the JSON.` : 'Not set.'}</p>;
  } else {
    const number = field.kind === 'number';
    input = (
      <input
        aria-label={label}
        aria-describedby={`${id}-about`}
        type={number ? 'number' : 'text'}
        value={typeof value === 'string' || typeof value === 'number' ? value : ''}
        maxLength={field.maxLength}
        onChange={({ target }) => {
          if (target.value === '') onSet(field.optional ? undefined : '');
          else onSet(number ? Number(target.value) : target.value);
        }}
      />
    );
  }

  return (
    <div className="prop-field">
      <div className="prop-field-head">
        <span className="prop-name">
          {label}
          {field.optional && <span className="studio-muted"> (optional)</span>}
        </span>
        {field.binding === '$state' && (
          <label>
            <input type="checkbox" checked={live} onChange={(event) => toggle(event.target.checked)} />
            Live data<span className="visually-hidden"> for {label}</span>
          </label>
        )}
      </div>
      {input}
      {field.about && (
        <p id={`${id}-about`} className="studio-muted">
          {field.about}
        </p>
      )}
    </div>
  );
}
