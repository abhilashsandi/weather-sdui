import { z } from 'zod';
import type { ActionList } from '../actions.js';
import { textOrState } from '../state.js';

/** Text written in the layout itself, such as a button label. */
export const Fixed = z.string().min(1).max(200);

/** Display text: fixed, or read from the screen's state with `{ "$state": "/path" }`. */
export const Words = textOrState(Fixed);

/** What each component file exports: its props, a description, and whether it holds children. */
export interface ComponentDefinition<P extends z.ZodType = z.ZodType> {
  props: P;
  description: string;
  /**
   * What the studio's "Add a component" puts in a layout: valid as it is, with the optional props
   * filled in too, so a person sees what can be set.
   */
  example: {
    props: z.input<P>;
    on?: { press?: ActionList };
    /** For a prop bound with $bindState: its value before anyone types or chooses. */
    start?: string;
  };
  /** Containers take children in json-render's default slot. */
  container?: true;
  /** The first renderer version that can draw it (semver). Leave out for 1.0.0. */
  since?: string;
  /**
   * Props added after the component itself, with the first renderer version that understands
   * each, such as `{ icon: '1.3.0' }`. A layout that sets one needs that renderer: an older app
   * is served an older version, or ignores the prop if it gets the layout anyway. A new prop
   * must be optional, so leaving it out is safe.
   */
  propsSince?: Record<string, string>;
}

export const defineComponent = <P extends z.ZodType>(definition: ComponentDefinition<P>) => definition;
