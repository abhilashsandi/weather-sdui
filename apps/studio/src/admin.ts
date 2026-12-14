/** What the admin API returns, as the studio uses it. */
export interface ScreenSummary {
  screenId: string;
  liveVersion: number;
  latestVersion: number;
  updatedAt: string;
  updatedBy: string;
  /** For a page made in the studio: its route and data source, from the newest version. */
  page?: PageInfo | null;
}

/** A studio page's route: where it lives, its menu title, and the screen whose data it shows. */
export interface PageInfo {
  path: string;
  title: string;
  dataFrom: string;
  requires?: string;
  hidden?: boolean;
}

/** A screen whose data a new page can show. */
export interface DataSource {
  screenId: string;
  module: string;
  title: string;
  requires: string | null;
}

export interface ScreenVersion {
  version: number;
  template: unknown;
  createdAt: string;
  createdBy: string;
  note: string;
  source: string;
  live: boolean;
  status: 'draft' | 'published' | 'retired';
  hash: string;
  minRenderer: string;
  previous: number | null;
}

export interface RendererInfo {
  current: string;
  supported: string[];
}

export interface AuditEntry {
  at: string;
  by: string;
  action: string;
  version: number;
  note: string;
}

export interface AssistantStatus {
  enabled: boolean;
  models: string[];
}

export interface Proposal {
  template: unknown;
  operations: unknown[];
  summary: string;
  problems: string[];
  attempts: number;
  model: string;
}

export const SUMMARY = 'screenId liveVersion latestVersion updatedAt updatedBy page';
export const VERSION = 'version template createdAt createdBy note source live status hash minRenderer previous';
export const AUDIT = 'at by action version note correlationId';

export const SCREEN_PAGE = `query Page($id: ID!) {
  renderer { current supported }
  assistant { enabled models }
  screen(id: $id) { ${SUMMARY} }
  versions(screenId: $id) { ${VERSION} }
  audit(screenId: $id, limit: 30) { ${AUDIT} }
}`;

type Answer<T> = { data?: T; errors?: { message: string }[] };

/** Calls the BFF's admin API from the studio's server, while a page renders. */
export async function adminOnServer<T>(query: string, variables: object = {}): Promise<T> {
  const token = process.env.ADMIN_TOKEN;
  if (!token) throw new Error('ADMIN_TOKEN is not set for the studio.');
  const response = await fetch(`${process.env.BFF_URL ?? 'http://localhost:4200'}/admin/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'x-editor': 'studio' },
    body: JSON.stringify({ query, variables }),
    cache: 'no-store',
  });
  const body = (await response.json()) as Answer<T>;
  if (!body.data) throw new Error(body.errors?.[0]?.message ?? `The BFF answered ${response.status}`);
  return body.data;
}

/** Calls the admin API from the browser, through this site's /api/admin. */
export async function adminFromBrowser<T>(query: string, variables: object, editor: string): Promise<T> {
  const response = await fetch('/api/admin', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-editor': editor },
    body: JSON.stringify({ query, variables }),
  });
  const body = (await response.json().catch(() => ({}))) as Answer<T>;
  if (!body.data || body.errors?.length) throw new Error(body.errors?.[0]?.message ?? `The BFF answered ${response.status}`);
  return body.data;
}

/**
 * A short date and time, always in UTC: the server and the browser then write the same text, so
 * React's hydration matches (a local time zone would differ between the two).
 */
export const when = (iso: string) =>
  `${new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })} UTC`;

export const pretty = (value: unknown) => JSON.stringify(value, null, 2);

export const SAVE_DRAFT = `mutation Save($id: ID!, $t: JSON!, $base: Int!, $note: String) {
  saveDraft(screenId: $id, template: $t, baseVersion: $base, note: $note) { version { ${VERSION} } problems conflict }
}`;

export const CREATE_PAGE = `mutation Create($id: ID!, $page: JSON!, $blank: Boolean, $note: String) {
  createPage(screenId: $id, page: $page, blank: $blank, note: $note) { version { version } problems conflict }
}`;

export const SET_PAGE_HIDDEN = `mutation Hide($id: ID!, $hidden: Boolean!) { setPageHidden(screenId: $id, hidden: $hidden) { ${SUMMARY} } }`;

export const TAKE_DOWN_PAGE = `mutation TakeDown($id: ID!) { takeDownPage(screenId: $id) { ${SUMMARY} } }`;

export const DELETE_PAGE = `mutation Delete($id: ID!) { deletePage(screenId: $id) }`;

export const PUBLISH = `mutation Publish($id: ID!, $v: Int!, $note: String) { publish(screenId: $id, version: $v, note: $note) { ${SUMMARY} } }`;

export const PROPOSE = `mutation Propose($id: ID!, $t: JSON!, $instruction: String!) {
  proposeChange(screenId: $id, template: $t, instruction: $instruction) { template operations summary problems attempts model }
}`;

export const RETIRE = `mutation Retire($id: ID!, $v: Int!) { retire(screenId: $id, version: $v) { ${VERSION} } }`;
