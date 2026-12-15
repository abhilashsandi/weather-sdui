import { expect, test, type Page } from '@playwright/test';

/**
 * Personas: the demo sign-in picks one, and the BFF decides the rest. A guest ("Everyday") gets
 * the default layout and no station page; an Expert gets the expert variant, the station button
 * and the station page.
 */
const MOBILE = 'http://localhost:8090';
/** The account menu's button, named "Signed in as" and the persona, such as "Signed in as Expert". */
const persona = (page: Page) => page.getByRole('button', { name: /^Signed in as/ });

/** The open account menu: the list of personas, a form of buttons in a popover. */
const list = (page: Page) => page.locator('#persona-menu');

/**
 * Opens the account menu, and waits for it to finish sliding in. A click while it still moves can
 * land beside it, which closes it, as any click outside does.
 */
async function openMenu(page: Page) {
  await page.getByRole('button', { name: /^Signed in as/ }).click();
  const menu = page.locator('#persona-menu');
  await expect(menu).toBeVisible();
  await menu.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
}

/** Opens the account menu and chooses a persona, as a person would. */
async function signInAs(page: Page, label: string) {
  await openMenu(page);
  await list(page).getByRole('button', { name: new RegExp(`^${label}`) }).click();
  await expect(persona(page)).toHaveAccessibleName(`Signed in as ${label}`);
}

test('the website: a guest gets the default layout, and the station page is closed to them', async ({ page }) => {
  await page.goto('/weather');
  await expect(persona(page)).toHaveAccessibleName('Signed in as Everyday');
  await expect(page.getByText(/the default layout/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Station readings' })).toHaveCount(0);
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Station readings' })).toHaveCount(0);
  await page.goto('/weather/station?city=Dallas');
  await expect(page.getByText('needs another persona')).toBeVisible();
});

test('the website: signing in as Expert brings the expert variant, its button, the menu link and the station page', async ({ page }) => {
  await page.goto('/weather?city=Austin');
  await signInAs(page, 'Expert');
  await expect(page.getByText(/the expert variant/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'All readings now' })).toBeVisible();
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Station readings' })).toBeVisible();
  await page.getByRole('button', { name: 'Station readings' }).click();
  await expect(page).toHaveURL(/\/weather\/station\?.*city=Austin/);
  await expect(page.getByRole('heading', { name: 'Austin, Texas' })).toBeVisible();
  await expect(page.getByText('Feels like')).toBeVisible();
  // Back to a guest: the page closes again, and the home screen loses the button.
  await signInAs(page, 'Everyday');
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

test('the account menu: a popover of personas that works by keyboard, and without JavaScript', async ({ page, browser }) => {
  await page.goto('/weather');
  await expect(list(page)).toBeHidden();
  await persona(page).focus();
  await page.keyboard.press('Enter');
  await expect(list(page)).toBeVisible();
  // The persona signed in now is marked; Tab moves into the list.
  await expect(list(page).getByRole('button', { name: /^Everyday/ })).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('Tab');
  await expect(list(page).getByRole('button', { name: /^Everyday/ })).toBeFocused();
  // Escape closes it and gives focus back to the button.
  await page.keyboard.press('Escape');
  await expect(list(page)).toBeHidden();
  await expect(persona(page)).toBeFocused();
  // A click outside closes it too.
  await persona(page).click();
  await page.getByRole('heading', { name: 'Right now' }).click();
  await expect(list(page)).toBeHidden();

  // The menu is a plain form: with JavaScript off, choosing Expert still signs in and comes back to the page.
  const context = await browser.newContext({ javaScriptEnabled: false });
  const plain = await context.newPage();
  await plain.goto('/weather?city=Austin');
  await openMenu(plain);
  await plain.locator('#persona-menu').getByRole('button', { name: /^Expert/ }).click();
  await expect(plain).toHaveURL(/\/weather\?city=Austin$/);
  await expect(plain.getByRole('button', { name: 'Signed in as Expert' })).toBeVisible();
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
