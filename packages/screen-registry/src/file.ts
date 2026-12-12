import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { ScreenTemplate } from '@weather-sdui/sdui-contract';
import { createMemoryRegistry, type RegistrySnapshot } from './memory.js';
import type { ScreenRegistry } from './types.js';

/**
 * The registry in one JSON file: the fallback when there is no database, such as running the
 * BFF with Node alone. Edits survive restarts. Fine for one BFF process on one computer; for
 * several, use DynamoDB.
 */
export async function createFileRegistry(path: string, now?: () => Date): Promise<ScreenRegistry> {
  let initial: RegistrySnapshot | undefined;
  try {
    const data = JSON.parse(await readFile(path, 'utf8')) as RegistrySnapshot;
    // What comes back from disk is checked again, like any other input.
    for (const version of data.versions) version.template = ScreenTemplate.parse(version.template);
    initial = data;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error(`Cannot read the screen registry file ${path}: ${error}`);
  }

  await mkdir(dirname(path), { recursive: true });
  // One write at a time; each goes to a temporary file first, so a crash never leaves half a file.
  // A failed write fails only its own change: the queue carries on, so the next write can succeed.
  let queue: Promise<void> = Promise.resolve();
  const persist = (snapshot: RegistrySnapshot) => {
    const text = `${JSON.stringify(snapshot, null, 2)}\n`;
    const write = queue.then(async () => {
      await writeFile(`${path}.tmp`, text, 'utf8');
      await rename(`${path}.tmp`, path);
    });
    queue = write.catch(() => undefined);
    return write;
  };
  return createMemoryRegistry({ ...(now && { now }), ...(initial && { initial }), persist });
}
