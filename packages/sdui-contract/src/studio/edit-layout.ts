import { CONTAINERS, isComponentType, type ComponentType } from '../catalog.js';
import { examples, type Example } from './examples.js';

/*
 * Changes to a layout as a person makes them in the studio. The layout is whatever they have typed
 * so far, so nothing about it is taken as given. Each function returns a new layout.
 */

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const holdsOthers = (type: unknown) => CONTAINERS.includes(type as ComponentType);

/** ForecastCard becomes forecast-card, as layouts name their elements. */
const kebab = (type: string) => type.replace(/(?<=[a-z])(?=[A-Z])/g, '-').toLowerCase();

interface Parts {
  template: Fields;
  spec: Fields;
  elements: Fields;
  rootId: string;
}

/** The parts every change needs, or what is wrong with the layout. */
function read(template: unknown): Parts | { problem: string } {
  const spec = isObject(template) ? template.spec : undefined;
  if (!isObject(template) || !isObject(spec) || !isObject(spec.elements)) return { problem: 'The layout has no "spec" with "elements".' };
  const { elements, root } = spec;
  if (typeof root !== 'string' || !Object.hasOwn(elements, root) || !isObject(elements[root])) {
    return { problem: 'The layout\'s "root" does not name one of its elements.' };
  }
  return { template, spec, elements, rootId: root };
}

const childrenOf = (element: unknown): string[] =>
  isObject(element) && Array.isArray(element.children) ? element.children.filter((child): child is string => typeof child === 'string') : [];

const withElements = ({ template, spec }: Parts, elements: Fields, state = spec.state): Fields => ({
  ...template,
  spec: { ...spec, elements, ...(state !== undefined && { state }) },
});

const withChildren = (elements: Fields, id: string, children: string[]): Fields => ({ ...elements, [id]: { ...(elements[id] as Fields), children } });

/** One element in the outline of a page. */
export interface OutlineRow {
  id: string;
  type: string;
  props: Fields;
  /** 0 for the root. */
  depth: number;
  /** Undefined for the root. */
  parent: string | undefined;
  /** Its place among its parent's children, from 0, and how many there are. */
  index: number;
  siblings: number;
  /** Whether it can hold other elements. */
  holds: boolean;
}

/** The elements of a page in the order they are drawn, each under what holds it. */
export function outline(template: unknown): { rows: OutlineRow[] } | { problem: string } {
  const parts = read(template);
  if ('problem' in parts) return parts;
  const rows: OutlineRow[] = [];
  const seen = new Set<string>();
  const visit = (id: string, depth: number, parent: string | undefined, index: number, siblings: number) => {
    const element = Object.hasOwn(parts.elements, id) ? parts.elements[id] : undefined;
    // A name with no element, or used twice, is listed under the editor's problems.
    if (!isObject(element) || seen.has(id)) return;
    seen.add(id);
    rows.push({ id, type: String(element.type), props: isObject(element.props) ? element.props : {}, depth, parent, index, siblings, holds: holdsOthers(element.type) });
    const children = childrenOf(element);
    children.forEach((child, at) => visit(child, depth + 1, id, at, children.length));
  };
  visit(parts.rootId, 0, undefined, 0, 1);
  return { rows };
}

const parentOf = (elements: Fields, id: string) => Object.keys(elements).find((key) => childrenOf(elements[key]).includes(id));

/** An element and everything under it. */
function branch(elements: Fields, id: string, found = new Set<string>()): Set<string> {
  if (found.has(id)) return found;
  found.add(id);
  for (const child of childrenOf(elements[id])) branch(elements, child, found);
  return found;
}

/**
 * One more element, from the component's example, as the last child of the root. It gets an id no
 * element has, such as `text` or `text-2`. A prop bound to state gets a path of its own,
 * `/added/<id>`, and its starting value, so two added fields never share one.
 */
