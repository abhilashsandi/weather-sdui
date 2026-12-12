import { ActionList, validatePropsForApp, VisibleCondition, type ActionList as Actions, type EnvelopeSpec } from '@weather-sdui/sdui-contract';

type VisibleCondition = import('zod').infer<typeof VisibleCondition>;
import type { TelemetryEvent } from './telemetry.js';

export const MAX_DEPTH = 32;
const EVENTS = ['press', 'submit'] as const;

export interface SafeElement {
  type: string;
  props: Record<string, unknown>;
  children: string[];
  on?: Partial<Record<(typeof EVENTS)[number], Actions>>;
  visible?: VisibleCondition;
}

export interface SafeSpec {
  /** Undefined when nothing on the screen can be drawn. */
  root: string | undefined;
  elements: Record<string, SafeElement>;
  state: Record<string, unknown>;
  issues: TelemetryEvent[];
}

/**
 * json-render trusts its input, so check a screen first. Walks once from the root and keeps an
 * element only if this client has its type and its props are valid. Each element is used once
 * and nesting stops at MAX_DEPTH, so a loop cannot hang the page. Invalid actions are removed.
 * A prop the app does not know is dropped and reported; the element is still drawn.
 */
/** The first fallback along a chain this app has a component for, at most three deep. */
function fallbackFor(fallback: unknown, supports: (type: string) => boolean, depth = 0): { type: string; props: Record<string, unknown> } | undefined {
  if (depth >= 3 || !fallback || typeof fallback !== 'object') return undefined;
  const { type, props, fallback: next } = fallback as { type?: unknown; props?: unknown; fallback?: unknown };
  if (typeof type === 'string' && supports(type) && props && typeof props === 'object') return { type, props: props as Record<string, unknown> };
  return fallbackFor(next, supports, depth + 1);
}

export function sanitizeSpec(spec: EnvelopeSpec, supports: (type: string) => boolean): SafeSpec {
  const kept = new Map<string, SafeElement>();
  const issues: TelemetryEvent[] = [];
  const visited = new Set<string>();

  function visit(id: string, depth: number): string | undefined {
    const element = Object.hasOwn(spec.elements, id) ? spec.elements[id] : undefined;
    if (!element || visited.has(id) || depth > MAX_DEPTH) {
      issues.push({ type: 'node_dropped', nodeId: id, message: !element ? 'missing' : visited.has(id) ? 'used twice' : 'too deep' });
      return undefined;
    }
    visited.add(id);
    // The BFF swaps in fallbacks already; this covers a screen that skipped it (a cache, a bug).
    let chosen: { type: string; props: Record<string, unknown> } = element;
    if (!supports(chosen.type)) {
      const instead = fallbackFor(element.fallback, supports);
      if (!instead) {
        issues.push({ type: 'node_unsupported', nodeId: id, message: element.type });
        return undefined;
      }
      issues.push({ type: 'node_fallback', nodeId: id, message: `${element.type} → ${instead.type}` });
      chosen = instead;
    }
    // A prop this app does not know (from a newer layout) is dropped, not the whole element.
    const props = validatePropsForApp(chosen.type, chosen.props);
    if (props.ignored.length > 0) issues.push({ type: 'prop_ignored', nodeId: id, message: props.ignored.join(', ') });
    if (!props.success) {
      issues.push({ type: 'node_invalid', nodeId: id, message: props.error.issues.map((issue) => issue.message).join('; ') });
      return undefined;
    }
    let visible: VisibleCondition | undefined;
    if (element.visible !== undefined) {
      const condition = VisibleCondition.safeParse(element.visible);
      if (!condition.success) {
        issues.push({ type: 'node_invalid', nodeId: id, message: 'visible' });
        return undefined;
      }
      visible = condition.data;
    }
    const on: SafeElement['on'] = {};
    for (const event of EVENTS) {
      const raw = element.on?.[event];
      if (raw === undefined) continue;
      const actions = ActionList.safeParse(raw);
      if (actions.success) on[event] = actions.data;
      else issues.push({ type: 'action_invalid', nodeId: id, message: event });
    }
    const children = (element.children ?? []).map((child) => visit(child, depth + 1)).filter((child) => child !== undefined);
    kept.set(id, { type: chosen.type, props: props.data as Record<string, unknown>, children, ...(Object.keys(on).length > 0 && { on }), ...(visible !== undefined && { visible }) });
    return id;
  }

  const root = visit(spec.root, 0);
  // fromEntries makes own properties, so a name such as "__proto__" stays a plain key.
  return { root, elements: Object.fromEntries(kept), state: spec.state ?? {}, issues };
}
