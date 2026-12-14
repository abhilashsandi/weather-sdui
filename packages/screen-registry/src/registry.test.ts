import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
    it('leaves a screen it already has alone, even when the new file is invalid', async () => {
      const registry = await make();
      await registry.seed(layout, 'seed');
      expect(await registry.seed({ ...layout, spec: { root: 'missing', elements: {} } }, 'seed')).toBe(false);
      expect(await registry.summary(ID)).toMatchObject({ liveVersion: 1, latestVersion: 1 });
    });

    it('saves a changed file once when two BFFs seed at the same time', async () => {
      const registry = await make();
      await registry.seed(layout, 'seed');
      const dir = mkdtempSync(join(tmpdir(), 'screens-'));
      writeFileSync(join(dir, 'weather.home.json'), JSON.stringify(reordered()));
      const [a, b] = await Promise.all([seedFromFiles(registry, [dir]), seedFromFiles(registry, [dir])]);
      expect(a.drafted.length + b.drafted.length).toBe(1);
      expect(await registry.summary(ID)).toMatchObject({ latestVersion: 2 });
    });

    it('seeds a screen once, as live version 1, without touching later edits', async () => {
      const registry = await make();
      // Every layout file becomes an entry: the screen, its expert variant (key screen~variant) and the station page.
      expect((await seedFromFiles(registry, [fileURLToPath(screensDir)])).seeded).toEqual(expect.arrayContaining([ID, `${ID}~expert`, 'weather.station']));
      await registry.save({ screenId: ID, template: reordered(), baseVersion: 1, by: 'Ana' });
      expect(await seedFromFiles(registry, [fileURLToPath(screensDir)])).toEqual({ seeded: [], drafted: [] });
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

    it('records a hash, the oldest renderer and a status; retires versions that are not live', async () => {
      const registry = await make();
      await registry.seed(layout, 'seed');
      const first = (await registry.version(ID, 1))!;
      // The chart (1.1.0) and the choice (1.2.0) have fallbacks the oldest renderer draws.
      expect(first).toMatchObject({ status: 'published', minRenderer: '1.0.0' });
      expect(first.hash).toMatch(/^sha256:[0-9a-f]{64}$/);
      // Without the hourly chart (1.1.0) and the search choice (1.2.0), the oldest renderer can draw it.
      const noChart = structuredClone(layout);
      noChart.spec.elements.page.children = noChart.spec.elements.page.children.filter((id: string) => id !== 'hourly' && id !== 'search-by');
      delete noChart.spec.elements.hourly;
      delete noChart.spec.elements['search-by'];
      const draft = await registry.save({ screenId: ID, template: noChart, baseVersion: 1, by: 'Ana', correlationId: 'req-1' });
      expect(draft).toMatchObject({ status: 'draft', minRenderer: '1.0.0' });
      expect(draft.hash).not.toBe(first.hash);
      // The same layout under another rev has the same hash.
      expect((await registry.save({ screenId: ID, template: { ...noChart, rev: 'x' }, baseVersion: 2, by: 'Ana' })).hash).toBe(draft.hash);

      await rejects(registry.retire({ screenId: ID, version: 1, by: 'Ana' }), 'INVALID');
      expect(await registry.retire({ screenId: ID, version: 2, by: 'Ana', correlationId: 'req-2' })).toMatchObject({ status: 'retired' });
      await rejects(registry.publish({ screenId: ID, version: 2, by: 'Ana' }), 'INVALID');
      await registry.publish({ screenId: ID, version: 3, by: 'Ana' });
      expect(await registry.version(ID, 3)).toMatchObject({ status: 'published', previous: 1 });
      const log = await registry.audit(ID);
      expect(log.map((a) => `${a.action} v${a.version}`)).toEqual(['publish v3', 'retire v2', 'save v3', 'save v2', 'seed v1']);
      expect(log.find((a) => a.action === 'retire')?.correlationId).toBe('req-2');
    });

    it('adds a changed screen file as a draft, once, without publishing it', async () => {
      const registry = await make();
      const dir = mkdtempSync(join(tmpdir(), 'screens-'));
      writeFileSync(join(dir, 'weather.home.json'), JSON.stringify(layout));
      expect((await seedFromFiles(registry, [dir])).seeded).toEqual([ID]);
      writeFileSync(join(dir, 'weather.home.json'), JSON.stringify(reordered()));
      expect((await seedFromFiles(registry, [dir])).drafted).toEqual([{ screenId: ID, version: 2, file: 'weather.home.json' }]);
      expect(await seedFromFiles(registry, [dir])).toEqual({ seeded: [], drafted: [] });
      expect(await registry.summary(ID)).toMatchObject({ liveVersion: 1, latestVersion: 2 });
      expect(await registry.version(ID, 2)).toMatchObject({ status: 'draft', source: 'file', createdBy: 'screens folder' });
    });

    it('refuses a save based on an old version, so two editors cannot overwrite each other', async () => {
      const registry = await make();
      await registry.seed(layout, 'seed');
      await registry.save({ screenId: ID, template: reordered(), baseVersion: 1, by: 'Ana' });
      await rejects(registry.save({ screenId: ID, template: layout, baseVersion: 1, by: 'Ben' }), 'CONFLICT');
      expect((await registry.summary(ID))?.latestVersion).toBe(2);
    });

    it('creates a new screen as a draft that is not live until it is published', async () => {
      const registry = await make();
      const page = { ...layout, screenId: 'weather.today', page: { path: '/weather/today', title: 'Today', dataFrom: ID } };
      const first = await registry.create({ screenId: 'weather.today', template: page, by: 'Ana', note: 'New page' });
      expect(first).toMatchObject({ version: 1, status: 'draft', source: 'studio' });
      expect(first.template.rev).toBe('weather.today@v1');
      expect(await registry.summary('weather.today')).toMatchObject({ liveVersion: 0, latestVersion: 1 });
      expect(await registry.live('weather.today')).toBeUndefined();
      await rejects(registry.create({ screenId: 'weather.today', template: page, by: 'Ben' }), 'CONFLICT');

      await registry.publish({ screenId: 'weather.today', version: 1, by: 'Ana' });
      const live = await registry.live('weather.today');
      expect(live?.template.page).toMatchObject({ path: '/weather/today', dataFrom: ID });
      // The first publish of a new screen has nothing to roll back to.
      expect(live?.previous).toBeUndefined();
      expect((await registry.audit('weather.today')).map((a) => a.action)).toEqual(['publish', 'create']);
    });

    it('takes a screen down and puts it back, and deletes one that is not live, keeping its change log', async () => {
      const registry = await make();
      const page = { ...layout, screenId: 'weather.today', page: { path: '/weather/today', title: 'Today', dataFrom: ID } };
      await registry.create({ screenId: 'weather.today', template: page, by: 'Ana' });
      await rejects(registry.unpublish({ screenId: 'weather.today', by: 'Ana' }), 'INVALID');
      await registry.publish({ screenId: 'weather.today', version: 1, by: 'Ana' });
      await rejects(registry.remove({ screenId: 'weather.today', by: 'Ana' }), 'INVALID');

      expect(await registry.unpublish({ screenId: 'weather.today', by: 'Ben', note: 'Not needed' })).toMatchObject({ liveVersion: 0, latestVersion: 1 });
      expect(await registry.live('weather.today')).toBeUndefined();
      // Taken down, not lost: publishing puts it back.
      await registry.publish({ screenId: 'weather.today', version: 1, by: 'Ana' });
      expect((await registry.live('weather.today'))?.version).toBe(1);

      await registry.unpublish({ screenId: 'weather.today', by: 'Ben' });
      await registry.remove({ screenId: 'weather.today', by: 'Ben', note: 'Gone' });
      expect(await registry.summary('weather.today')).toBeUndefined();
      expect(await registry.versions('weather.today')).toEqual([]);
      expect((await registry.list()).map((s) => s.screenId)).not.toContain('weather.today');
      expect((await registry.audit('weather.today')).map((a) => a.action)).toEqual(['delete', 'unpublish', 'publish', 'unpublish', 'publish', 'create']);
      await rejects(registry.remove({ screenId: 'weather.today', by: 'Ben' }), 'NOT_FOUND');
      // The id is free again.
      expect((await registry.create({ screenId: 'weather.today', template: page, by: 'Ana' })).version).toBe(1);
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

describe('a write that fails', () => {
  it('undoes the change in memory, and the next write still works', async () => {
    let fail = false;
    const registry = createMemoryRegistry({ persist: async () => { if (fail) throw new Error('disk busy'); } });
    await registry.seed(layout, 'seed');
    fail = true;
    await expect(registry.save({ screenId: ID, template: reordered(), baseVersion: 1, by: 'Ana' })).rejects.toThrow('disk busy');
    await expect(registry.publish({ screenId: ID, version: 1, by: 'Ana' })).rejects.toThrow('disk busy');
    expect(await registry.summary(ID)).toMatchObject({ liveVersion: 1, latestVersion: 1 });
    expect((await registry.audit(ID)).map((a) => a.action)).toEqual(['seed']);
    fail = false;
    expect((await registry.save({ screenId: ID, template: reordered(), baseVersion: 1, by: 'Ana' })).version).toBe(2);
  });

  it('in the file registry, does not block later writes', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'registry-'));
    const path = join(dir, 'screens.json');
    const registry = await createFileRegistry(path);
    await registry.seed(layout, 'seed');
    // A folder where the temporary file goes makes the next write fail, as a locked file would.
    mkdirSync(`${path}.tmp`);
    await expect(registry.save({ screenId: ID, template: reordered(), baseVersion: 1, by: 'Ana' })).rejects.toThrow();
    rmSync(`${path}.tmp`, { recursive: true });
    expect((await registry.save({ screenId: ID, template: reordered(), baseVersion: 1, by: 'Ana' })).version).toBe(2);
    expect(await (await createFileRegistry(path)).summary(ID)).toMatchObject({ latestVersion: 2 });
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
