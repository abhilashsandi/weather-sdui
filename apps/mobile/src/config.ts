import { RENDERER_VERSION } from '@weather-sdui/sdui-contract';
import { Platform } from 'react-native';

/**
 * Where the BFF is. On a phone the app calls it directly (there is no Next.js server in between).
 * The Android emulator reaches this computer at 10.0.2.2; a real phone needs this computer's
 * address on the network, set in EXPO_PUBLIC_BFF_URL.
 */
export const BFF_URL = process.env.EXPO_PUBLIC_BFF_URL ?? (Platform.OS === 'android' ? 'http://10.0.2.2:4200' : 'http://localhost:4200');

/** What this app tells the BFF about itself, so it gets a screen version it can draw. */
export const CLIENT = { platform: Platform.OS, rendererVersion: RENDERER_VERSION, appVersion: '0.1.0' };

export const CLIENT_HEADERS = {
  'x-sdui-platform': CLIENT.platform,
  'x-sdui-renderer': CLIENT.rendererVersion,
  'x-sdui-app-version': CLIENT.appVersion,
};
