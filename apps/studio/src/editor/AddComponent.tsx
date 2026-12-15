'use client';

import { COMPONENT_TYPES, components, CONTAINERS, type ComponentDefinition, type ComponentType } from '@weather-sdui/sdui-contract';
import { useState } from 'react';

const HOLDS_OTHERS = COMPONENT_TYPES.filter((type) => CONTAINERS.includes(type));
const SHOWS = COMPONENT_TYPES.filter((type) => !CONTAINERS.includes(type));

/** Every component of the catalog, and a button that puts the chosen one at the end of the layout. */
export function AddComponent({ ready, onAdd }: { ready: boolean; onAdd(type: ComponentType): void }) {
  const [type, setType] = useState<ComponentType>('Text');
  const { description, since } = components[type] as ComponentDefinition;

  return (
    <div className="add-component">
      <div className="add-component-row">
        <label className="studio-field">
          Add a component
          <select value={type} onChange={(event) => setType(event.target.value as ComponentType)} aria-describedby="add-component-about">
            <optgroup label="Content">
              {SHOWS.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </optgroup>
            <optgroup label="Holds other components">
              {HOLDS_OTHERS.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </optgroup>
          </select>
        </label>
        <button type="button" className="button" onClick={() => onAdd(type)} disabled={!ready}>
          Add
        </button>
      </div>
      <p id="add-component-about" className="studio-muted">
        {description}
        {since ? ` Needs renderer ${since}: older apps keep the last version they can draw, unless you give it a fallback.` : ''}
      </p>
    </div>
  );
}
