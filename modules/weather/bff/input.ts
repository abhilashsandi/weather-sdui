import { z } from 'zod';

/** Temperature units. Shared by every feature; each feature's own input rule is in its folder. */
export const Units = z.enum(['F', 'C']);
export type Units = z.infer<typeof Units>;

export { City } from '../features/by-city/input.js';
export { ZipCode } from '../features/by-zip/input.js';
