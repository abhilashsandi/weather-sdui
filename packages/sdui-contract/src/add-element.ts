import { CONTAINERS, type ComponentType } from './catalog.js';
import { components, type ComponentDefinition } from './components/index.js';

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);

/** ForecastCard becomes forecast-card, as layouts name their elements. */
const kebab = (type: string) => type.replace(/(?<=[a-z])(?=[A-Z])/g, '-').toLowerCase();

/**
 * A copy of a layout with one more element, from the component's `example`, as the last child of
 * the root. It gets an id no element has, such as `text` or `text-2`. A prop bound to state gets a
 * path of its own, `/added/<id>`, and its starting value, so two added fields never share one.
 * The layout is whatever a person has typed so far, so nothing about it is taken as given.
 */
export function addElement(template: unknown, type: ComponentType): { template: Fields; id: string } | { problem: string } {
  const spec = isObject(template) ? template.spec : undefined;
  if (!isObject(template) || !isObject(spec) || !isObject(spec.elements)) return { problem: 'The layout has no "spec" with "elements" to add to.' };
  const { elements } = spec;
  const rootId = spec.root;
  const root = typeof rootId === 'string' && Object.hasOwn(elements, rootId) ? elements[rootId] : undefined;
  if (typeof rootId !== 'string' || !isObject(root)) return { problem: 'The layout\'s "root" does not name one of its elements.' };
  if (!CONTAINERS.includes(root.type as ComponentType)) {
    return { problem: `The root element "${rootId}" cannot hold other elements. Make it one of: ${CONTAINERS.join(', ')}.` };
  }
  const children = Array.isArray(root.children) ? (root.children as unknown[]) : [];

  const name = kebab(type);
  const taken = (id: string) => Object.hasOwn(elements, id) || children.includes(id);
  let id = name;
  for (let n = 2; taken(id); n += 1) id = `${name}-${n}`;

  const { example } = components[type] as ComponentDefinition;
  const { props, on, start } = structuredClone(example);
  let state = spec.state;
  const placed = Object.fromEntries(
    Object.entries(props as Fields).map(([prop, value]) => {
      if (!isObject(value) || !('$bindState' in value)) return [prop, value];
      const before = isObject(state) ? state : {};
      state = { ...before, added: { ...(isObject(before.added) && before.added), [id]: start ?? '' } };
      return [prop, { $bindState: `/added/${id}` }];
    }),
  );
  const element = { type, props: placed, ...(CONTAINERS.includes(type) && { children: [] }), ...(on && { on }) };
  return {
    id,
    template: {
      ...template,
      spec: {
        ...spec,
        elements: { ...elements, [rootId]: { ...root, children: [...children, id] }, [id]: element },
        ...(state !== undefined && { state }),
      },
    },
  };
}
