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

test('setup and footer guides resolve to the deployed docs', async ({ page, request }) => {
  await page.goto('/');
  await page.locator('#agent').click();
  await page.locator('#start > summary').click();
  const setupGuide = page.getByRole('link', { name: 'Read setup guide' });
  for (const [host, anchor] of [
    ['Claude Code', 'claude-code'],
    ['Cursor', 'cursor'],
    ['Codex', 'codex'],
    ['OpenCode V2', 'opencode'],
  ]) {
    await page.getByRole('tab', { name: host }).click();
    await expect(setupGuide).toHaveAttribute('href', `/docs/hooks.html#${anchor}`);
    const response = await request.get('/docs/hooks.html');
    expect(await response.text()).toContain(`id="${anchor}"`);
  }

  const links = [
    page.getByRole('link', { name: 'Full integration guide' }),
    page.getByRole('link', { name: 'Try the human approval walkthrough' }),
    page.getByRole('link', { name: 'Read the security model' }),
    page.getByRole('link', { name: 'Read the coding-agent guide' }),
    page.getByRole('link', { name: 'Read the integration guide' }),
    page.getByRole('contentinfo').getByRole('link', { name: 'Getting started' }),
    page.getByRole('contentinfo').getByRole('link', { name: 'Security model' }),
    page.getByRole('contentinfo').getByRole('link', { name: 'Telemetry' }),
  ];
  for (const link of links) {
    const href = (await link.getAttribute('href'))!;
    expect(href).toMatch(/^\/docs\/.+\.html$/);
    expect(await link.getAttribute('target')).toBeNull();
    const response = await request.get(href);
    expect(response.ok(), href).toBe(true);
    expect(await response.text()).toContain('id="VPContent"');
  }
});

test('footer points to troubleshooting and the issue chooser', async ({ page }) => {
  await page.goto('/');
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('link', { name: 'Troubleshooting' })).toHaveAttribute(
    'href',
    '/docs/getting-started.html#troubleshooting',
  );
  await expect(footer.getByRole('link', { name: 'Report an issue' })).toHaveAttribute(
    'href',
    'https://github.com/shubhusion/Permiscope/issues/new/choose',
  );
});
