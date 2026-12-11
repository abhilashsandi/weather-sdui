/**
 * Passes web vitals from the browser on to the BFF's /vitals, like /api/graphql does for GraphQL.
 * The browser never waits for an answer, so this replies 204 whatever the BFF says.
 */
const bff = () => `${process.env.BFF_URL ?? 'http://localhost:4200'}/vitals`;

export async function POST(request: Request): Promise<Response> {
  const body = await request.text();
  if (body.length > 2_000) return new Response(null, { status: 413 });
  try {
    await fetch(bff(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-sdui-platform': 'web', ...(request.headers.get('x-request-id') && { 'x-request-id': request.headers.get('x-request-id')! }) },
      body,
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // A lost measurement is not worth an error in the visitor's browser.
  }
  return new Response(null, { status: 204 });
}
