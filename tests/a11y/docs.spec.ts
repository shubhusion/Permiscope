import { expect, test } from '@playwright/test';

test('landing Docs opens the guides and supports keyboard search', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Docs', exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/$/);
  await expect(page.getByRole('heading', { name: 'Documentation index' })).toBeVisible();

  await page.keyboard.press('Control+k');
  const search = page.locator('input[type="search"]');
  await expect(search).toBeFocused();
  await search.fill('Concurrency Model');
  await expect(page.locator('.VPLocalSearchBox .result').first()).toBeVisible();
  await search.press('Enter');
  await expect(page).toHaveURL(/\/docs\/concurrency-model\.html(?:#.*)?$/);
});

test('all eight guide sections have direct routes and a canonical sitemap', async ({ request }) => {
  for (const guide of [
    'core-concepts',
    'getting-started',
    'hooks',
    'policy-engine',
    'integrations',
    'audit-logging',
    'hosting',
    'adr/README',
  ]) {
    const response = await request.get(`/docs/${guide}.html`);
    expect(response.ok(), guide).toBe(true);
    expect(await response.text()).toContain('id="VPContent"');
  }
  const sitemap = await request.get('/docs/sitemap.xml');
  expect(sitemap.ok()).toBe(true);
  expect(await sitemap.text()).toContain(
    '<loc>https://shubhusion.github.io/Permiscope/docs/getting-started.html</loc>',
  );
});

test('docs use the shared palette in both appearances', async ({ page }) => {
  await page.goto('/docs/');
  await expect(page.getByRole('heading', { name: 'Most-used guides' })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Getting started', exact: true }).first(),
  ).toBeVisible();

  const appearance = page.getByRole('switch', { name: 'Appearance' }).first();
  await expect(appearance).toBeVisible();
  if (await page.locator('html').evaluate((node) => node.classList.contains('dark'))) {
    await appearance.click();
  }
  const styles = () =>
    page.locator('body').evaluate((node) => {
      const style = getComputedStyle(node);
      return { background: style.backgroundColor, color: style.color, font: style.fontFamily };
    });
  await expect
    .poll(styles)
    .toMatchObject({ background: 'rgb(247, 248, 250)', color: 'rgb(23, 32, 51)' });
  await expect.poll(async () => (await styles()).font).toContain('IBM Plex Sans');
  await appearance.focus();
  await page.keyboard.press('Space');
  await expect
    .poll(styles)
    .toMatchObject({ background: 'rgb(17, 24, 39)', color: 'rgb(239, 243, 249)' });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
