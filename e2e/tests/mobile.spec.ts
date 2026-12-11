import { expect, test } from '@playwright/test';
import { ZIP_OFF_REASON, ZIP_ON } from '../features';

/** The mobile app, run in a phone-sized browser through react-native-web, against the test BFF. */
const MOBILE = 'http://localhost:8090';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test('the mobile app draws the same server-driven screen and calls the BFF from its buttons', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/graphql') && request.method() === 'POST') calls.push(String(request.headers()['x-sdui-platform']));
  });
  await page.goto(MOBILE);
  await expect(page.getByText('Dallas, Texas')).toBeVisible();
  await expect(page.getByText('Right now')).toBeVisible();
  await expect(page.getByLabel(/^Temperature today, from/)).toBeVisible();

  await page.getByLabel('City').fill('Austin');
  await page.getByRole('button', { name: 'Show weather' }).click();
  await expect(page.getByText('Austin, Texas')).toBeVisible();
  await expect(page.getByText('Showing Austin')).toBeVisible();

  await page.getByRole('button', { name: 'Show in °C' }).click();
  await expect(page.getByRole('button', { name: 'Show in °F' })).toBeVisible();
  await page.getByRole('button', { name: 'Show as a table' }).click();
  await expect(page.getByText(/^\d+°C$/).first()).toBeVisible();

  // The app says it is the web build of the mobile app, so the BFF picks a version it can draw.
  expect(calls.length).toBeGreaterThanOrEqual(3);
  expect(new Set(calls)).toEqual(new Set(['web']));
});

test('the mobile app looks up a US zip code after choosing "Zip code"', async ({ page }) => {
  test.skip(!ZIP_ON, ZIP_OFF_REASON);
  await page.goto(MOBILE);
  await expect(page.getByText('Dallas, Texas')).toBeVisible();
  await page.getByRole('radio', { name: 'Zip code' }).click();
  await expect(page.getByLabel('City')).toBeHidden();
  await page.getByLabel('Zip code').fill('75201');
  await page.getByRole('button', { name: 'Show weather' }).click();
  await expect(page.getByText('Dallas, Texas (75201)')).toBeVisible();
  await expect(page.getByText('Showing 75201')).toBeVisible();

  await page.getByLabel('Zip code').fill('7520');
  await page.getByLabel('Zip code').press('Enter');
  await expect(page.getByText('Enter a 5-digit US zip code, such as 75201.')).toBeVisible();
});

test('the mobile app shows a notice for an unknown city', async ({ page }) => {
  await page.goto(MOBILE);
  await page.getByLabel('City').fill('Atlantis');
  await page.getByLabel('City').press('Enter');
  await expect(page.getByText('We could not find that city')).toBeVisible();
  await expect(page.getByText('Right now')).toBeHidden();
});

test('the mobile app covers old data with skeletons while a slow reply is on its way', async ({ page }) => {
  await page.goto(MOBILE);
  await expect(page.getByText('Dallas, Texas')).toBeVisible();
  await page.getByLabel('City').fill('Slowburg');
  await page.getByRole('button', { name: 'Show weather' }).click();
  await expect(page.getByTestId('skeleton').first()).toBeVisible();
  await expect(page.getByText(/Slowburg,/)).toBeVisible();
  await expect(page.getByTestId('skeleton')).toHaveCount(0);
});

test.describe('when the BFF never answers', () => {
  /** Past the app's 12-second limit for a call. */
  const PAST_LIMIT = 12_500;

  test('the first load ends in an error, and Try again recovers', async ({ page }) => {
    await page.clock.install();
    await page.route('**/graphql', () => {});
    const asked = page.waitForRequest('**/graphql');
    await page.goto(MOBILE);
    await asked;
    await expect(page.getByTestId('skeleton').first()).toBeVisible();
    await page.clock.fastForward(PAST_LIMIT);
    await expect(page.getByText('The screen could not be loaded')).toBeVisible();
    await expect(page.getByText('The BFF did not answer in time.')).toBeVisible();
    await expect(page.getByTestId('skeleton')).toHaveCount(0);

    await page.unroute('**/graphql');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Dallas, Texas')).toBeVisible();
  });

  test('a button gives up, and the weather comes back from behind its skeletons', async ({ page }) => {
    await page.clock.install();
    await page.goto(MOBILE);
    await expect(page.getByText('Dallas, Texas')).toBeVisible();
    await page.route('**/graphql', () => {});
    const asked = page.waitForRequest('**/graphql');
    await page.getByRole('button', { name: 'Show in °C' }).click();
    await asked;
    await expect(page.getByTestId('skeleton').first()).toBeVisible();
    await page.clock.fastForward(PAST_LIMIT);
    await expect(page.getByText('That did not work. Try again.')).toBeVisible();
    await expect(page.getByTestId('skeleton')).toHaveCount(0);
    await expect(page.getByText('Dallas, Texas')).toBeVisible();
  });
});
