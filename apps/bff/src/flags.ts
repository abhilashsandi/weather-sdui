import { randomUUID } from 'node:crypto';
import { OFREPProvider } from '@openfeature/ofrep-provider';
import { OpenFeature, type EvaluationContext } from '@openfeature/server-sdk';
import type { Logger } from 'pino';

export interface FlagOptions {
  /** The flag service, such as http://localhost:4400. It answers OpenFeature's OFREP. */
  url: string;
  /** For tests: a stand-in for the network. */
  fetch?: typeof fetch;
}

/**
 * Feature flags through OpenFeature. The code asks OpenFeature; the provider (OFREP, the open
 * remote evaluation protocol) asks the flag service, a separate service with its own page for
 * switching flags. The BFF only reads them. Without a flag service, every flag is its fallback,
 * so a feature is what its feature.json says.
 *
 * Each BFF has its own OpenFeature domain, so several (as in tests) never share a provider.
 */
export async function createFlags(options: FlagOptions | undefined, logger: Logger) {
  const domain = `bff-${randomUUID()}`;
  if (options) {
    const provider = new OFREPProvider({ baseUrl: options.url, ...(options.fetch && { fetchImplementation: options.fetch }) });
    try {
      await OpenFeature.setProviderAndWait(domain, provider);
    } catch (error) {
      // Not fatal: until the service answers, each flag is its fallback.
      logger.warn({ url: options.url, error: error instanceof Error ? error.message : String(error) }, 'the flag service is not ready: features use their defaults');
    }
  }
  const client = OpenFeature.getClient(domain);
  return {
    /**
     * The flags for one request: each key is asked once, with who is asking as the evaluation
     * context, so a screen and its button presses get the same answer.
     */
    forRequest(context: EvaluationContext) {
      const asked = new Map<string, Promise<boolean>>();
      return (key: string, fallback: boolean) => {
        const cached = asked.get(`${key}:${fallback}`);
        if (cached) return cached;
        const answer = client.getBooleanValue(key, fallback, context).catch(() => fallback);
        asked.set(`${key}:${fallback}`, answer);
        return answer;
      };
    },
  };
}
export type Flags = Awaited<ReturnType<typeof createFlags>>;
