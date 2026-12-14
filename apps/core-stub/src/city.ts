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

/** A 3-letter IATA airport code, such as DFW, in upper case. */
export const AirportCode = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{3}$/, 'Enter a 3-letter airport code, such as DFW.')
  .transform((code) => code.toUpperCase());

/** A latitude and longitude in range, as numbers. */
export const Coordinates = z.object({
  lat: z.coerce.number({ message: 'Give lat as a number.' }).finite().min(-90, 'lat is -90 to 90.').max(90, 'lat is -90 to 90.'),
  lon: z.coerce.number({ message: 'Give lon as a number.' }).finite().min(-180, 'lon is -180 to 180.').max(180, 'lon is -180 to 180.'),
});
