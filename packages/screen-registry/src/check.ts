import { createHash } from 'node:crypto';
import { minRendererFor, ScreenTemplate } from '@weather-sdui/sdui-contract';
import { RegistryError } from './types.js';

export const SCREEN_ID = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/;

/** The problems with a stored layout, as "place: message" lines. Empty means it is valid. */
export function templateProblems(value: unknown): string[] {
  const result = ScreenTemplate.safeParse(value);
  return result.success ? [] : result.error.issues.map(({ path, message }) => `${path.join(' > ') || 'layout'}: ${message}`);
}

/** JSON with object keys sorted, so the same layout always gives the same text. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** `sha256:` and the SHA-256 of a layout without its `rev`, which the registry sets per version. */
export function hashOf(template: ScreenTemplate): string {
  const { rev: _rev, ...rest } = template;
  void _rev;
  return `sha256:${createHash('sha256').update(canonical(rest)).digest('hex')}`;
}

/** What the registry stores beside a layout: its hash and the oldest renderer that draws it. */
export const describeTemplate = (template: ScreenTemplate) => ({
  hash: hashOf(template),
  minRenderer: minRendererFor(template.spec),
});

/** Checks a layout for `screenId` and stamps its `rev` with the version it is saved as. */
export function checkTemplate(screenId: string, value: unknown, version: number): ScreenTemplate {
  if (!SCREEN_ID.test(screenId)) throw new RegistryError('INVALID', `"${screenId}" is not a screen id.`);
  const result = ScreenTemplate.safeParse(value);
  if (!result.success) {
    throw new RegistryError('INVALID', 'The layout does not match the contract.', templateProblems(value));
  }
  if (result.data.screenId !== screenId) {
    throw new RegistryError('INVALID', `The layout says screenId "${result.data.screenId}", not "${screenId}".`, [
      `screenId: expected "${screenId}"`,
    ]);
  }
  return { ...result.data, rev: revFor(screenId, version) };
}

export const revFor = (screenId: string, version: number) => `${screenId}@v${version}`;

/** Editor names are shown in history; keep them short and printable. */
export function cleanName(name: string): string {
  const clean = name.replace(/[^\p{L}\p{N} .@_-]/gu, '').trim().slice(0, 60);
  return clean || 'unknown';
}

export const cleanNote = (note: string | undefined) => (note ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);

/** Request ids are short and printable; anything else is dropped. */
export const cleanCorrelation = (id: string | undefined) => (id && /^[A-Za-z0-9._:-]{1,100}$/.test(id) ? id : undefined);
