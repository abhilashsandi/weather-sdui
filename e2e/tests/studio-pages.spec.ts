import { expect, test } from '@playwright/test';

/**
 * A page made in the studio, with no code and no app release: a route, a menu title and data a
 * module already loads. It needs the Expert persona, because its data (the station readings)
 * does, so the guest pages the other tests and screenshots use do not change.
 */
const STUDIO = 'http://localhost:3390';
const MOBILE = 'http://localhost:8090';

test('a page made in the studio reaches the menus and its own address only when published', async ({ page }) => {
  await page.goto(STUDIO);
  await page.getByRole('link', { name: 'New page' }).click();
  await page.getByLabel('Title, as the menu shows it').fill('Readings');
  await page.getByLabel('Data from').selectOption('weather.station');
  // The data needs a permission, so the page does too.
  await expect(page.getByText('This data needs the weather.station permission')).toBeVisible();
  await expect(page.getByLabel('Address')).toHaveValue('/weather/readings');
  await expect(page.getByLabel('Screen id in the registry')).toHaveValue('weather.readings');
  await page.getByRole('button', { name: 'Make page' }).click();

  await expect(page).toHaveURL(/\/screens\/weather\.readings$/);
  await expect(page.getByText('Not live yet')).toBeVisible();
  await expect(page.getByText('A studio page at /weather/readings')).toBeVisible();
  // A copy of the station layout, filled with the station's data, as an Expert would get it.
  await page.getByLabel('Preview as persona').selectOption('expert');
  await expect(page.locator('.preview-frame').getByText('Feels like')).toBeVisible();

  // Still a draft: the website has no such page yet.
  const site = await page.context().newPage();
  await site.goto('/weather');
  await site.getByRole('button', { name: /^Signed in as/ }).click();
  await site.locator('#persona-menu').getByRole('button', { name: /^Expert/ }).click();
  await expect(site.getByRole('button', { name: 'Signed in as Expert' })).toBeVisible();
  await expect(site.getByRole('navigation').getByRole('link', { name: 'Readings', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Publish v1' }).click();
  await expect(page.getByText('Published. The app now shows version 1.')).toBeVisible();

  await site.goto('/weather');
  await site.getByRole('navigation').getByRole('link', { name: 'Readings', exact: true }).click();
  await expect(site).toHaveURL(/\/weather\/readings$/);
  await expect(site).toHaveTitle(/^Readings/);
  await expect(site.getByText('Feels like')).toBeVisible();
  // A guest gets neither the menu entry nor the page.
  await site.getByRole('button', { name: /^Signed in as/ }).click();
  await site.locator('#persona-menu').getByRole('button', { name: /^Everyday/ }).click();
  await expect(site.getByText('needs another persona')).toBeVisible();
  await expect(site.getByRole('navigation').getByRole('link', { name: 'Readings', exact: true })).toHaveCount(0);

  // The studio lists it as a studio page.
  await page.goto(STUDIO);
  await expect(page.getByText('Studio page /weather/readings, data from weather.station')).toBeVisible();
});

// Runs after the test above, which published the page in the shared test BFF.
test('the phone app gets the studio page in its menu from the BFF, without a new release', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await context.newPage();
  await page.goto(MOBILE);
  await expect(page.getByText('Dallas, Texas')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Readings', exact: true })).toHaveCount(0);
  await page.getByRole('radio', { name: 'Expert' }).click();
  await page.getByRole('tab', { name: 'Readings', exact: true }).click();
  await expect(page.getByText('Feels like')).toBeVisible();
  await context.close();
});

// Runs after the tests above, on the page they published.
test('a studio page can be hidden from the menus, taken down and deleted', async ({ page }) => {
  const site = await page.context().newPage();
  const menuLink = () => site.getByRole('navigation').getByRole('link', { name: 'Readings', exact: true });
  await site.goto('/weather');
  await site.getByRole('button', { name: /^Signed in as/ }).click();
  await site.locator('#persona-menu').getByRole('button', { name: /^Expert/ }).click();
  await expect(menuLink()).toBeVisible();

  await page.goto(`${STUDIO}/screens/weather.readings`);
  const panel = page.getByRole('region', { name: 'In the apps' });
  await expect(panel).toContainText('It is in the menus as "Readings"');
  await panel.getByRole('button', { name: 'Hide from menus' }).click();
  await expect(page.getByText('Hidden from the menus, as version 2. Its address still works.')).toBeVisible();
  // Out of the menu, but the address still opens it.
  await site.goto('/weather');
  await expect(menuLink()).toHaveCount(0);
  await site.goto('/weather/readings');
  await expect(site.getByText('Feels like')).toBeVisible();

  await panel.getByRole('button', { name: 'Show in menus' }).click();
  await expect(page.getByText('Back in the menus, as version 3.')).toBeVisible();
  await site.goto('/weather');
  await expect(menuLink()).toBeVisible();

  // Taken down: in no menu, and its address finds nothing.
  page.once('dialog', (dialog) => void dialog.accept());
  await panel.getByRole('button', { name: 'Take down' }).click();
  await expect(page.getByText('Taken down. No app shows the page now.')).toBeVisible();
  await site.goto('/weather/readings');
  await expect(site.getByRole('heading', { name: 'There is no such page' })).toBeVisible();
  await expect(menuLink()).toHaveCount(0);

  // Deleted: gone from the studio's list too.
  page.once('dialog', (dialog) => void dialog.accept());
  await panel.getByRole('button', { name: 'Delete page' }).click();
  await expect(page).toHaveURL(`${STUDIO}/`);
  await expect(page.getByRole('link', { name: 'weather.readings', exact: true })).toHaveCount(0);
});
