import { ActionReply, ScreenEnvelope } from '@weather-sdui/sdui-contract';
import { BFF_URL, CLIENT, CLIENT_HEADERS } from './config';

const SCREEN =
  'query Screen($id: ID!, $ctx: ClientContext!, $params: JSON) { screen(id: $id, ctx: $ctx, params: $params) { schemaVersion screenId rev version hash minRenderer variant maxAgeSec source params spec } }';

/**
 * How long a call may take. A phone can wait minutes for a computer that never answers, and the
 * BFF itself waits up to 8 seconds for the weather backend, so this is a little longer than that.
 */
const TIMEOUT_MS = 12_000;

/**
 * The signed-in token from the demo sign-in, sent as `Authorization: Bearer` (a phone app has no
 * cookie jar it can rely on). Kept in memory only: closing the app signs the person out. A real
 * app would keep the identity provider's token in the device's secure storage.
 */
let token: string | undefined;

const authHeader = (): Record<string, string> => (token ? { authorization: `Bearer ${token}` } : {});

async function post(query: string, variables: Record<string, unknown>, headers: Record<string, string> = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${BFF_URL}/graphql`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...CLIENT_HEADERS, ...authHeader(), ...headers },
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
  if (!body.data?.screen) {
    const error = body.errors?.[0] as { message: string; extensions?: { code?: string } } | undefined;
    if (error?.extensions?.code === 'FORBIDDEN') throw new ForbiddenError(error.message);
    throw new Error(error?.message ?? `The BFF answered ${status}`);
  }
  return ScreenEnvelope.parse(body.data.screen);
}

/** A screen this persona may not open: the app says which persona it needs. */
export class ForbiddenError extends Error {}

export interface Me {
  persona: string;
  label: string;
  entitlements: string[];
  personas: { id: string; label: string; description: string }[];
}

/** Who the BFF thinks is signed in, and the personas it offers. */
export async function fetchMe(): Promise<Me> {
  const { status, body } = await post('{ me { persona label entitlements personas { id label description } } }', {});
  if (!body.data?.me) throw new Error(body.errors?.[0]?.message ?? `The BFF answered ${status}`);
  return body.data.me as Me;
}

/** The demo sign-in: the BFF signs the persona into a token, which every later call sends. */
export async function signIn(persona: string): Promise<Me> {
  const response = await fetch(`${BFF_URL}/auth/sign-in`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ persona }),
  });
  const body = (await response.json().catch(() => ({}))) as Partial<Me> & { token?: string; error?: string };
  if (!response.ok || !body.token) throw new Error(body.error ?? `The BFF answered ${response.status}`);
  token = body.token;
  return { persona: body.persona!, label: body.label!, entitlements: body.entitlements ?? [], personas: body.personas ?? [] };
}

/** A page of the app, from a module's module.json or published in the studio. */
export interface AppPage {
  path: string;
  title: string;
  screenId: string;
  module: string;
  requires: string | null;
  source: 'module' | 'studio';
  /** Left out of the tabs; a link to it still opens it. */
  hidden: boolean;
}

/** Every page, in menu order, so a page published in the studio reaches the app without a new release. */
export async function fetchPages(): Promise<AppPage[]> {
  const { status, body } = await post('{ pages { path title screenId module requires source hidden } }', {});
  if (!body.data?.pages) throw new Error(body.errors?.[0]?.message ?? `The BFF answered ${status}`);
  return body.data.pages as AppPage[];
}

/**
 * Runs one of a module's mutations; the reply may carry a new screen and a message. `page` is
 * the screen shown: on a studio page the reply is that page, not the screen its data comes from.
 */
export async function runMutation(name: string, query: string, variables: Record<string, unknown>, page?: string) {
  const { status, body } = await post(query, variables, page ? { 'x-sdui-page': page } : {});
  const reply = ActionReply.safeParse(body.data?.[name]);
  return { status, reply: reply.success ? reply.data : undefined };
}
