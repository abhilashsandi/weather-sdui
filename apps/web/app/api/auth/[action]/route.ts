/**
 * Passes the demo sign-in and sign-out on to the BFF, with the session cookie, and sends its
 * signed-in cookie back to the browser. The token stays in an httpOnly cookie: page scripts never see it.
 */
const ACTIONS = new Set(['sign-in', 'sign-out']);
const bff = () => process.env.BFF_URL ?? 'http://localhost:4200';

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }): Promise<Response> {
  const { action } = await params;
  if (!ACTIONS.has(action)) return Response.json({ error: 'Not found.' }, { status: 404 });
  const headers = new Headers({ 'content-type': request.headers.get('content-type') ?? 'application/json' });
  const cookie = request.headers.get('cookie');
  if (cookie) headers.set('cookie', cookie);
  try {
    const answer = await fetch(`${bff()}/auth/${action}`, { method: 'POST', headers, body: await request.text(), signal: AbortSignal.timeout(10_000) });
    const body = (await answer.json()) as Record<string, unknown>;
    // The browser gets the cookie; the token itself is not repeated in the body for page scripts.
    const { token: _unused, ...rest } = body;
    void _unused;
    const out = new Headers({ 'content-type': 'application/json' });
    for (const set of answer.headers.getSetCookie()) out.append('set-cookie', set);
    return new Response(JSON.stringify(rest), { status: answer.status, headers: out });
  } catch {
    return Response.json({ error: 'The BFF did not answer.' }, { status: 502 });
  }
}
