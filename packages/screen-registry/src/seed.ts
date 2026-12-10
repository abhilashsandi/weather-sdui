import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ScreenRegistry } from './types.js';

/**
 * Loads every `*.json` layout from the modules' `screens/` folders into the registry, but only
 * screens it does not have yet. Edits made in the studio are never overwritten.
 */
export async function seedFromFiles(registry: ScreenRegistry, dirs: readonly string[]): Promise<string[]> {
  const added: string[] = [];
  for (const dir of dirs) {
    for (const name of (await readdir(dir)).filter((file) => file.endsWith('.json')).sort()) {
      const template = JSON.parse(await readFile(join(dir, name), 'utf8'));
      if (await registry.seed(template, 'seed')) added.push(template.screenId);
    }
  }
  return added;
}
