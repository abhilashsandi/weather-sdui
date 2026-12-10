import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ScreenTemplate } from '@weather-sdui/sdui-contract';

/**
 * Where stored screen layouts come from. Today: JSON files in each module's `screens/` folder.
 * Later: the screen registry (S3 for each version, DynamoDB for the live one), behind the same
 * interface, so nothing else changes.
 */
export interface ScreenStore {
  get(screenId: string): Promise<ScreenTemplate | undefined>;
}

const SCREEN_ID = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/;

/**
 * Reads `<screenId>.json` from the first folder that has it, on every request, so an edited
 * file shows on the next load without a restart. Each file is checked before use.
 */
export function createFileScreenStore(dirs: readonly string[]): ScreenStore {
  return {
    async get(screenId) {
      if (!SCREEN_ID.test(screenId)) return undefined;
      for (const dir of dirs) {
        let text: string;
        try {
          text = await readFile(join(dir, `${screenId}.json`), 'utf8');
        } catch {
          continue;
        }
        const template = ScreenTemplate.parse(JSON.parse(text));
        if (template.screenId !== screenId) throw new Error(`${screenId}.json holds "${template.screenId}"`);
        return template;
      }
      return undefined;
    },
  };
}
