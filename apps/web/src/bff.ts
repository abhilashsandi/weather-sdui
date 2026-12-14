import { ScreenEnvelope } from '@weather-sdui/sdui-contract';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { CLIENT } from './client';
import { routes } from './modules';

const SCREEN =
  'query Screen($id: ID!, $ctx: ClientContext!, $params: JSON) { screen(id: $id, ctx: $ctx, params: $params) { schemaVersion screenId rev version hash minRenderer variant maxAgeSec source params spec } }';
const ME = '{ me { persona label entitlements personas { id label description } } }';
const PAGES = '{ pages { path title screenId module requires source hidden } }';

const bff = () => `${process.env.BFF_URL ?? 'http://localhost:4200'}/graphql`;

/** The session and sign-in cookies, passed on so the BFF builds the screen for the person signed in. */
async function cookieHeader(): Promise<Record<string, string>> {
  const jar = await cookies();
  const sent = ['sid', 'auth'].flatMap((name) => {
    const value = jar.get(name)?.value;
    return value ? [`${name}=${value}`] : [];
  });
  return sent.length > 0 ? { cookie: sent.join('; ') } : {};
}

async function ask(query: string, variables: Record<string, unknown> = {}) {
  const response = await fetch(bff(), {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(await cookieHeader()) },
    body: JSON.stringify({ query, variables }),
    cache: 'no-store',
  });
  const body = (await response.json()) as { data?: Record<string, unknown>; errors?: { message: string; extensions?: { code?: string } }[] };
  return { status: response.status, body };
}

/** A screen the person signed in may not open. The page says which persona it needs instead of failing. */
export class ForbiddenError extends Error {}

/** Asks the BFF for a screen while Next.js renders the page on the server. */
export async function fetchScreen(id: string, params: Record<string, string>): Promise<ScreenEnvelope> {
  const { status, body } = await ask(SCREEN, { id, ctx: CLIENT, params });
  if (!body.data?.screen) {
    const error = body.errors?.[0];
    if (error?.extensions?.code === 'FORBIDDEN') throw new ForbiddenError(error.message);
    throw new Error(error?.message ?? `The BFF answered ${status}`);
  }
  return ScreenEnvelope.parse(body.data.screen);
}

export interface Me {
  persona: string;
  label: string;
  entitlements: string[];
  personas: { id: string; label: string; description: string }[];
}

const GUEST: Me = { persona: 'everyday', label: 'Everyday', entitlements: [], personas: [] };

/**
 * Who is signed in, for menus. Once per request, however many parts ask. When the BFF is down
 * the menus show a guest's pages, and the page itself says what went wrong.
 */
export const fetchMe = cache(async (): Promise<Me> => {
  try {
    const { body } = await ask(ME);
    return (body.data?.me as Me | undefined) ?? GUEST;
  } catch {
    return GUEST;
  }
});

/** A page of the site: from a module's module.json, or made and published in the studio. */
export interface SitePage {
  path: string;
  title: string;
  screenId: string;
  module: string;
  requires?: string | undefined;
  source: 'module' | 'studio';
  /** Left out of menus; the address still works. */
  hidden: boolean;
  /** Hand-built widgets below the screen; module pages only. */
  widgets: string[];
}

/** The pages this build knows without asking: the modules' own, less any whose flag is off by default. */
const BUILT_IN: SitePage[] = routes.filter((route) => route.flag?.default !== false).map((route) => ({ path: route.path, title: route.title, screenId: route.screen, module: route.module, requires: route.requires, source: 'module', hidden: false, widgets: route.widgets }));

/**
 * Every page, in menu order, from the BFF: so a page published in the studio is in the menu and
 * has its own address without a deploy. Once per request. When the BFF is down, the modules'
 * own pages, and the page itself says what went wrong.
 */
export const fetchPages = cache(async (): Promise<SitePage[]> => {
  try {
    const { body } = await ask(PAGES);
    const pages = body.data?.pages as Omit<SitePage, 'widgets'>[] | undefined;
    if (!pages) return BUILT_IN;
    return pages.map((page) => ({
      ...page,
      requires: page.requires ?? undefined,
      widgets: BUILT_IN.find((item) => item.source === page.source && item.path === page.path)?.widgets ?? [],
    }));
  } catch {
    return BUILT_IN;
  }
});

/** The pages a menu shows this person: open to them, and not hidden. */
export const inMenu = (pages: SitePage[], me: Me) => pages.filter((page) => !page.hidden && allowed(page, me));

/** Whether a page is open to this person: pages with `requires` need that permission. */
export const allowed = (route: { requires?: string | undefined }, me: Me) => !route.requires || me.entitlements.includes(route.requires);
