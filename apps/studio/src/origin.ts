const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Whether a request comes from this site's own pages; its Origin when it does. Browsers always send
 * Origin with a POST from a page.
 *
 * Next.js gives `request.url` the name it listens on, always `localhost`, so a page opened at
 * http://127.0.0.1 looks like another site. For this computer's own names the Host header says
 * where the page really is. Any other name is not taken from Host: a site whose name was pointed
 * at this computer (DNS rebinding) would send a matching one.
 */
export function ownOrigin(request: Request): string | undefined {
  const origin = request.headers.get('origin');
  if (!origin || !URL.canParse(origin)) return undefined;
  if (origin === new URL(request.url).origin) return origin;
  const { hostname, host } = new URL(origin);
  return LOCAL.has(hostname) && host === request.headers.get('host') ? origin : undefined;
}
