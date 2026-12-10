import { HeaderMap, type ApolloServer } from '@apollo/server';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { Env } from './env.js';

/**
 * Hands one request to an Apollo Server through its integration API (request in, run,
 * response out), and replies through Hono, so the headers Hono's middleware set (session
 * cookie, request id) stay on the reply.
 */
export async function serveGraphQL<T extends object>(c: Context<Env>, server: ApolloServer<T>, context: () => Promise<T>) {
  const headers = new HeaderMap();
  c.req.raw.headers.forEach((value, key) => headers.set(key, value));
  const isJson = c.req.header('content-type')?.includes('application/json');
  const body = c.req.method === 'POST' ? (isJson ? await c.req.json().catch(() => undefined) : await c.req.text()) : undefined;
  const result = await server.executeHTTPGraphQLRequest({
    httpGraphQLRequest: { method: c.req.method, headers, search: new URL(c.req.url).search, body },
    context,
  });
  const status = (result.status ?? 200) as ContentfulStatusCode;
  const replyHeaders: Record<string, string> = Object.fromEntries(result.headers);
  if (result.body.kind === 'complete') return c.body(result.body.string, status, replyHeaders);
  const iterator = result.body.asyncIterator;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await iterator.next();
      if (done) controller.close();
      else controller.enqueue(new TextEncoder().encode(value));
    },
  });
  return c.body(stream, status, replyHeaders);
}
