import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cachedLive } from './cache.js';
import { createDynamoRegistry } from './dynamo.js';
import { createFileRegistry } from './file.js';
import { createMemoryRegistry } from './memory.js';
import { seedFromFiles } from './seed.js';
import { RegistryError, type ScreenRegistry } from './types.js';

const screensDir = new URL('../../../modules/weather/screens/', import.meta.url);
const layout = JSON.parse(readFileSync(new URL('weather.home.json', screensDir), 'utf8'));
const ID = 'weather.home';

/** The forecast moved above "Right now", as an editor would do it. */
function reordered() {
  const next = structuredClone(layout);
  next.spec.elements.page.children = ['hero', 'controls', 'notice', 'forecast', 'now'];
  return next;
}

async function rejects(promise: Promise<unknown>, code: string) {
  const error = await promise.then(() => undefined, (e: unknown) => e);
  expect(error).toBeInstanceOf(RegistryError);
  expect((error as RegistryError).code).toBe(code);
  return error as RegistryError;
}

/** Every registry must pass these; the memory one always runs, DynamoDB when it is reachable. */
function behavesLikeARegistry(name: string, make: () => Promise<ScreenRegistry>, run = true) {
  describe.runIf(run)(`${name} registry`, () => {
    it('seeds a screen once, as live version 1, without touching later edits', async () => {
      const registry = await make();
      expect(await seedFromFiles(registry, [fileURLToPath(screensDir)])).toEqual([ID]);
      await registry.save({ screenId: ID, template: reordered(), baseVersion: 1, by: 'Ana' });
      expect(await seedFromFiles(registry, [fileURLToPath(screensDir)])).toEqual([]);
      expect(await registry.summary(ID)).toMatchObject({ liveVersion: 1, latestVersion: 2 });
      expect((await registry.live(ID))?.template.rev).toBe('weather.home@v1');
    });

    it('saves drafts, publishes one and rolls back by publishing an older one', async () => {
      const registry = await make();
      await registry.seed(layout, 'seed');
      const draft = await registry.save({ screenId: ID, template: reordered(), baseVersion: 1, by: 'Ana', note: 'Forecast first' });
      expect(draft).toMatchObject({ version: 2, createdBy: 'Ana', note: 'Forecast first', source: 'studio' });
      expect(draft.template.rev).toBe('weather.home@v2');
      // A draft is not live yet.
      expect((await registry.live(ID))?.version).toBe(1);

      await registry.publish({ screenId: ID, version: 2, by: 'Ana' });
      const live = await registry.live(ID);
      expect(live?.version).toBe(2);
      expect(live?.template.spec.elements.page?.children).toEqual(['hero', 'controls', 'notice', 'forecast', 'now']);

      await registry.publish({ screenId: ID, version: 1, by: 'Ben', note: 'Roll back' });
      expect(await registry.summary(ID)).toMatchObject({ liveVersion: 1, latestVersion: 2, updatedBy: 'Ben' });
      expect((await registry.versions(ID)).map((v) => v.version)).toEqual([2, 1]);
      expect((await registry.audit(ID)).map((a) => `${a.action} v${a.version} ${a.by}`)).toEqual([
        'publish v1 Ben',
        'publish v2 Ana',
        'save v2 Ana',
        'seed v1 seed',
      ]);
      expect(await registry.list()).toEqual([expect.objectContaining({ screenId: ID, liveVersion: 1, latestVersion: 2 })]);
    });

    it('refuses a save based on an old version, so two editors cannot overwrite each other', async () => {
      const registry = await make();
      await registry.seed(layout, 'seed');
      await registry.save({ screenId: ID, template: reordered(), baseVersion: 1, by: 'Ana' });
      await rejects(registry.save({ screenId: ID, template: layout, baseVersion: 1, by: 'Ben' }), 'CONFLICT');
      expect((await registry.summary(ID))?.latestVersion).toBe(2);
    });

    it('refuses layouts that break the contract, and unknown screens and versions', async () => {
      const registry = await make();
      await registry.seed(layout, 'seed');
      const broken = structuredClone(layout);
      broken.spec.elements.page.children.push('missing');
      broken.spec.elements.hero.type = 'Marquee';
      const error = await rejects(registry.save({ screenId: ID, template: broken, baseVersion: 1, by: 'Ana' }), 'INVALID');
      expect(error.problems.join('\n')).toMatch(/Marquee|type/);
      await rejects(registry.save({ screenId: ID, template: { ...layout, screenId: 'other.screen' }, baseVersion: 1, by: 'Ana' }), 'INVALID');
      await rejects(registry.save({ screenId: 'nope.screen', template: layout, baseVersion: 1, by: 'Ana' }), 'NOT_FOUND');
      await rejects(registry.publish({ screenId: ID, version: 9, by: 'Ana' }), 'NOT_FOUND');
      expect(await registry.live('nope.screen')).toBeUndefined();
    });
  });
}

behavesLikeARegistry('memory', async () => createMemoryRegistry());
behavesLikeARegistry('file', async () => createFileRegistry(join(mkdtempSync(join(tmpdir(), 'registry-')), 'screens.json')));

describe('file registry', () => {
  it('keeps versions, the live pointer and the log after a restart', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'registry-')), 'nested', 'screens.json');
    const first = await createFileRegistry(path);
    await first.seed(layout, 'seed');
    await first.save({ screenId: ID, template: reordered(), baseVersion: 1, by: 'Ana' });
    await first.publish({ screenId: ID, version: 2, by: 'Ana' });

    const again = await createFileRegistry(path);
    expect(await again.summary(ID)).toMatchObject({ liveVersion: 2, latestVersion: 2 });
    expect((await again.live(ID))?.template.spec.elements.page?.children).toEqual(['hero', 'controls', 'notice', 'forecast', 'now']);
    expect((await again.audit(ID)).map((a) => a.action)).toEqual(['publish', 'save', 'seed']);
    // Seeding again changes nothing.
    expect(await again.seed(layout, 'seed')).toBe(false);
  });
});

// Run with DYNAMODB_ENDPOINT=http://localhost:8000 and DynamoDB Local running to test the real one.
const endpoint = process.env.DYNAMODB_ENDPOINT;
behavesLikeARegistry(
  'DynamoDB',
  async () => {
    const registry = createDynamoRegistry({ table: `test-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, endpoint });
    await registry.ensureTable();
    return registry;
  },
  Boolean(endpoint),
);

describe('live cache', () => {
  it('reads the database once per period, and forgets a screen on publish', async () => {
    const registry = createMemoryRegistry();
    await registry.seed(layout, 'seed');
    let reads = 0;
    const counting = { ...registry, live: (id: string) => ((reads += 1), registry.live(id)) };
    let clock = 0;
    const cache = cachedLive(counting, 1000, () => clock);
    await cache.get(ID);
    await cache.get(ID);
    expect(reads).toBe(1);
    clock = 1500;
    await cache.get(ID);
    expect(reads).toBe(2);
    cache.forget(ID);
    await cache.get(ID);
    expect(reads).toBe(3);
  });
});
