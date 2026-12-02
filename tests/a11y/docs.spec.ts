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
