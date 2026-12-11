import { z } from 'zod';

/** A place name: letters, spaces and a little punctuation, as people type them. */
export const City = z
  .string()
  .trim()
  .min(1, 'Enter a city.')
  .max(60, 'Use at most 60 characters.')
  .regex(/^[\p{L}][\p{L} .,'-]*$/u, 'Use letters, spaces, commas and hyphens only.');

/** A US zip code: exactly five digits. */
export const ZipCode = z.string().trim().regex(/^\d{5}$/, 'Enter a 5-digit US zip code.');
