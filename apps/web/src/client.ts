import { RENDERER_VERSION } from '@weather-sdui/sdui-contract';

/**
 * What this app tells the BFF about itself, so it gets a screen version it can draw: in the
 * `ctx` of a screen query, and as headers on calls from the browser.
 */
export const CLIENT = { platform: 'web', rendererVersion: RENDERER_VERSION };

export const CLIENT_HEADERS = { 'x-sdui-platform': CLIENT.platform, 'x-sdui-renderer': CLIENT.rendererVersion };
