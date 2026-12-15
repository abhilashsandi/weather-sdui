import { z } from 'zod';
import { componentProps, type ComponentType } from '../catalog.js';

/** One prop of a component, as a form shows it. */
export interface PropField {
  name: string;
  /** The prop's description from the contract. */
  about: string;
  /** choice: one of `options`. list: an array, which a form leaves to the JSON or to live data. */
  kind: 'choice' | 'text' | 'number' | 'list';
  options: string[];
  maxLength?: number;
  optional: boolean;
  /** $state: can show live data. $bindState: names the place in state it reads and writes. */
  binding?: '$state' | '$bindState';
}

interface Json {
  description?: string;
  type?: string;
  enum?: string[];
  maxLength?: number;
  anyOf?: Json[];
  properties?: Record<string, Json>;
  required?: string[];
}

/** The props of a component, read from its Zod schema, so a form always matches the contract. */
export function propFields(type: ComponentType): PropField[] {
  const schema = z.toJSONSchema(componentProps[type], { io: 'input', unrepresentable: 'any' }) as Json;
  return Object.entries(schema.properties ?? {}).map(([name, prop]) => {
    const forms = prop.anyOf ?? [prop];
    const options = forms.find((form) => form.enum)?.enum ?? [];
    const has = (...types: string[]) => forms.some((form) => form.type !== undefined && types.includes(form.type));
    const binding = (['$state', '$bindState'] as const).find((key) => forms.some((form) => form.properties?.[key]));
    const maxLength = forms.find((form) => form.maxLength !== undefined)?.maxLength;
    return {
      name,
      about: prop.description ?? '',
      kind: options.length > 0 ? 'choice' : has('array') ? 'list' : has('number', 'integer') ? 'number' : 'text',
      options,
      ...(maxLength !== undefined && { maxLength }),
      optional: !schema.required?.includes(name),
      ...(binding && { binding }),
    };
  });
}
