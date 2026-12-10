import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// graphql loaded the way Apollo loads it (CommonJS): it refuses types from another copy.
const { buildSchema: parseSchema, findBreakingChanges, printSchema } = createRequire(import.meta.url)('graphql') as typeof import('graphql');
import { describe, expect, it } from 'vitest';
import { modules } from '../modules.js';
import { buildSchema } from './schema.js';

const snapshot = readFileSync(new URL('../../../../contracts/graphql/bff.graphql', import.meta.url), 'utf8');
const current = `${printSchema(buildSchema(modules)).trim()}\n`;

describe('the public GraphQL schema', () => {
  it('only grows: no breaking change against contracts/graphql/bff.graphql', () => {
    const breaking = findBreakingChanges(parseSchema(snapshot), parseSchema(current)).map((change) => `${change.type}: ${change.description}`);
    expect(breaking, 'Old apps would break. Add fields and mark old ones @deprecated instead.').toEqual([]);
  });

  it('matches the snapshot; after an additive change, run npm run schema:update', () => {
    expect(current.replace(/\r\n/g, '\n')).toBe(snapshot.replace(/\r\n/g, '\n'));
  });
});
