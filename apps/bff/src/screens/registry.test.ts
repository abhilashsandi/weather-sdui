import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { screensDir } from '@weather-sdui/weather/bff';
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { seedFromFiles } from '@weather-sdui/screen-registry';
import { openRegistry } from './registry.js';

const logger = pino({ level: 'silent' });
const tempFile = () => join(mkdtempSync(join(tmpdir(), 'bff-registry-')), 'screens.json');

describe('choosing where screens are stored', () => {
  it('uses a local file when no database is set, so edits survive a restart', async () => {
    const file = tempFile();
    const registry = await openRegistry({ SCREEN_REGISTRY_FILE: file }, logger);
    await seedFromFiles(registry, [screensDir]);
    expect(JSON.parse(readFileSync(file, 'utf8')).screens).toContainEqual(expect.objectContaining({ screenId: 'weather.home', liveVersion: 1 }));
    const again = await openRegistry({ SCREEN_REGISTRY_FILE: file }, logger);
    expect((await again.summary('weather.home'))?.liveVersion).toBe(1);
  });

  it('falls back to the local file when DynamoDB does not answer, outside production', async () => {
    const file = tempFile();
    const env = { DYNAMODB_TABLE: 't', DYNAMODB_ENDPOINT: 'http://127.0.0.1:9', DYNAMODB_WAIT_SEC: '1', AWS_REGION: 'us-east-1', AWS_ACCESS_KEY_ID: 'x', AWS_SECRET_ACCESS_KEY: 'x', SCREEN_REGISTRY_FILE: file };
    const registry = await openRegistry(env, logger);
    await seedFromFiles(registry, [screensDir]);
    // The weather module's layouts at least: home, its expert variant and the station page.
    expect(JSON.parse(readFileSync(file, 'utf8')).screens.length).toBeGreaterThanOrEqual(3);
    await expect(openRegistry({ ...env, NODE_ENV: 'production' }, logger)).rejects.toBeDefined();
  }, 60_000);

  it('keeps screens in memory only when asked', async () => {
    const registry = await openRegistry({ SCREEN_REGISTRY: 'memory' }, logger);
    expect(await registry.list()).toEqual([]);
  });
});