export function addElement(template: unknown, type: ComponentType): { template: Fields; id: string } | { problem: string } {
  const parts = read(template);
  if ('problem' in parts) return parts;
  const { elements, rootId, spec } = parts;
  if (!holdsOthers((elements[rootId] as Fields).type)) {
    return { problem: `The root element "${rootId}" cannot hold other elements. Make it one of: ${CONTAINERS.join(', ')}.` };
  }
  const children = childrenOf(elements[rootId]);

  const name = kebab(type);
  let id = name;
  for (let n = 2; Object.hasOwn(elements, id) || children.includes(id); n += 1) id = `${name}-${n}`;

  const { props, on, start } = structuredClone(examples[type]) as Example;
  let state = spec.state;
  const placed = Object.fromEntries(
    Object.entries(props as Fields).map(([prop, value]) => {
      if (!isObject(value) || !('$bindState' in value)) return [prop, value];
      const before = isObject(state) ? state : {};
      state = { ...before, added: { ...(isObject(before.added) && before.added), [id]: start ?? '' } };
      return [prop, { $bindState: `/added/${id}` }];
    }),
  );
  const element = { type, props: placed, ...(holdsOthers(type) && { children: [] }), ...(on && { on }) };
  return { id, template: withElements(parts, { ...withChildren(elements, rootId, [...children, id]), [id]: element }, state) };
}

/** Moves an element one place earlier (-1) or later (1) in what holds it. */
export function moveElement(template: unknown, id: string, by: -1 | 1): unknown {
  const parts = read(template);
  if ('problem' in parts) return template;
  const parent = parentOf(parts.elements, id);
  if (!parent) return template;
  const children = childrenOf(parts.elements[parent]);
  const from = children.indexOf(id);
  const to = from + by;
  if (to < 0 || to >= children.length) return template;
  [children[from], children[to]] = [children[to]!, children[from]!];
  return withElements(parts, withChildren(parts.elements, parent, children));
}

/** The elements another one can be moved into: those that hold others, but not itself, what is under it, or where it is now. */
export function placesFor(template: unknown, id: string): string[] {
  const parts = read(template);
  if ('problem' in parts || id === parts.rootId) return [];
  const own = branch(parts.elements, id);
  const now = parentOf(parts.elements, id);
  return [...branch(parts.elements, parts.rootId)].filter((key) => {
    const element = parts.elements[key];
    return isObject(element) && holdsOthers(element.type) && !own.has(key) && key !== now;
  });
}

/** Moves an element, with everything under it, to the end of another one. */
export function moveInto(template: unknown, id: string, target: string): unknown {
  const parts = read(template);
  if ('problem' in parts || !placesFor(template, id).includes(target)) return template;
  const parent = parentOf(parts.elements, id);
  if (!parent) return template;
  const without = withChildren(parts.elements, parent, childrenOf(parts.elements[parent]).filter((child) => child !== id));
  return withElements(parts, withChildren(without, target, [...childrenOf(without[target]), id]));
}

/** Takes an element out, with everything under it and the places in state `addElement` gave them. */
export function removeElement(template: unknown, id: string): unknown {
  const parts = read(template);
  if ('problem' in parts || id === parts.rootId) return template;
  const gone = branch(parts.elements, id);
  const keep = (fields: Fields) => Object.fromEntries(Object.entries(fields).filter(([key]) => !gone.has(key)));
  const parent = parentOf(parts.elements, id);
  const without = parent ? withChildren(parts.elements, parent, childrenOf(parts.elements[parent]).filter((child) => child !== id)) : parts.elements;
  let { state } = parts.spec;
  if (isObject(state) && isObject(state.added)) {
    const { added, ...rest } = state;
    const left = keep(added as Fields);
    state = Object.keys(left).length > 0 ? { ...rest, added: left } : rest;
  }
  return withElements(parts, keep(without), state);
}

/** Sets one prop of an element; undefined leaves the prop out. */
export function setProp(template: unknown, id: string, prop: string, value: unknown): unknown {
  const parts = read(template);
  if ('problem' in parts) return template;
  const element = Object.hasOwn(parts.elements, id) ? parts.elements[id] : undefined;
  if (!isObject(element)) return template;
  const props = { ...(isObject(element.props) ? element.props : {}), [prop]: value };
  if (value === undefined) delete props[prop];
  return withElements(parts, { ...parts.elements, [id]: { ...element, props } });
}

export const exampleProp = (type: string, prop: string): unknown => (isComponentType(type) ? (examples[type].props as Fields)[prop] : undefined);
