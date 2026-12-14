import type { MobileModule } from '@weather-sdui/ui-native';
import { weatherMobile } from '@weather-sdui/weather/mobile';

/** The modules in this app. Adding one is an import here; the app needs nothing else from it. */
export const MODULES: readonly MobileModule[] = [weatherMobile];

/** A page the app can open: the screen it shows, and the module whose mutations its actions call. */
export interface AppRoute {
  path: string;
  title: string;
  screen: string;
  requires?: string | undefined;
  /** Left out of the tabs; a link to it still opens it. */
  hidden?: boolean;
  module: MobileModule;
}

/** Every page the modules offer, in order, from their module.json: what the app shows until the BFF lists its pages. */
export const ROUTES: AppRoute[] = MODULES.flatMap((module) =>
  module.manifest.routes.filter((route) => route.flag?.default !== false).map(({ path, title, screen, requires }) => ({ path, title, screen, requires, module })),
);

/** The BFF's page list as routes. A page of a module this app does not have is left out. */
export const routesFrom = (pages: readonly { path: string; title: string; screenId: string; module: string; requires: string | null; hidden: boolean }[]): AppRoute[] =>
  pages.flatMap((page) => {
    const module = MODULES.find((candidate) => candidate.manifest.id === page.module);
    return module ? [{ path: page.path, title: page.title, screen: page.screenId, requires: page.requires ?? undefined, hidden: page.hidden, module }] : [];
  });
