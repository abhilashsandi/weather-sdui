import { expect, test, type Page } from '@playwright/test';

const field = (page: Page) => page.getByRole('textbox', { name: 'City' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('the page is rendered on the server from the stored layout and the weather data', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Weather', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dallas, Texas' })).toBeVisible();
  await expect(page.getByText('Sunny, feels like 54°F')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(3);
  await expect(page.getByRole('img', { name: /Temperature today/ })).toBeVisible();
  await expect(page.getByText(/Rendered on the server/)).toBeVisible();
});

test('buttons call the BFF, which answers with a new screen', async ({ page }) => {
  await page.goto('/weather');
  const calls: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/api/graphql')) calls.push(request.postDataJSON()?.query ?? '');
  });
  await field(page).fill('Austin');
  await button(page, 'Show weather').click();
  await expect(page.getByRole('heading', { name: 'Austin, Texas' })).toBeVisible();
  // One call: the mutation's new screen carries the hourly chart too, so nothing else is asked.
  await expect(page.getByRole('img', { name: /Temperature today/ })).toBeVisible();
  expect(calls).toHaveLength(1);
  expect(calls[0]).toContain('changeCity');
  await expect(page.getByText('Showing Austin')).toBeVisible();
  await expect(page).toHaveURL(/city=Austin/);
  await expect(page.getByText('Last call from the browser: POST /api/graphql changeCity, status 200')).toBeVisible();

  await button(page, 'Show in °C').click();
  await expect(page.locator('.ui-hero-value')).toHaveText('16°C');
  await expect(page.getByRole('img', { name: /°C/ })).toBeVisible();
  await button(page, 'Refresh').click();
  await expect(page.getByText('Weather updated')).toBeVisible();
});

test('an unknown city, an outage and bad input show a notice instead of weather', async ({ page }) => {
  await page.goto('/weather?city=Atlantis');
  await expect(page.getByText('We could not find that city')).toBeVisible();
  await expect(page.getByText('Next three days')).toHaveCount(0);
  await expect(page.getByText('Today, hour by hour')).toHaveCount(0);

  await field(page).fill('Outage');
  await field(page).press('Enter');
  await expect(page.getByText('Weather is unavailable right now')).toBeVisible();

  await field(page).fill('<script>');
  await button(page, 'Show weather').click();
  await expect(page.getByText('Use letters, spaces, commas and hyphens only.')).toBeVisible();
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the weather still shows', async ({ page }) => {
    await page.goto('/weather?city=Dallas&units=C');
    await expect(page.locator('.ui-hero-value')).toHaveText('16°C');
    await expect(page.getByText('Next three days')).toBeVisible();
  });
});

test('fits a phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/weather');
  await expect(page.getByRole('heading', { name: 'Dallas, Texas' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
