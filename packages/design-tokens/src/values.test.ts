import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COLORS, RADIUS, SPACE_VALUES } from './values.js';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
const cssVar = (name: string) => new RegExp(`--${name}:\\s*([^;]+);`).exec(css)?.[1]?.trim();
const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

describe('native token values', () => {
  it('match the colours in tokens.css', () => {
    for (const [name, value] of Object.entries(COLORS)) expect(cssVar(`color-${kebab(name)}`), name).toBe(value);
  });
  it('match the spacing and radii in tokens.css (1rem = 16px)', () => {
    for (const [name, px] of Object.entries(SPACE_VALUES)) expect(cssVar(`space-${name}`)).toBe(`${px / 16}rem`);
    for (const [name, px] of Object.entries(RADIUS)) expect(cssVar(`radius-${name}`)).toBe(`${px / 16}rem`);
  });
});
