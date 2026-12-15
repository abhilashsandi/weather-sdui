import { expect, test } from '@playwright/test';

/**
 * A page can be opened by any of this computer's names, such as when a VPN or a proxy takes over
 * "localhost". Next.js calls itself localhost whatever the address bar says, so the checks that keep
 * other sites out must not refuse the site's own pages there.
 */
test('the studio, the website and the flag service work at 127.0.0.1', async ({ page }) => {
  await page.goto('http://127.0.0.1:3390/screens/weather.home');
  await expect(page.locator('.preview-frame').getByRole('heading', { name: 'Dallas, Texas' })).toBeVisible();

  await page.goto('http://127.0.0.1:3290/weather/alerts');
  await page.getByRole('button', { name: /Everyday/ }).first().click();
  // Not before the menu has finished sliding in: a click beside it closes it.
  await page.locator('#persona-menu').evaluate((menu) => Promise.all(menu.getAnimations().map((animation) => animation.finished)));
  await page.getByRole('button', { name: /Expert/ }).click();
  // Signed in, and back on the same page.
  await expect(page.getByRole('link', { name: 'Station readings' })).toBeVisible();
  await expect(page).toHaveURL(/127\.0\.0\.1:3290\/weather\/alerts/);

  await page.goto('http://127.0.0.1:4294');
  await page.getByLabel('Your name').fill('Ana');
  await page.getByLabel('Admin token').fill('e2e-flags-admin-token-0123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Signed in as Ana')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('other sites are still refused, also one whose name was pointed at this computer', async ({ request }) => {
  const studio = 'http://127.0.0.1:3390/api/admin';
  const ask = (headers: Record<string, string>) => request.post(studio, { headers, data: { query: '{ personas { id } }' } }).then((reply) => reply.status());
  expect(await ask({ origin: 'http://127.0.0.1:3390' })).toBe(200);
  expect(await ask({ origin: 'http://evil.test' })).toBe(403);
  expect(await ask({ origin: 'http://127.0.0.1:9999' })).toBe(403);
  expect(await ask({ origin: 'http://evil.test:3390', host: 'evil.test:3390' })).toBe(403);
  expect(await ask({})).toBe(403);
  const signIn = await request.post('http://127.0.0.1:3290/api/auth/sign-in', { headers: { origin: 'http://evil.test' }, form: { persona: 'expert' } });
  expect(signIn.status()).toBe(403);
});
