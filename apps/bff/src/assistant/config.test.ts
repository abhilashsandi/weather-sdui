import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { assistantFromEnv } from './config.js';

const logger = pino({ level: 'silent' });

describe('the Gemini key', () => {
  it('is read from a file, such as one kept in another repo', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'key-')), 'gemini_key.txt');
    writeFileSync(file, 'test-key\r\n');
    const assistant = await assistantFromEnv({ GEMINI_API_KEY_FILE: file, GEMINI_MODEL: 'a, b' }, logger);
    expect(assistant?.models).toEqual(['a', 'b']);
  });

  it('takes GEMINI_API_KEY as the key itself, or as the path of a key file', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'key-')), 'gemini_key.txt');
    writeFileSync(file, 'from-file\n');
    const seen: string[] = [];
    const fetch = (async (_url: string, init: RequestInit) => {
      seen.push((init.headers as Record<string, string>)['x-goog-api-key']!);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{}' }] } }] }));
    }) as unknown as typeof globalThis.fetch;
    const original = globalThis.fetch;
    globalThis.fetch = fetch;
    try {
      await (await assistantFromEnv({ GEMINI_API_KEY: 'AIzaPlainValue_123-x' }, logger))!.model.generate('hi', {});
      await (await assistantFromEnv({ GEMINI_API_KEY: file }, logger))!.model.generate('hi', {});
    } finally {
      globalThis.fetch = original;
    }
    expect(seen).toEqual(['AIzaPlainValue_123-x', 'from-file']);
    // A path that cannot be read is never sent as a key; GEMINI_API_KEY_FILE is tried next.
    expect(await assistantFromEnv({ GEMINI_API_KEY: '../nowhere/gemini_key.txt' }, logger)).toBeUndefined();
    expect(await assistantFromEnv({ GEMINI_API_KEY: '../nowhere/gemini_key.txt', GEMINI_API_KEY_FILE: file }, logger)).toBeDefined();
  });

  it('turns AI edits off for an empty, missing or absent key', async () => {
    // A path relative to the workspace root: the empty file Docker uses by default.
    expect(await assistantFromEnv({ GEMINI_API_KEY_FILE: 'docker/no-gemini-key' }, logger)).toBeUndefined();
    expect(await assistantFromEnv({ GEMINI_API_KEY_FILE: 'nowhere/gemini_key.txt' }, logger)).toBeUndefined();
    expect(await assistantFromEnv({}, logger)).toBeUndefined();
  });
});
