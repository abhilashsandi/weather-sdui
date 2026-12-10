import { readFileSync } from 'node:fs';
import { screensDir } from '@weather-sdui/weather/bff';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createGemini, ModelError, proposeChange, type JsonModel } from './index.js';
import { applyPatch, PatchError } from './patch.js';

const layout = JSON.parse(readFileSync(join(screensDir, 'weather.home.json'), 'utf8'));
const PATHS = ['/status', '/weather/place', '/weather/days/0/high'];

/** A model that gives these answers in turn. */
const scripted = (...answers: object[]): JsonModel & { prompts: string[] } => {
  const prompts: string[] = [];
  return {
    prompts,
    async generate(prompt) {
      prompts.push(prompt);
      return { text: JSON.stringify(answers[prompts.length - 1]), model: 'fake-model' };
    },
  };
};
const reorder = { op: 'replace', path: '/spec/elements/page/children', valueJson: JSON.stringify(['hero', 'controls', 'notice', 'forecast', 'now', 'hourly']) };

describe('JSON Patch', () => {
  it('adds, replaces, removes and moves, on a copy', () => {
    const doc = { spec: { list: ['a', 'b'], map: { x: 1 } } };
    const out = applyPatch(doc, [
      { op: 'add', path: '/spec/list/-', value: 'c' },
      { op: 'replace', path: '/spec/map/x', value: 2 },
      { op: 'move', from: '/spec/list/0', path: '/spec/list/2' },
      { op: 'remove', path: '/spec/map/x' },
    ]);
    expect(out).toEqual({ spec: { list: ['b', 'c', 'a'], map: {} } });
    expect(doc.spec.list).toEqual(['a', 'b']);
  });

  it('refuses paths outside /spec, prototype names and missing places', () => {
    expect(() => applyPatch({ spec: {} }, [{ op: 'replace', path: '/screenId', value: 'x' }])).toThrow(PatchError);
    expect(() => applyPatch({ spec: {} }, [{ op: 'add', path: '/spec/__proto__/x', value: 1 }])).toThrow(PatchError);
    expect(() => applyPatch({ spec: {} }, [{ op: 'remove', path: '/spec/nope' }])).toThrow(PatchError);
    expect(() => applyPatch({ spec: { l: [] } }, [{ op: 'add', path: '/spec/l/5', value: 1 }])).toThrow(PatchError);
  });
});

describe('proposeChange', () => {
  it('applies a valid proposal and sends the layout and data path names, not data', async () => {
    const model = scripted({ summary: 'Moved the forecast up.', operations: [reorder] });
    const proposal = await proposeChange(model, { template: layout, instruction: 'Move the forecast above Right now', statePaths: PATHS });
    expect(proposal).toMatchObject({ summary: 'Moved the forecast up.', problems: [], attempts: 1, model: 'fake-model' });
    expect((proposal.template as typeof layout).spec.elements.page.children).toEqual(['hero', 'controls', 'notice', 'forecast', 'now', 'hourly']);
    expect(model.prompts[0]).toContain('Request: Move the forecast above Right now');
    expect(model.prompts[0]).toContain('/weather/days/0/high');
    expect(model.prompts[0]).toContain('"component":"HourlyChart"');
  });

  it('tries once more with the problems when the first answer breaks the contract', async () => {
    const broken = { op: 'replace', path: '/spec/elements/hero/type', valueJson: '"Marquee"' };
    const model = scripted({ summary: 'x', operations: [broken] }, { summary: 'Fixed.', operations: [reorder] });
    const proposal = await proposeChange(model, { template: layout, instruction: 'Move it', statePaths: PATHS });
    expect(proposal).toMatchObject({ attempts: 2, problems: [], summary: 'Fixed.' });
    expect(model.prompts[1]).toContain('Your previous answer was refused');
    expect(model.prompts[1]).toMatch(/hero/);
  });

  it('gives back the problems when both answers are refused, and accepts no change at all', async () => {
    const outside = { op: 'replace', path: '/screenId', valueJson: '"other"' };
    const refused = await proposeChange(scripted({ summary: 'x', operations: [outside] }, { summary: 'y', operations: [outside] }), { template: layout, instruction: 'Rename', statePaths: PATHS });
    expect(refused.problems[0]).toMatch(/only paths under \/spec/);
    const none = await proposeChange(scripted({ summary: 'There is no video component.', operations: [] }), { template: layout, instruction: 'Add a video', statePaths: PATHS });
    expect(none).toMatchObject({ operations: [], problems: [], summary: 'There is no video component.' });
    expect(none.template).toEqual(layout);
  });
});

describe('Gemini client', () => {
  const ok = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
  const busy = () => new Response(JSON.stringify({ error: { status: 'UNAVAILABLE', message: 'high demand' } }), { status: 503 });

  it('sends the key only in its header, asks for JSON, and returns the text', async () => {
    const send = vi.fn(async () => ok('{"a":1}'));
    const gemini = createGemini({ apiKey: 'secret-key', models: ['gemini-x'], fetch: send as unknown as typeof fetch });
    expect(await gemini.generate('hi', { type: 'object' })).toEqual({ text: '{"a":1}', model: 'gemini-x' });
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent');
    expect(url).not.toContain('secret-key');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('secret-key');
    expect(JSON.parse(init.body as string).generationConfig).toMatchObject({ responseMimeType: 'application/json', responseJsonSchema: { type: 'object' } });
  });

  it('asks a busy model once more, then the next model', async () => {
    const send = vi.fn().mockResolvedValueOnce(busy()).mockResolvedValueOnce(busy()).mockResolvedValueOnce(ok('{}'));
    const gemini = createGemini({ apiKey: 'k', models: ['first', 'second'], fetch: send as unknown as typeof fetch, retryDelayMs: 0 });
    expect(await gemini.generate('hi', {})).toEqual({ text: '{}', model: 'second' });
    expect(send.mock.calls.map((call) => String(call[0]).match(/models\/([^:]+)/)![1])).toEqual(['first', 'first', 'second']);
  });

  it('says why a model could not be reached', async () => {
    const send = vi.fn().mockRejectedValue(Object.assign(new TypeError('fetch failed'), { cause: { code: 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY' } }));
    const gemini = createGemini({ apiKey: 'k', models: ['m'], fetch: send as unknown as typeof fetch });
    await expect(gemini.generate('hi', {})).rejects.toThrow('m could not be reached (UNABLE_TO_GET_ISSUER_CERT_LOCALLY)');
  });

  it('moves straight to the next model when one does not answer', async () => {
    const send = vi.fn().mockRejectedValueOnce(Object.assign(new Error('timed out'), { name: 'TimeoutError' })).mockResolvedValueOnce(ok('{}'));
    const gemini = createGemini({ apiKey: 'k', models: ['slow', 'fast'], fetch: send as unknown as typeof fetch, retryDelayMs: 0 });
    expect(await gemini.generate('hi', {})).toEqual({ text: '{}', model: 'fast' });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('reports other failures without the key', async () => {
    const send = vi.fn(async () => new Response(JSON.stringify({ error: { status: 'PERMISSION_DENIED', message: 'API key not valid' } }), { status: 403 }));
    const gemini = createGemini({ apiKey: 'secret-key', models: ['m'], fetch: send as unknown as typeof fetch });
    const error = await gemini.generate('hi', {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ModelError);
    expect((error as Error).message).toContain('403 PERMISSION_DENIED');
    expect((error as Error).message).not.toContain('secret-key');
  });
});
