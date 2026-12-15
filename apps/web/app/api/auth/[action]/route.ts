import { ownOrigin } from '../../../../src/origin';

/**
 * Passes the demo sign-in and sign-out on to the BFF, with the session cookie, and sends its
 * signed-in cookie back to the browser. The token stays in an httpOnly cookie: page scripts never see it.
 *
 * Two ways in: JSON from a script, answered with JSON; or the account menu's plain form post
 * (`persona=expert`), answered by sending the browser back to the page it came from, so the menu
 * works without JavaScript. A form post is taken only from this site's own pages.
 */
const ACTIONS = new Set(['sign-in', 'sign-out']);
const bff = () => process.env.BFF_URL ?? 'http://localhost:4200';

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }): Promise<Response> {
  const { action } = await params;
  if (!ACTIONS.has(action)) return Response.json({ error: 'Not found.' }, { status: 404 });
  const form = request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded') ?? false;
  const here = ownOrigin(request);
  if (form && !here) return Response.json({ error: 'Wrong origin.' }, { status: 403 });
  // The BFF takes JSON only: a form's persona is passed on as JSON.
  const sent = form ? JSON.stringify({ persona: new URLSearchParams(await request.text()).get('persona') ?? '' }) : await request.text();
  const headers = new Headers({ 'content-type': form ? 'application/json' : (request.headers.get('content-type') ?? 'application/json') });
  const cookie = request.headers.get('cookie');
  if (cookie) headers.set('cookie', cookie);
  try {
    const answer = await fetch(`${bff()}/auth/${action}`, { method: 'POST', headers, body: sent, signal: AbortSignal.timeout(10_000) });
    if (form) {
      // Back to the page the form was on, if it is on this site; else the start page.
      const from = request.headers.get('referer');
      const back = from && new URL(from).origin === here ? new URL(from) : undefined;
      const out = new Headers({ location: back ? `${back.pathname}${back.search}` : '/' });
      for (const set of answer.headers.getSetCookie()) out.append('set-cookie', set);
      return new Response(null, { status: 303, headers: out });
    }
    const body = (await answer.json()) as Record<string, unknown>;
    // The browser gets the cookie; the token itself is not repeated in the body for page scripts.
    const { token: _unused, ...rest } = body;
    void _unused;
    const out = new Headers({ 'content-type': 'application/json' });
    for (const set of answer.headers.getSetCookie()) out.append('set-cookie', set);
    return new Response(JSON.stringify(rest), { status: answer.status, headers: out });
  } catch {
    // A form goes back to its page, unchanged: the page itself says when the BFF is down.
    if (form) return new Response(null, { status: 303, headers: { location: '/' } });
    return Response.json({ error: 'The BFF did not answer.' }, { status: 502 });
  }
}
