import { ScreenEnvelope } from '@weather-sdui/sdui-contract';

const SCREEN = 'query Screen($id: ID!, $params: JSON) { screen(id: $id, params: $params) { schemaVersion screenId rev maxAgeSec source params spec } }';

/** Asks the BFF for a screen while Next.js renders the page on the server. */
export async function fetchScreen(id: string, params: Record<string, string>): Promise<ScreenEnvelope> {
  const response = await fetch(`${process.env.BFF_URL ?? 'http://localhost:4200'}/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: SCREEN, variables: { id, params } }),
    cache: 'no-store',
  });
  const body = (await response.json()) as { data?: { screen?: unknown }; errors?: { message: string }[] };
  if (!body.data?.screen) throw new Error(body.errors?.[0]?.message ?? `The BFF answered ${response.status}`);
  return ScreenEnvelope.parse(body.data.screen);
}
