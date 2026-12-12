import { ActionReply, ScreenEnvelope } from '@weather-sdui/sdui-contract';
import { BFF_URL, CLIENT, CLIENT_HEADERS } from './config';

const SCREEN =
  'query Screen($id: ID!, $ctx: ClientContext!, $params: JSON) { screen(id: $id, ctx: $ctx, params: $params) { schemaVersion screenId rev version hash minRenderer maxAgeSec source params spec } }';

/**
 * How long a call may take. A phone can wait minutes for a computer that never answers, and the
 * BFF itself waits up to 8 seconds for the weather backend, so this is a little longer than that.
 */
const TIMEOUT_MS = 12_000;

async function post(query: string, variables: Record<string, unknown>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${BFF_URL}/graphql`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...CLIENT_HEADERS },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
    });
    // A proxy or captive portal may answer with an HTML page: then the status says more than a parse error.
    const body = (await response.json().catch(() => ({}))) as { data?: Record<string, unknown>; errors?: { message: string }[] };
    return { status: response.status, body };
  } catch (error) {
    throw controller.signal.aborted ? new Error('The BFF did not answer in time.') : error;
  } finally {
    clearTimeout(timer);
  }
}

/** Asks the BFF for a screen, as the web does, with this app's platform and renderer version. */
export async function fetchScreen(id: string, params: Record<string, string>): Promise<ScreenEnvelope> {
  const { status, body } = await post(SCREEN, { id, ctx: CLIENT, params });
  if (!body.data?.screen) throw new Error(body.errors?.[0]?.message ?? `The BFF answered ${status}`);
  return ScreenEnvelope.parse(body.data.screen);
}

/** Runs one of a module's mutations; the reply may carry a new screen and a message. */
export async function runMutation(name: string, query: string, variables: Record<string, unknown>) {
  const { status, body } = await post(query, variables);
  const reply = ActionReply.safeParse(body.data?.[name]);
  return { status, reply: reply.success ? reply.data : undefined };
}
