/**
 * Who people can be, and what that gives them. In production this comes from the identity
 * provider: a role in the token, mapped to permissions by a policy. Here it is a fixed list, so
 * the demo sign-in can show how a persona changes what the BFF sends.
 */
export interface Persona {
  id: string;
  label: string;
  /** What the person is shown before signing in, in menus. */
  description: string;
  /** Layout variants to try, most specific first. The default layout is always the last resort. */
  variants: string[];
  /** Permissions: elements marked `requires` and pages with `requires` need one of these. */
  entitlements: string[];
}

export const PERSONAS: readonly Persona[] = [
  { id: 'everyday', label: 'Everyday', description: 'The forecast, simply', variants: [], entitlements: [] },
  {
    id: 'expert',
    label: 'Expert',
    description: 'Every reading, and the station page',
    variants: ['expert'],
    entitlements: ['weather.station'],
  },
];

/** Everyone who has not signed in. */
export const GUEST = PERSONAS[0]!;

export const personaById = (id: string | undefined) => PERSONAS.find((persona) => persona.id === id);
