import { ttlCache, type ScreenRegistry } from '@weather-sdui/screen-registry';
import type { BffModule, PageInfo, ScreenTemplate } from '@weather-sdui/sdui-contract';

/** A page the apps show: from a module's module.json, or made in the studio. */
export interface AppPage {
  path: string;
  title: string;
  /** The screen the page shows. */
  screenId: string;
  /** The module whose data and mutations the page uses. */
  module: string;
  requires?: string;
  source: 'module' | 'studio';
  /** Left out of menus; the address still works. Studio pages only. */
  hidden: boolean;
  /** For a studio page: the screen whose loader fills it. */
  dataFrom?: string;
  /** A feature flag that shows or hides the page, and the answer when it is not set. Module pages only. */
  flag?: { key: string; default: boolean };
}

/**
 * The pages this request may see: a page whose flag is off (for this person, now) is left out,
 * as if it were not there. Without a flag function, each page's default decides.
 */
export async function shownPages(pages: readonly AppPage[], flag?: (key: string, fallback: boolean) => Promise<boolean>): Promise<AppPage[]> {
  const shown = await Promise.all(pages.map((page) => (!page.flag ? true : flag ? flag(page.flag.key, page.flag.default) : page.flag.default)));
  return pages.filter((_, index) => shown[index]);
}

/** What the module pages are: every loader a module has, with the route that shows it, if any. */
export function modulePages(modules: readonly BffModule[]): AppPage[] {
  return modules.flatMap((module) =>
    module.manifest.routes.map((route) => ({
      path: route.path,
      title: route.title,
      screenId: route.screen,
      module: module.manifest.id,
      ...(route.requires && { requires: route.requires }),
      ...(route.flag && { flag: route.flag }),
      source: 'module' as const,
      hidden: false,
    })),
  );
}

/** The screens the studio may take data from: each module loader, with its route's title and permission. */
export function dataSources(modules: readonly BffModule[]) {
  return modules.flatMap((module) =>
    Object.keys(module.screens).map((screenId) => {
      const route = module.manifest.routes.find((item) => item.screen === screenId);
      return { screenId, module: module.manifest.id, title: route?.title ?? screenId, ...(route?.requires && { requires: route.requires }) };
    }),
  );
}

/**
 * Every page: the modules' pages, then the published studio pages, by path. Studio pages are
 * the live default layouts that carry a `page` block. Kept for `cacheMs`, as layouts are; a
 * publish through this BFF clears it at once.
 */
export function createPageDirectory(registry: ScreenRegistry, modules: readonly BffModule[], cacheMs = 30_000) {
  const fixed = modulePages(modules);
  const owners = new Map(modules.flatMap((module) => Object.keys(module.screens).map((screenId) => [screenId, module.manifest.id] as const)));

  async function load(): Promise<AppPage[]> {
    const summaries = (await registry.list()).filter((summary) => summary.liveVersion > 0 && !summary.screenId.includes('~') && !owners.has(summary.screenId));
    const lives = await Promise.all(summaries.map((summary) => registry.live(summary.screenId)));
    const studio = lives.flatMap((live) => {
      const page = live?.template.page;
      const module = page && owners.get(page.dataFrom);
      // A page whose data source is gone, or whose path a module took since, is not shown.
      if (!live || !page || !module || fixed.some((item) => item.path === page.path)) return [];
      return [studioPage(live.template.screenId, page, module)];
    });
    return [...fixed, ...studio.sort((a, b) => a.path.localeCompare(b.path))];
  }
  const cache = ttlCache(load, cacheMs);

  return {
    all: () => cache.get('all'),
    /** A studio page by its screen id, when it is published. */
    async studio(screenId: string) {
      return (await cache.get('all')).find((page) => page.source === 'studio' && page.screenId === screenId);
    },
    /** The module that owns a loader, if any. */
    ownerOf: (screenId: string) => owners.get(screenId),
    forget: () => cache.forget('all'),
  };
}
export type PageDirectory = ReturnType<typeof createPageDirectory>;

const studioPage = (screenId: string, page: PageInfo, module: string): AppPage => ({
  path: page.path,
  title: page.title,
  screenId,
  module,
  ...(page.requires && { requires: page.requires }),
  source: 'studio',
  hidden: page.hidden === true,
  dataFrom: page.dataFrom,
});

/**
 * What is wrong with a studio page's layout, before it is saved or published. Empty for a
 * layout with no `page` block that is not a studio page, and for a valid page.
 *
 * - A page shows data from a module loader, and asks for the permission that loader's page needs.
 * - Its path is not a module's, nor another published studio page's.
 * - Module screens and variants have no `page` block: their route is in module.json, or the default layout's.
 */
export async function pageProblems(
  template: ScreenTemplate,
  key: string,
  modules: readonly BffModule[],
  pages: PageDirectory,
  /** The default layout's live page, when this screen is already a studio page. */
  current?: PageInfo,
): Promise<string[]> {
  const page = template.page;
  if (!page) {
    if (current && !template.variant) return ['page: a studio page keeps its page block; change its path or title there'];
    return [];
  }
  if (template.variant) return ['page: a variant takes its page from the default layout; remove page from it'];
  if (pages.ownerOf(key)) return [`page: ${key} is a module screen; its route is in the module's module.json`];
  const problems: string[] = [];
  const source = dataSources(modules).find((item) => item.screenId === page.dataFrom);
  if (!source) problems.push(`page > dataFrom: no module loads data for "${page.dataFrom}"; choose one of ${dataSources(modules).map((item) => item.screenId).join(', ')}`);
  else if (source.requires && page.requires !== source.requires) {
    problems.push(`page > requires: data from ${source.screenId} needs the ${source.requires} permission; set requires to "${source.requires}"`);
  }
  const taken = (await pages.all()).find((item) => item.path === page.path && item.screenId !== key);
  if (taken) problems.push(`page > path: ${page.path} is already the ${taken.source === 'module' ? 'module' : 'studio'} page "${taken.title}"`);
  return problems;
}
