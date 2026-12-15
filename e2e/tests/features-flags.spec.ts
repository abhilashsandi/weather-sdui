import { expect, test, type Page } from '@playwright/test';

/**
 * Searching by airport and by latitude and longitude, and turning each search on or off on the
 * flag service's own page: a flag the BFF reads through OpenFeature on every request. Each test leaves the flags as it found them, so other tests see every search.
 */
const FLAGS = 'http://localhost:4294';
const choices = (page: Page) => page.getByRole('group', { name: 'Search by' });
const show = (page: Page) => page.getByRole('button', { name: 'Show weather', exact: true });

/** Signs in on the flag service's own page. */
async function signInToFlags(page: Page, at = FLAGS) {
  await page.goto(at);
  await page.getByLabel('Your name').fill('Ana');
  await page.getByLabel('Admin token').fill('e2e-flags-admin-token-0123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Signed in as Ana')).toBeVisible();
}

test('searches by airport code, keeping the code in the address', async ({ page }) => {
  await page.goto('/weather');
  await choices(page).getByRole('radio', { name: 'Airport' }).check();
  await page.getByRole('textbox', { name: 'Airport code' }).fill('dfw');
  await show(page).click();
  await expect(page.getByRole('heading', { name: 'DFW · Dallas, Texas' })).toBeVisible();
  await expect(page).toHaveURL(/by=airport&airport=DFW/);
  // A code that is not 3 letters is refused with the airport's own words.
  await page.getByRole('textbox', { name: 'Airport code' }).fill('D1');
  await show(page).click();
  await expect(page.getByText('Enter a 3-letter airport code, such as DFW.')).toBeVisible();
});

test('searches by latitude and longitude, however they are typed', async ({ page }) => {
  await page.goto('/weather');
  await choices(page).getByRole('radio', { name: 'Lat/lon' }).check();
  await page.getByRole('textbox', { name: 'Latitude, longitude' }).fill(' 32.780, -96.80 ');
  await show(page).click();
  await expect(page.getByRole('heading', { name: 'Dallas, Texas (32.78, -96.8)' })).toBeVisible();
  await expect(page).toHaveURL(/by=coords&coords=32\.78%2C-96\.8/);
});

test('turns a search off and on again on the flag service\'s own page, and the website follows on its next request', async ({ browser }) => {
  // The flag service's page asks for a name and its admin token.
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInToFlags(page);
  const row = page.getByRole('row', { name: /Weather by airport/ });
  await expect(row).toContainText('Not set');

  await row.getByRole('button', { name: 'Weather by airport: Off' }).click();
  await expect(page.getByRole('status')).toHaveText('Weather by airport is off for everyone, from the apps\' next request.');
  await expect(row.getByRole('button', { name: 'Weather by airport: Off' })).toHaveAttribute('aria-pressed', 'true');
  const site = await context.newPage();
  await site.goto('http://localhost:3290/weather');
  await expect(choices(site).getByRole('radio')).toHaveCount(3);
  await expect(choices(site).getByRole('radio', { name: 'Airport' })).toHaveCount(0);
  // A link to the search that is off opens the first one that is on.
  await site.goto('http://localhost:3290/weather?by=airport&airport=DFW');
  await expect(choices(site).getByRole('radio', { name: 'City' })).toBeChecked();

  // Back to the app's default: the flag is removed, and the change log says who did what.
  await row.getByRole('button', { name: 'Weather by airport: App default' }).click();
  await expect(page.getByRole('status')).toHaveText('Weather by airport is back to each app\'s default.');
  await expect(page.getByRole('listitem').filter({ hasText: 'Ana turned off weather-by-airport' })).toBeVisible();
  await site.goto('http://localhost:3290/weather');
  await expect(choices(site).getByRole('radio')).toHaveCount(4);
  await context.close();
});

test('shows the flagged pages that are on, and a page that is off only once its flag is turned on', async ({ browser }) => {
  const context = await browser.newContext();
  const site = await context.newPage();
  const menu = () => site.getByRole('navigation', { name: 'Main navigation' });
  await site.goto('http://localhost:3290/weather');
  // On unless turned off: the alerts and outlook pages.
  await menu().getByRole('link', { name: 'Weather alerts' }).click();
  await expect(site.getByRole('heading', { name: 'Weather alerts' })).toBeVisible();
  await expect(site.getByText('No weather alerts for the next three days.')).toBeVisible();
  await menu().getByRole('link', { name: '3-day outlook' }).click();
  await expect(site.getByRole('heading', { name: 'Tomorrow' })).toBeVisible();
  // Off unless turned on: About is in no menu, and its address finds nothing.
  await expect(menu().getByRole('link', { name: 'About' })).toHaveCount(0);
  await site.goto('http://localhost:3290/weather/about');
  await expect(site.getByRole('heading', { name: 'There is no such page' })).toBeVisible();

  const flags = await context.newPage();
  await signInToFlags(flags);
  await flags.getByRole('button', { name: 'About page: On' }).click();
  await expect(flags.getByRole('status')).toHaveText('About page is on for everyone, from the apps\' next request.');
  await site.goto('http://localhost:3290/weather');
  await menu().getByRole('link', { name: 'About' }).click();
  await expect(site.getByRole('heading', { name: 'About this app' })).toBeVisible();

  await flags.getByRole('button', { name: 'About page: App default' }).click();
  await site.goto('http://localhost:3290/weather');
  await expect(menu().getByRole('link', { name: 'About' })).toHaveCount(0);
  await context.close();
});

test('the place searched on the weather page carries to the other weather pages through the menu', async ({ page }) => {
  await page.goto('/weather');
  await choices(page).getByRole('radio', { name: 'Airport' }).check();
  await page.getByRole('textbox', { name: 'Airport code' }).fill('dfw');
  await show(page).click();
  await expect(page.getByRole('heading', { name: 'DFW · Dallas, Texas' })).toBeVisible();
  const menu = page.getByRole('navigation', { name: 'Main navigation' });
  await menu.getByRole('link', { name: 'Weather alerts' }).click();
  await expect(page).toHaveURL(/\/weather\/alerts\?by=airport&airport=DFW/);
  await expect(page.getByText('DFW · Dallas, Texas')).toBeVisible();
  await menu.getByRole('link', { name: '3-day outlook' }).click();
  await expect(page).toHaveURL(/\/weather\/outlook\?by=airport&airport=DFW/);
  await expect(page.getByText('DFW · Dallas, Texas')).toBeVisible();
  // And back: the weather page opens on the same search.
  await menu.getByRole('link', { name: 'Weather', exact: true }).click();
  await expect(choices(page).getByRole('radio', { name: 'Airport' })).toBeChecked();
});

test('the phone app keeps the place when moving between weather tabs', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const phone = await context.newPage();
  await phone.goto('http://localhost:8090');
  await expect(phone.getByText('Dallas, Texas')).toBeVisible();
  await phone.getByRole('textbox', { name: 'City' }).fill('Austin');
  await phone.getByRole('button', { name: 'Show weather', exact: true }).click();
  await expect(phone.getByText('Austin, Texas')).toBeVisible();
  await phone.getByRole('tab', { name: 'Weather alerts' }).click();
  await expect(phone.getByText('Austin, Texas')).toBeVisible();
  await context.close();
});
