import type { WebModule } from '@weather-sdui/ui-web';
import { weatherWeb } from '@weather-sdui/weather/web';

/**
 * The modules this web app shows. Adding a business area means adding it here (and its CSS in
 * app/modules.css); menus, routes, mutations and widgets come from the module itself.
 */
export const modules: WebModule[] = [weatherWeb];

/** Every page the modules declare, with the module that owns it. */
export const routes = modules.flatMap((module) => module.manifest.routes.map((route) => ({ ...route, module: module.manifest.id })));

export const moduleById = (id: string) => modules.find((module) => module.manifest.id === id);
