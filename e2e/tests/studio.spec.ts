import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const STUDIO = 'http://localhost:3390';
const layout = JSON.parse(readFileSync(new URL('../../modules/weather/screens/weather.home.json', import.meta.url), 'utf8'));

/** Replaces everything in the studio's JSON editor. */
async function replaceJson(page: Page, text: string) {
  await page.getByRole('textbox', { name: 'Layout JSON' }).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(text);
}

/** True when the forecast section is drawn above "Right now" in the app. */
async function forecastFirst(page: Page) {
  await page.goto('/weather');
  const forecast = await page.getByRole('heading', { name: 'Next three days' }).boundingBox();
  const now = await page.getByRole('heading', { name: 'Right now' }).boundingBox();
  return forecast!.y < now!.y;
}

test('a layout edited in the studio reaches the app only when published, and rolls back', async ({ page }) => {
  await page.goto(STUDIO);
  await page.getByRole('link', { name: 'weather.home', exact: true }).click();
  const preview = page.locator('.preview-frame');
  await expect(preview.getByRole('heading', { name: 'Dallas, Texas' })).toBeVisible();

  const edited = structuredClone(layout);
  edited.spec.elements.page.children = ['hero', 'controls', 'notice', 'forecast', 'now'];
  await replaceJson(page, JSON.stringify(edited, null, 2));
  await page.getByLabel('What changed (optional)').fill('Forecast above Right now');
  await page.getByRole('button', { name: 'Save as draft' }).click();
  await expect(page.getByText('Saved version 2 as a draft. The app still shows version 1.')).toBeVisible();

  // A draft does not change the app.
  expect(await forecastFirst(page)).toBe(false);

  await page.goto(`${STUDIO}/screens/weather.home`);
  await page.getByRole('button', { name: 'Publish v2' }).click();
  await expect(page.getByText('Published. The app now shows version 2.')).toBeVisible();
  expect(await forecastFirst(page)).toBe(true);

  await page.goto(`${STUDIO}/screens/weather.home`);
  await page.getByRole('button', { name: 'Roll back to v1' }).click();
  await expect(page.getByText('Rolled back. The app now shows version 1.')).toBeVisible();
  // The change log is closed until asked for.
  await page.locator('summary', { hasText: 'change log' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'published version 1' })).toBeVisible();
  expect(await forecastFirst(page)).toBe(false);

  // Version 2 is no longer wanted: retire it; it can then never be published again.
  await page.goto(`${STUDIO}/screens/weather.home`);
  await page.getByRole('button', { name: 'Retire version 2' }).click();
  await expect(page.getByText('Retired version 2. No app is served it from now on.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish v2' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Roll back to v2' })).toHaveCount(0);
});

test('a component added from the list lands at the end of the page, ready to save', async ({ page }) => {
  await page.goto(`${STUDIO}/screens/weather.home`);
  const preview = page.locator('.preview-frame');
  const json = page.getByRole('textbox', { name: 'Layout JSON' });
  const add = page.getByRole('button', { name: 'Add', exact: true });
  await expect(preview.getByRole('heading', { name: 'Dallas, Texas' })).toBeVisible();

  await page.getByLabel('Add a component').selectOption('Text');
  await add.click();
  await expect(page.getByText('Added "text" at the end of the page.')).toBeVisible();
  // Drawn last, and brought into view in the JSON.
  await expect(preview.getByText('New text')).toBeVisible();
  await expect(json.getByText('"New text"')).toBeInViewport();

  // A second component of a kind that changes state works at once.
  await page.getByLabel('Add a component').selectOption('Choice');
  await add.click();
  await expect(preview.getByRole('radio', { name: 'First' })).toBeChecked();
  await preview.getByRole('radio', { name: 'Second' }).check();
  await expect(preview.getByRole('radio', { name: 'Second' })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Save as draft' })).toBeEnabled();

  // Undo in the editor takes the last one out.
  await json.focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(preview.getByRole('radio', { name: 'First' })).toHaveCount(0);
  await expect(preview.getByText('New text')).toBeVisible();

  // Nothing can be added to text that is not JSON.
  await replaceJson(page, '{ "screenId": ');
  await expect(add).toBeDisabled();
});

test('the outline adds, moves, changes and removes elements without the JSON', async ({ page }) => {
  await page.goto(`${STUDIO}/screens/weather.home`);
  const preview = page.locator('.preview-frame');
  await expect(preview.getByRole('heading', { name: 'Dallas, Texas' })).toBeVisible();
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  const rows = page.getByRole('list', { name: 'Page outline' });
  const names = () => rows.getByRole('listitem').locator('button > span:first-child').allTextContents();

  // Add: the new element is picked, last on the page, with its form open.
  await page.getByLabel('Add a component').selectOption('Text');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const element = page.getByRole('region', { name: 'Element text' });
  await expect(element).toBeVisible();
  expect((await names()).at(-1)).toBe('text');
  await expect(element.getByRole('button', { name: 'Move down' })).toHaveAttribute('aria-disabled', 'true');

  // Change its words and its colour.
  await element.getByRole('textbox', { name: 'Text' }).fill('Pack an umbrella');
  await element.getByLabel('Tone').selectOption('muted');
  await expect(preview.getByText('Pack an umbrella')).toHaveClass(/ui-tone-muted/);

  // Live data: pick a field by its path, see its value now, and see it in the preview.
  await element.getByRole('checkbox', { name: 'Live data for Text' }).check();
  const path = element.getByRole('combobox', { name: 'Text' });
  await path.fill('/weather/nowhere');
  await path.blur();
  await expect(element.getByRole('alert')).toContainText('There is no "/weather/nowhere"');
  await path.fill('/weather/place');
  await expect(element.getByText('Now: "Dallas, Texas"')).toBeVisible();
  await expect(preview.locator('p.ui-text', { hasText: 'Dallas, Texas' })).toBeVisible();

  // Move it up by keyboard, then into another element.
  const before = (await names()).filter((name) => name !== 'text');
  await element.getByRole('button', { name: 'Move up' }).focus();
  await page.keyboard.press('Enter');
  await expect(element.getByRole('button', { name: 'Move down' })).toHaveAttribute('aria-disabled', 'false');
  await element.getByLabel('Move into which element').selectOption('now');
  await element.getByRole('button', { name: 'Move into' }).click();
  await expect(rows.getByRole('button', { name: /^text .* in now$/ })).toBeVisible();

  // Undo twice: out of "now", then back at the end.
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await undo.click();
  await undo.click();
  expect(await names()).toEqual([...before, 'text']);

  // Remove: focus goes to a neighbour, not to the top of the page.
  await element.getByRole('button', { name: 'Remove' }).click();
  expect(await names()).toEqual(before);
  await expect(rows.locator('button[aria-pressed="true"]')).toBeFocused();
  await undo.click();
  expect(await names()).toEqual([...before, 'text']);

  // The same layout as JSON, at the same element.
  await rows.getByRole('button', { name: /^text / }).click();
  await element.getByRole('button', { name: 'Show in JSON' }).click();
  const json = page.getByRole('textbox', { name: 'Layout JSON' });
  await expect(json.getByText('"/weather/place"').last()).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Save as draft' })).toBeEnabled();

  // Typing in the JSON is never thrown away by the outline's Undo.
  await json.focus();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.insertText(' ');
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  await expect(undo).toBeDisabled();
});

test('the studio will not save a layout that breaks the contract', async ({ page }) => {
  await page.goto(`${STUDIO}/screens/weather.home`);
  const broken = structuredClone(layout);
  broken.spec.elements.hero.type = 'Marquee';
  await replaceJson(page, JSON.stringify(broken, null, 2));
  await expect(page.getByRole('heading', { name: 'Fix before saving' })).toBeVisible();
  await expect(page.getByText(/hero/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save as draft' })).toBeDisabled();

  await replaceJson(page, '{ "screenId": ');
  await expect(page.getByText(/^JSON:/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save as draft' })).toBeDisabled();
});

test('Gemini proposes a change into the editor; a person reviews and saves it', async ({ page }) => {
  await page.goto(`${STUDIO}/screens/weather.home`);
  const box = page.getByLabel('Describe the change');
  const propose = page.getByRole('button', { name: 'Propose change' });

  await box.fill('Add a video player');
  await propose.click();
  await expect(page.getByText('Gemini made no change: There is no video component in the catalog.')).toBeVisible();

  await box.fill('Make the banner a marquee');
  await propose.click();
  await expect(page.getByText(/refused by the contract check, so the editor is unchanged/)).toBeVisible();

  await box.fill('Move the forecast above Right now');
  await propose.click();
  await expect(page.getByText(/Moved the forecast above Right now\. \(1 edit by fake-gemini\)/)).toBeVisible();
  await expect(page.getByRole('heading', { name: "Gemini's proposal compared with the editor before it" })).toBeVisible();
  await expect(page.getByLabel('What changed (optional)')).toHaveValue('Gemini: Move the forecast above Right now');
  // The preview shows the proposal: the forecast above Right now.
  const preview = page.locator('.preview-frame');
  await expect(preview.getByRole('heading', { name: 'Right now' })).toBeVisible();
  // Tried until it holds: the preview is drawn again when the checked layout arrives.
  await expect(async () => {
    const forecast = await preview.getByRole('heading', { name: 'Next three days' }).boundingBox();
    const now = await preview.getByRole('heading', { name: 'Right now' }).boundingBox();
    expect(forecast!.y).toBeLessThan(now!.y);
  }).toPass({ timeout: 10_000 });

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText("Gemini's change was undone.")).toBeVisible();
  await expect(page.getByLabel('What changed (optional)')).toHaveValue('');
});

test('the editor lists the data a layout can bind to, including the raw report', async ({ page }) => {
  await page.goto(`${STUDIO}/screens/weather.home`);
  // Closed at first, so the layout and preview stay in view.
  await page.getByText('Data', { exact: true }).click();
  const data = page.getByRole('region', { name: 'Data' });
  const fields = data.getByRole('region', { name: 'Fields' });
  // The screen's state, with live values and a binding to copy.
  await expect(fields.getByRole('cell', { name: '/weather/temperature', exact: true })).toBeVisible();
  await data.getByLabel('Find a field').fill('weather/place');
  await expect(fields.getByRole('row')).toHaveCount(2);
  await expect(fields.getByRole('cell', { name: '"Dallas, Texas"' })).toBeVisible();
  // The backend's whole answer is there too, under /report, such as tomorrow's chance of thunder.
  await data.getByLabel('Find a field').fill('report/days/1/hours/5/thunderChance');
  await expect(fields.getByRole('cell', { name: '/report/days/1/hours/5/thunderChance', exact: true })).toBeVisible();
});
