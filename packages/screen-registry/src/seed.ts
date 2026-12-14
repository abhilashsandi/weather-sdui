import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ScreenTemplate } from '@weather-sdui/sdui-contract';
import { hashOf, keyOf } from './check.js';
import { RegistryError, type ScreenRegistry } from './types.js';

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
        result.seeded.push(keyOf(template) ?? String(template.screenId));
        continue;
      }
      const parsed = ScreenTemplate.safeParse(template);
      if (!parsed.success) continue;
      const hash = hashOf(parsed.data);
      // Several BFF copies may start together and race to save the same draft. The one that
      // loses gets CONFLICT; it reads the versions again and finds the draft already there.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const key = keyOf(parsed.data)!;
        const versions = await registry.versions(key);
        if (versions.some((version) => version.hash === hash)) break;
        try {
          const saved = await registry.save({
            screenId: key,
            template,
            baseVersion: versions[0]?.version ?? 1,
            by: 'screens folder',
            note: `Changed in screens/${name}`,
            source: 'file',
          });
          result.drafted.push({ screenId: saved.screenId, version: saved.version, file: name });
          break;
        } catch (error) {
          if (!(error instanceof RegistryError && error.code === 'CONFLICT') || attempt === 2) throw error;
        }
      }
    }
  }
  return result;
}
