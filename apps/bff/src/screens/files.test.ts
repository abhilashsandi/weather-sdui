import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { templateProblems } from '@weather-sdui/screen-registry';
import { canDraw, compareVersions, minRendererFor, RENDERER_VERSION, SUPPORTED_RENDERERS } from '@weather-sdui/sdui-contract';
import { describe, expect, it } from 'vitest';
import { screenDirs } from '../modules.js';

/** Every screen file in the modules' screens/ folders, as CI sees it on a pull request. */
const files = screenDirs.flatMap((dir) =>
  readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => ({ name, layout: JSON.parse(readFileSync(join(dir, name), 'utf8')) })),
);

describe('screen files', () => {
  it('there are some', () => expect(files.length).toBeGreaterThan(0));

  it.each(files)('$name passes the contract', ({ layout }) => {
    expect(templateProblems(layout)).toEqual([]);
  });

  it.each(files)('$name can be drawn by the current renderer', ({ layout }) => {
    expect(compareVersions(minRendererFor(layout.spec), RENDERER_VERSION)).toBeLessThanOrEqual(0);
  });

  // Older renderers that cannot draw a screen get an older published version, or are asked to
  // update. This lists which supported versions draw each file, so a change in it shows up.
  it.each(files)('$name: which supported renderer versions draw it', ({ name, layout }) => {
    const drawable = SUPPORTED_RENDERERS.filter((version) => canDraw(version, layout.spec));
    expect({ name, drawable }).toMatchSnapshot();
  });
});
