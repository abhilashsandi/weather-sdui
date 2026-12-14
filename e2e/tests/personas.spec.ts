import { expect, test, type Page } from '@playwright/test';

/**
 * Personas: the demo sign-in picks one, and the BFF decides the rest. A guest ("Everyday") gets
 * the default layout and no station page; an Expert gets the expert variant, the station button
 * and the station page.
 */
const MOBILE = 'http://localhost:8090';
const persona = (page: Page) => page.getByLabel('Signed in as');

test('the website: a guest gets the default layout, and the station page is closed to them', async ({ page }) => {
  await page.goto('/weather');
  await expect(persona(page)).toHaveValue('everyday');
  await expect(page.getByText(/the default layout/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Station readings' })).toHaveCount(0);
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Station readings' })).toHaveCount(0);
  await page.goto('/weather/station?city=Dallas');
  await expect(page.getByText('needs another persona')).toBeVisible();
});

test('the website: signing in as Expert brings the expert variant, its button, the menu link and the station page', async ({ page }) => {
  await page.goto('/weather?city=Austin');
  await persona(page).selectOption('expert');
  await expect(page.getByText(/the expert variant/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'All readings now' })).toBeVisible();
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Station readings' })).toBeVisible();
  await page.getByRole('button', { name: 'Station readings' }).click();
  await expect(page).toHaveURL(/\/weather\/station\?.*city=Austin/);
  await expect(page.getByRole('heading', { name: 'Austin, Texas' })).toBeVisible();
  await expect(page.getByText('Feels like')).toBeVisible();
  // Back to a guest: the page closes again, and the home screen loses the button.
  await persona(page).selectOption('everyday');
  await expect(page.getByText('needs another persona')).toBeVisible();
});

test('the phone app: the same personas, with a bearer token instead of a cookie', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await context.newPage();
  const auth: (string | undefined)[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/graphql') && request.method() === 'POST') auth.push(request.headers().authorization);
  });
  await page.goto(MOBILE);
  await expect(page.getByText('Dallas, Texas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Station readings' })).toHaveCount(0);
  await page.getByRole('radio', { name: 'Expert' }).click();
  await expect(page.getByText('All readings now')).toBeVisible();
  await page.getByRole('button', { name: 'Station readings' }).click();
  await expect(page.getByText('Feels like')).toBeVisible();
  expect(auth.some((value) => value?.startsWith('Bearer '))).toBe(true);
  await context.close();
});

test('the studio lists the expert variant as its own screen and previews it as an Expert', async ({ page }) => {
  await page.goto('http://localhost:3390');
  await expect(page.getByText('expert variant')).toBeVisible();
  await page.getByRole('link', { name: 'weather.home~expert', exact: true }).click();
  const preview = page.locator('.preview-frame');
  await expect(page.getByLabel('Preview as persona')).toHaveValue('expert');
  await expect(preview.getByRole('button', { name: 'Station readings' })).toBeVisible();
  // As a guest, the same layout loses the Expert-only button.
  await page.getByLabel('Preview as persona').selectOption('everyday');
  await expect(preview.getByRole('heading', { name: 'All readings now' })).toBeVisible();
  await expect(preview.getByRole('button', { name: 'Station readings' })).toHaveCount(0);
});
