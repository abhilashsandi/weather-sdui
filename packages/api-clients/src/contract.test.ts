import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import SwaggerParser from '@apidevtools/swagger-parser';
import openapiTS, { astToString } from 'openapi-typescript';
import { describe, expect, it } from 'vitest';

const spec = fileURLToPath(new URL('../../../contracts/openapi/weather-core.yaml', import.meta.url));
const generated = readFileSync(new URL('./generated/weather-core.ts', import.meta.url), 'utf8');

describe('weather-core contract', () => {
  it('is a valid OpenAPI document', async () => {
    await expect(SwaggerParser.validate(spec)).resolves.toBeDefined();
  });

  it('matches the generated client; after a contract change, run npm run clients:generate', async () => {
    const fresh = astToString(await openapiTS(pathToFileURL(spec)));
    const normalize = (text: string) => text.replace(/\r\n/g, '\n').replace(/^\/\*\*[\s\S]*?\*\/\n+/, '').trim();
    expect(normalize(generated)).toBe(normalize(fresh));
  });
});
