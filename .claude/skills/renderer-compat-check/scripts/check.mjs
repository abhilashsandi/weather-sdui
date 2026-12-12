#!/usr/bin/env node
/*
 * Asks a running BFF for a screen once per supported renderer version and reports what each gets.
 * Usage: node .claude/skills/renderer-compat-check/scripts/check.mjs [screenId] [bffUrl]
 * Needs the contract package built (npm run build or npm run setup).
 */
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [screenId = 'weather.home', bff = 'http://localhost:4200'] = process.argv.slice(2);
const contractPath = new URL('../../../../packages/sdui-contract/dist/index.js', import.meta.url);
if (!existsSync(contractPath)) {
  console.error('Build the contract first: npx nx run @weather-sdui/sdui-contract:build');
  process.exit(2);
}
const { SUPPORTED_RENDERERS, componentSince, propSince, compareVersions } = await import(pathToFileURL(contractPath.pathname.replace(/^\/([A-Za-z]:)/, '$1')).href);

const query = 'query ($id: ID!, $ctx: ClientContext!) { screen(id: $id, ctx: $ctx) { version minRenderer spec } }';
let failed = false;

for (const renderer of SUPPORTED_RENDERERS) {
  let reply;
  try {
    const response = await fetch(`${bff.replace(/\/$/, '')}/graphql`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-sdui-renderer': renderer },
      body: JSON.stringify({ query, variables: { id: screenId, ctx: { platform: 'compat-check', rendererVersion: renderer } } }),
      signal: AbortSignal.timeout(15_000),
    });
    reply = await response.json();
  } catch (error) {
    console.error(`Could not reach ${bff}: ${error instanceof Error ? error.message : error}`);
    process.exit(2);
  }
  const screen = reply?.data?.screen;
  if (!screen) {
    console.log(`renderer ${renderer}: no screen (${reply?.errors?.[0]?.message ?? 'no answer'})`);
    continue;
  }
  const problems = [];
  const types = new Set();
  for (const [id, element] of Object.entries(screen.spec?.elements ?? {})) {
    types.add(element.type);
    const since = componentSince(element.type);
    if (!since) problems.push(`${id}: unknown type ${element.type}`);
    else if (compareVersions(since, renderer) > 0) problems.push(`${id}: ${element.type} needs ${since}`);
    for (const prop of Object.keys(element.props ?? {})) {
      const needs = propSince(element.type, prop);
      if (needs && compareVersions(needs, renderer) > 0) problems.push(`${id}: prop ${prop} needs ${needs}`);
    }
    if ('fallback' in element) problems.push(`${id}: still carries a fallback`);
  }
  failed ||= problems.length > 0;
  console.log(`renderer ${renderer}: version ${screen.version}, minRenderer ${screen.minRenderer}, types ${[...types].sort().join(', ')}`);
  for (const problem of problems) console.log(`  PROBLEM ${problem}`);
}
process.exit(failed ? 1 : 0);
