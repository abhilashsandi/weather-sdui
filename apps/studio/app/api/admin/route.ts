/**
 * Passes the studio's admin calls on to the BFF's /admin/graphql with the admin token. The
 * token stays on this server; the browser never sees it. Read at run time, so one build works
 * anywhere.
 */
const bff = () => `${process.env.BFF_URL ?? 'http://localhost:4200'}/admin/graphql`;

export async function POST(request: Request): Promise<Response> {
  // Only this site's own pages may call it, not another site through the visitor's browser, and
  // not a script without a browser: browsers always send Origin with a POST from a page.
  const origin = request.headers.get('origin');
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ errors: [{ message: 'Wrong origin.' }] }, { status: 403 });
  if (!request.headers.get('content-type')?.includes('application/json')) {
    return Response.json({ errors: [{ message: 'Send JSON.' }] }, { status: 415 });
  }
  const token = process.env.ADMIN_TOKEN;
  if (!token) return Response.json({ errors: [{ message: 'ADMIN_TOKEN is not set for the studio.' }] }, { status: 500 });
  try {
    const answer = await fetch(bff(), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
        'x-editor': request.headers.get('x-editor') ?? 'studio',
      },
      body: await request.text(),
      // Long enough for Gemini, which may try more than one model.
      signal: AbortSignal.timeout(120_000),
    });
    return new Response(answer.body, { status: answer.status, headers: { 'content-type': 'application/json' } });
  } catch {
    return Response.json({ errors: [{ message: 'The BFF did not answer.' }] }, { status: 502 });
  }
}
