import { test, expect } from '@playwright/test';

test('landing loads no third-party font resources', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();

  const external = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .filter((name) => /fonts\.googleapis\.com|fonts\.gstatic\.com/.test(name)),
  );
  expect(external).toEqual([]);
});

test('page includes structured data and social image dimensions', async ({ page }) => {
  await page.goto('/');

  const meta = await page.evaluate(() => ({
    structured: document.querySelector('script[type="application/ld+json"]')?.textContent ?? '',
    width: document.querySelector('meta[property="og:image:width"]')?.getAttribute('content'),
    height: document.querySelector('meta[property="og:image:height"]')?.getAttribute('content'),
    noscript: Boolean(document.querySelector('noscript')),
  }));

  expect(meta.structured).toContain('SoftwareApplication');
  expect(meta.width).toBe('1200');
  expect(meta.height).toBe('630');
  expect(meta.noscript).toBe(true);
});

test('robots and sitemap are served', async ({ page }) => {
  const robots = await page.request.get('/robots.txt');
  expect(robots.ok()).toBe(true);
  expect(await robots.text()).toContain('Sitemap:');

  const sitemap = await page.request.get('/sitemap.xml');
  expect(sitemap.ok()).toBe(true);
  expect(await sitemap.text()).toContain('https://shubhusion.github.io/Permiscope/');
});
