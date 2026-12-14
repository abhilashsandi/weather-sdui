import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';

/** A flag's key: lower case, digits, dots and hyphens, such as weather-by-zip. */
export const FlagKey = z.string().regex(/^[a-z][a-z0-9.-]{0,79}$/, 'must be lower case, such as weather-by-zip');

/** A flag that has been set. A flag never set is not here: the app's own default applies. */
export interface Flag {
  key: string;
  enabled: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface FlagChange {
  key: string;
  at: string;
  by: string;
  /** on, off, or default (the flag was removed, so the app's default applies again). */
  action: 'on' | 'off' | 'default';
  note: string;
}

interface Snapshot {
  flags: Flag[];
  log: FlagChange[];
}

const clean = (text: string | undefined, max: number) => (text ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

/**
 * The flags, and who changed them. In memory, written to a JSON file after each change when
 * `file` is given, so the flags survive a restart. One process: several copies of the service
 * would need a database instead.
 */
export async function createFlagStore({ file, now = () => new Date() }: { file?: string; now?: () => Date } = {}) {
  let data: Snapshot = { flags: [], log: [] };
  if (file) {
    try {
      data = JSON.parse(await readFile(file, 'utf8')) as Snapshot;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error(`Cannot read the flags file ${file}: ${error}`);
    }
    await mkdir(dirname(file), { recursive: true });
  }
  let queue: Promise<void> = Promise.resolve();
  // One write at a time, through a temporary file, so a crash never leaves half a file.
  const save = () => {
    if (!file) return Promise.resolve();
    const text = `${JSON.stringify(data, null, 2)}\n`;
    const write = queue.then(async () => {
      await writeFile(`${file}.tmp`, text, 'utf8');
      await rename(`${file}.tmp`, file);
    });
    queue = write.catch(() => undefined);
    return write;
  };

  return {
    list: () => [...data.flags].sort((a, b) => a.key.localeCompare(b.key)),
    get: (key: string) => data.flags.find((flag) => flag.key === key),
    /** Newest first; for one flag when `key` is given. */
    log: (key?: string, limit = 100) => data.log.filter((change) => !key || change.key === key).slice(-limit).reverse(),
    async set(key: string, enabled: boolean, by: string, note?: string) {
      const flag: Flag = { key, enabled, updatedAt: now().toISOString(), updatedBy: clean(by, 60) || 'unknown' };
      data = {
        flags: [...data.flags.filter((item) => item.key !== key), flag],
        log: [...data.log, { key, at: flag.updatedAt, by: flag.updatedBy, action: enabled ? 'on' : 'off', note: clean(note, 200) }],
      };
      await save();
      return flag;
    },
    /** Removes a flag: the app's own default applies again. False if it was not set. */
    async remove(key: string, by: string, note?: string) {
      if (!data.flags.some((flag) => flag.key === key)) return false;
      data = {
        flags: data.flags.filter((flag) => flag.key !== key),
        log: [...data.log, { key, at: now().toISOString(), by: clean(by, 60) || 'unknown', action: 'default', note: clean(note, 200) }],
      };
      await save();
      return true;
    },
  };
}
export type FlagStore = Awaited<ReturnType<typeof createFlagStore>>;
