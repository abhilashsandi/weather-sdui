import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ScreenTemplate } from '@weather-sdui/sdui-contract';
import { hashOf } from './check.js';
import type { ScreenRegistry } from './types.js';

export interface SeedResult {
  /** Screens the registry did not have: added as live version 1. */
  seeded: string[];
  /** Screens whose file changed: the new layout added as a draft, for a person to publish. */
  drafted: { screenId: string; version: number; file: string }[];
}

/**
 * Brings the modules' `screens/*.json` files into the registry. A screen it does not have yet
 * becomes live version 1. A file whose layout matches no saved version (by content hash)
 * becomes a new draft; it is never published, and studio edits are never overwritten.
 */
export async function seedFromFiles(registry: ScreenRegistry, dirs: readonly string[]): Promise<SeedResult> {
  const result: SeedResult = { seeded: [], drafted: [] };
  for (const dir of dirs) {
    for (const name of (await readdir(dir)).filter((file) => file.endsWith('.json')).sort()) {
      const template = JSON.parse(await readFile(join(dir, name), 'utf8'));
      if (await registry.seed(template, 'seed')) {
        result.seeded.push(template.screenId);
        continue;
      }
      const parsed = ScreenTemplate.safeParse(template);
      if (!parsed.success) continue;
      const hash = hashOf(parsed.data);
      const versions = await registry.versions(parsed.data.screenId);
      if (versions.some((version) => version.hash === hash)) continue;
      const saved = await registry.save({
        screenId: parsed.data.screenId,
        template,
        baseVersion: versions[0]?.version ?? 1,
        by: 'screens folder',
        note: `Changed in screens/${name}`,
        source: 'file',
      });
      result.drafted.push({ screenId: saved.screenId, version: saved.version, file: name });
    }
  }
  return result;
}
