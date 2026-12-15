import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ZIP_OFF_REASON, ZIP_ON } from '../features';

/**
 * Checks that are not about one feature: page titles, accessibility, what each screen looks like,
 * web vitals reporting and page weight.
 */
const STUDIO = 'http://localhost:3390';
const MOBILE = 'http://localhost:8090';

/** WCAG 2.2 AA, as the axe rules tag it. */
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Fails with the rule, its help text and the elements it found, so a report says what to fix. */
async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const found = violations.map((v) => `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.map((n) => n.target.join(' ')).join('\n  ')}`);
  expect(found, 'axe found WCAG 2.2 AA problems').toEqual([]);
}

test.describe('page titles', () => {
  test('each page names itself first', async ({ page }) => {
    const titles: [string, string][] = [
      ['/', 'Weather SDUI'],
      ['/weather', 'Weather · Weather SDUI'],
      ['/no-such-page', 'Page not found · Weather SDUI'],
      [STUDIO, 'Screens · Screen studio'],
      [`${STUDIO}/screens/weather.home`, 'Edit weather.home · Screen studio'],
    ];
    for (const [url, title] of titles) {
      await page.goto(url);
      await expect(page, url).toHaveTitle(title);
    }
  });
});

test.describe('accessibility, WCAG 2.2 AA with axe', () => {
  test('the website: start page, weather, a notice, and after a button press', async ({ page }) => {
    await page.goto('/');
    await expectAccessible(page);
    await page.goto('/weather');
    await expect(page.getByRole('heading', { name: 'Dallas, Texas' })).toBeVisible();
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Show in °C', exact: true }).click();
    await expect(page.locator('.ui-hero-value')).toHaveText('16°C');
    await expectAccessible(page);
    await page.goto('/weather?city=Atlantis');
    await expect(page.getByText('We could not find that city')).toBeVisible();
    await expectAccessible(page);
    if (ZIP_ON) {
      await page.goto('/weather?by=zip&zip=75201');
      await expect(page.getByRole('heading', { name: 'Dallas, Texas (75201)' })).toBeVisible();
      await expectAccessible(page);
    }
  });

  test('the mobile app in a browser', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(MOBILE);
    await expect(page.getByText('Dallas, Texas')).toBeVisible();
    await expectAccessible(page);
  });

  test('the studio: screen list and editor', async ({ page }) => {
    await page.goto(STUDIO);
    await expectAccessible(page);
    await page.goto(`${STUDIO}/screens/weather.home`);
    await expect(page.locator('.preview-frame').getByRole('heading', { name: 'Dallas, Texas' })).toBeVisible();
    await expectAccessible(page);
    // The outline, with an element's form open: hero has text props bound to live data.
    await page.getByRole('button', { name: 'Outline', exact: true }).click();
    await page.getByRole('list', { name: 'Page outline' }).getByRole('button', { name: /^hero / }).click();
    await expect(page.getByRole('region', { name: 'Element hero' })).toBeVisible();
    await expectAccessible(page);
  });

  test('the flag service\'s page, and the new pages behind flags', async ({ browser, page }) => {
    const context = await browser.newContext();
    const flags = await context.newPage();
    await flags.goto('http://localhost:4294/');
    await flags.getByLabel('Your name').fill('Axe');
    await flags.getByLabel('Admin token').fill('not the token');
    await flags.getByRole('button', { name: 'Sign in' }).click();
    await expect(flags.getByRole('alert')).toContainText('That is not the admin token.');
    await expectAccessible(flags);
    await flags.getByLabel('Admin token').fill('e2e-flags-admin-token-0123');
    await flags.getByRole('button', { name: 'Sign in' }).click();
    await expect(flags.getByText('Signed in as Axe')).toBeVisible();
    await expectAccessible(flags);
    await context.close();
    for (const path of ['/weather/alerts', '/weather/outlook']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
      await expectAccessible(page);
    }
  });
});

