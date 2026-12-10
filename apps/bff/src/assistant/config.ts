import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Logger } from 'pino';
import { createGemini } from './gemini.js';

export const DEFAULT_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];

/** The workspace root, which a relative key file path is read from. */
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));

/** A Gemini key is letters, digits, `-` and `_`; anything with a slash, `~` or `.` is a path. */
const looksLikePath = (value: string) => /[\\/~]|^\.|\.(txt|key)$/i.test(value);

/** The key from one setting: the value itself, or the contents of the file it names. */
async function keyFrom(name: string, value: string | undefined, logger: Logger, alwaysPath = false): Promise<string | undefined> {
  const setting = value?.trim();
  if (!setting) return undefined;
  if (!alwaysPath && !looksLikePath(setting)) return setting;
  const expanded = setting.startsWith('~') ? join(homedir(), setting.slice(1)) : setting;
  const file = isAbsolute(expanded) ? expanded : resolve(ROOT, expanded);
  const text = await readFile(file, 'utf8').catch(() => undefined);
  const key = text?.trim() || undefined;
  if (text === undefined) logger.warn({ setting: name, file }, `${name} names a file that cannot be read`);
  else if (!key) logger.info({ setting: name, file }, `${name} names an empty file`);
  else logger.info({ setting: name, file }, 'Gemini key read from a file');
  return key;
}

/**
 * Gemini from the environment, or undefined when there is no key. The key is never logged, and
 * a key file is read, never copied.
 *
 * GEMINI_API_KEY: the key itself, or the path of a file holding it, such as
 *   ../SDUI/gemini_key.txt (relative to the workspace root), ~/keys/gemini.txt or an absolute path.
 * GEMINI_API_KEY_FILE: always a path; used when GEMINI_API_KEY gives no key. Docker mounts the
 *   key here as a secret.
 * GEMINI_MODEL: models to try in order, comma-separated. GEMINI_BASE_URL: a stand-in, for tests.
 * ASSISTANT_PER_MINUTE: AI requests per minute for the whole studio (default 20).
 */
export async function assistantFromEnv(env: NodeJS.ProcessEnv, logger: Logger) {
  const apiKey =
    (await keyFrom('GEMINI_API_KEY', env.GEMINI_API_KEY, logger)) ?? (await keyFrom('GEMINI_API_KEY_FILE', env.GEMINI_API_KEY_FILE, logger, true));
  if (!apiKey) {
    logger.info('No Gemini key: AI layout edits in the studio are off');
    return undefined;
  }
  const models = (env.GEMINI_MODEL ?? DEFAULT_MODELS.join(','))
    .split(',')
    .map((model) => model.trim())
    .filter(Boolean);
  const model = createGemini({ apiKey, models, ...(env.GEMINI_BASE_URL && { baseUrl: env.GEMINI_BASE_URL }) });
  logger.info({ models }, 'AI layout edits are on');
  return { model, models, perMinute: Number(env.ASSISTANT_PER_MINUTE ?? 20) };
}
