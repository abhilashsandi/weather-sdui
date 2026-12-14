/**
 * Passes the browser's GraphQL calls on to the BFF, so the browser only talks to this site (no
 * CORS) and the BFF's address stays private. Read at run time, so one build works anywhere.
 */
const bff = () => `${process.env.BFF_URL ?? 'http://localhost:4200'}/graphql`;

/** Request headers the BFF needs; everything else stays here. */
const FORWARD = ['content-type', 'cookie', 'accept', 'x-request-id', 'apollo-require-preflight', 'x-sdui-platform', 'x-sdui-renderer', 'x-sdui-app-version', 'x-sdui-locale', 'x-sdui-page'];

async function forward(request: Request): Promise<Response> {
  const headers = new Headers();
  for (const name of FORWARD) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const url = new URL(request.url);
  try {
    const answer = await fetch(`${bff()}${url.search}`, {
      method: request.method,
      headers,
      ...(request.method === 'POST' && { body: await request.text() }),
      signal: AbortSignal.timeout(15_000),
    });
    const out = new Headers({ 'content-type': answer.headers.get('content-type') ?? 'application/json' });
    for (const cookie of answer.headers.getSetCookie()) out.append('set-cookie', cookie);
    const id = answer.headers.get('x-request-id');
    if (id) out.set('x-request-id', id);
    return new Response(answer.body, { status: answer.status, headers: out });
  } catch {
    return Response.json({ errors: [{ message: 'The BFF did not answer.' }] }, { status: 502 });
  }
}

export const POST = forward;
export const GET = forward;
