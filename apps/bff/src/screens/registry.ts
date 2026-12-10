import { fileURLToPath } from 'node:url';
import { createDynamoRegistry, createFileRegistry, createMemoryRegistry, type ScreenRegistry } from '@weather-sdui/screen-registry';
import type { Logger } from 'pino';

/** Where the file fallback keeps screens: `.data/screen-registry.json` at the workspace root. */
const DEFAULT_FILE = fileURLToPath(new URL('../../../../.data/screen-registry.json', import.meta.url));

/**
 * Picks where screen layouts are stored, from the environment:
 *
 * - `DYNAMODB_TABLE` set: DynamoDB (DynamoDB Local in Docker, or AWS). If it cannot be reached
 *   and this is not production, the local file is used instead, with a warning.
 * - `SCREEN_REGISTRY=memory`: in memory, lost on stop. For tests.
 * - Otherwise: one JSON file (`SCREEN_REGISTRY_FILE`, or `.data/screen-registry.json`), so
 *   running with Node alone keeps studio edits across restarts.
 */
export async function openRegistry(env: NodeJS.ProcessEnv, logger: Logger): Promise<ScreenRegistry> {
  const production = env.NODE_ENV === 'production';
  const file = env.SCREEN_REGISTRY_FILE || DEFAULT_FILE;
  const useFile = async (why: string) => {
    logger.warn({ file }, `${why}: screens are kept in a local file`);
    return createFileRegistry(file);
  };

  if (env.SCREEN_REGISTRY === 'memory') {
    logger.warn('SCREEN_REGISTRY=memory: screens are kept in memory and edits are lost on stop');
    return createMemoryRegistry();
  }
  const table = env.DYNAMODB_TABLE;
  if (!table) return useFile('DYNAMODB_TABLE is not set');

  const registry = createDynamoRegistry({ table, endpoint: env.DYNAMODB_ENDPOINT, region: env.AWS_REGION });
  try {
    // DynamoDB Local may still be starting: wait up to DYNAMODB_WAIT_SEC (30 in production, else 10).
    await registry.ensureTable(Number(env.DYNAMODB_WAIT_SEC ?? (production ? 30 : 10)));
  } catch (error) {
    if (production) throw error;
    return useFile(`DynamoDB at ${env.DYNAMODB_ENDPOINT ?? 'AWS'} did not answer (${error instanceof Error ? error.name : error})`);
  }
  logger.info({ table, endpoint: env.DYNAMODB_ENDPOINT ?? 'AWS' }, 'screen registry ready in DynamoDB');
  return registry;
}
