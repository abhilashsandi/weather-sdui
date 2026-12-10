/*
 * Writes the BFF's public GraphQL schema to contracts/graphql/bff.graphql. Run it after an
 * intended, additive schema change: npm run schema:update. The BFF's tests fail on any breaking
 * change against this file, and on a file that is out of date.
 */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// The BFF's own graphql, loaded the way Apollo loads it: GraphQL refuses types from another copy.
const require = createRequire(new URL('../apps/bff/package.json', import.meta.url));
const { printSchema } = require('graphql');
const { buildSchema } = await import(new URL('../apps/bff/dist/graphql/schema.js', import.meta.url));
const { modules } = await import(new URL('../apps/bff/dist/modules.js', import.meta.url));
writeFileSync(new URL('../contracts/graphql/bff.graphql', import.meta.url), `${printSchema(buildSchema(modules)).trim()}\n`);
console.log('Wrote contracts/graphql/bff.graphql');
