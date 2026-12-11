import type { MobileModule } from '@weather-sdui/ui-native';
import { weatherMobile } from '@weather-sdui/weather/mobile';

/** The modules in this app. Adding one is an import here; the app needs nothing else from it. */
export const MODULES: readonly MobileModule[] = [weatherMobile];

/** Every page the modules offer, in order, from their module.json. */
export const ROUTES = MODULES.flatMap((module) => module.manifest.routes.map((route) => ({ ...route, module })));
export type AppRoute = (typeof ROUTES)[number];
