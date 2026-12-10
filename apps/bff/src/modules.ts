import type { BffModule } from '@weather-sdui/sdui-contract';
import { screensDir as weatherScreens, weatherModule } from '@weather-sdui/weather/bff';

/**
 * The modules this BFF serves. Adding a business area means adding it here, and nothing else
 * in the host changes: its schema, resolvers, screens and data come from the module.
 */
export const modules: BffModule[] = [weatherModule];

/** Where each module keeps its starting layouts, loaded into the screen registry once. */
export const screenDirs: string[] = [weatherScreens];