test.describe('what each screen looks like', () => {
  // The line under the screen names the layout's rev, which the studio tests change.
  const steady = { fullPage: true, animations: 'disabled', mask: [] as ReturnType<Page['locator']>[] } as const;

  test('weather.home on the website, with weather and with a notice', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/weather');
    await expect(page.getByRole('img', { name: /Temperature today/ })).toBeVisible();
    await expect(page).toHaveScreenshot('web-weather.png', { ...steady, mask: [page.locator('.call-log')] });
    await page.goto('/weather?city=Atlantis');
    await expect(page.getByText('We could not find that city')).toBeVisible();
    await expect(page).toHaveScreenshot('web-notice.png', { ...steady, mask: [page.locator('.call-log')] });
  });

  test('weather.home searched by zip code', async ({ page }) => {
    test.skip(!ZIP_ON, ZIP_OFF_REASON);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/weather?by=zip&zip=75201');
    await expect(page.getByRole('img', { name: /Temperature today/ })).toBeVisible();
    await expect(page).toHaveScreenshot('web-zip.png', { ...steady, mask: [page.locator('.call-log')] });
  });

  test('weather.home on a phone-sized website and in the mobile app', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/weather');
    await expect(page.getByRole('img', { name: /Temperature today/ })).toBeVisible();
    await expect(page).toHaveScreenshot('web-phone-weather.png', { ...steady, mask: [page.locator('.call-log')] });
    await page.goto(MOBILE);
    await expect(page.getByText('Dallas, Texas')).toBeVisible();
    await expect(page.getByTestId('skeleton')).toHaveCount(0);
    await expect(page).toHaveScreenshot('mobile-weather.png', steady);
  });
});

test.describe('speed', () => {
  test('a visit reports its web vitals with the screen id and version', async ({ page }) => {
    const sent: Record<string, unknown>[] = [];
    // Beacons are caught on the way out, to read what the browser sends; the BFF side has a unit test.
    await page.route('**/api/vitals', async (route) => {
      sent.push(JSON.parse(route.request().postDataBuffer()?.toString('utf8') ?? '{}'));
      await route.fulfill({ status: 204 });
    });
    await page.goto('/weather');
    await expect(page.getByRole('heading', { name: 'Dallas, Texas' })).toBeVisible();
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(page.getByText('Last call from the browser: POST /api/graphql refreshWeather, status 200')).toBeVisible();
    // Hiding the page is when the browser settles LCP, CLS and INP, so leave it.
    await page.goto('/');
    await expect.poll(() => sent.map((vital) => vital.name)).toEqual(expect.arrayContaining(['TTFB', 'FCP', 'LCP']));
    for (const vital of sent) {
      expect(vital).toMatchObject({ screenId: 'weather.home', path: '/weather' });
      expect(typeof vital.rev).toBe('string');
      expect(typeof vital.value).toBe('number');
    }
  });

  test('the weather page stays within its page weight budget', async ({ browser }) => {
    // A new browser context has nothing cached, like a first visit.
    const context = await browser.newContext();
    const page = await context.newPage();
    const loaded: Promise<{ type: string; bytes: number }>[] = [];
    page.on('requestfinished', (request) => {
      loaded.push(request.sizes().then((sizes) => ({ type: request.resourceType(), bytes: sizes.responseBodySize })));
    });
    await page.goto('/weather', { waitUntil: 'networkidle' });
    const all = await Promise.all(loaded);
    const kb = (type?: string) => Math.round(all.filter((item) => !type || item.type === type).reduce((sum, item) => sum + item.bytes, 0) / 1024);
    const sizes = { script: kb('script'), total: kb() };
    test.info().annotations.push({ type: 'page weight', description: `JavaScript ${sizes.script} KB, everything ${sizes.total} KB, as sent (compressed)` });
    // Budgets: 200 KB of JavaScript and 300 KB in all, as sent over the network.
    expect(sizes.script, `JavaScript is ${sizes.script} KB`).toBeLessThanOrEqual(200);
    expect(sizes.total, `the page is ${sizes.total} KB`).toBeLessThanOrEqual(300);
    await context.close();
  });
});
