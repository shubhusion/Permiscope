import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const pages = [
  { name: 'landing', path: '/' },
  { name: 'console', path: '/#/console/overview' },
];

for (const { name, path } of pages) {
  test(`${name} has no WCAG 2.x A/AA violations`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });
}

test('the skip link is the first keyboard stop on the landing page', async ({ page }) => {
  await page.goto('/');
  const skipLink = page.getByRole('link', { name: /skip to main content/i });
  await expect(skipLink).toBeAttached();
  await page.keyboard.press('Tab');
  await expect(skipLink).toBeFocused();
});

test('quick start command buttons copy the install and demo commands', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/#start');

  await page
    .locator('#start')
    .getByRole('button', { name: /Copy npm install command/i })
    .click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    'npm install --save-dev --save-exact permiscope@latest',
  );

  await page
    .locator('#demo')
    .getByRole('button', { name: /Copy demo command/i })
    .click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    'npx permiscope@latest --demo',
  );
});

test('install tabs and copy buttons work with the keyboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/#start');

  const quickstart = page.locator('#start');
  await quickstart.getByRole('tab', { name: 'pnpm' }).click();
  await expect(quickstart.getByRole('tab', { name: 'pnpm' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  await page.keyboard.press('ArrowRight');
  await expect(quickstart.getByRole('tab', { name: 'yarn' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  await quickstart.getByRole('button', { name: /Copy yarn install command/i }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('yarn add --dev --exact permiscope@latest');
});

test('sample approval shows both audit outcomes and can reset', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Try a sample approval' }).click();
  const sample = page.getByRole('region', { name: 'Review a report export' });
  await expect(sample.getByText('Simulation', { exact: true })).toBeVisible();
  const approve = sample.getByRole('button', { name: 'Approve sample' });
  await approve.focus();
  await page.keyboard.press('Enter');
  const result = sample.getByText('The simulated export completed.', { exact: false });
  await expect(result).toBeFocused();
  const record = sample.getByLabel('Sample audit record');
  await expect(record).toContainText('export_report');
  await expect(record).toContainText('Approval required');
  await expect(sample.getByText('completed', { exact: true })).toBeVisible();
  await expect(sample.getByRole('link', { name: 'Verify a real audit record' })).toHaveAttribute(
    'href',
    '/docs/approval-starter.html#verify-the-evidence',
  );
  await sample.getByRole('button', { name: 'Reset simulation' }).click();
  await expect(approve).toBeFocused();
  await sample.getByRole('button', { name: 'Reject sample' }).click();
  await expect(sample.getByText('failed_before_execution', { exact: true })).toBeVisible();

  await sample.getByRole('link', { name: 'Explore sample decisions' }).click();
  await expect(page).toHaveURL(/#\/console\/scenario$/);
  await expect(page.getByRole('heading', { name: 'Rogue agent' })).toBeVisible();
});

test('landing dark mode is keyboard accessible, persistent, and readable on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/');
  const landing = page.locator('.landing');
  const toggle = page.getByRole('button', { name: 'Dark mode', exact: true });
  await expect(landing).toHaveAttribute('data-theme', 'light');

  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(landing).toHaveCSS('background-color', 'rgb(17, 24, 39)');
  await page.reload();
  await expect(landing).toHaveAttribute('data-theme', 'dark');
  await expect(toggle).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.locator('#agent').click();
  await page.locator('#start > summary').click();
  await page.getByText('Preview prompt', { exact: true }).click();
  await expect(landing.locator('.prompt-preview pre.shiki')).toBeVisible();
  const colors = await landing
    .locator('.code-panel .shiki .line span')
    .first()
    .evaluate((token) => {
      const style = getComputedStyle(token);
      return { rendered: style.color, dark: style.getPropertyValue('--shiki-dark').trim() };
    });
  expect(colors.dark).toMatch(/^#[\da-f]{6}$/i);
  const rgb = colors.dark
    .slice(1)
    .match(/../g)!
    .map((channel) => parseInt(channel, 16));
  expect(colors.rendered).toBe(`rgb(${rgb.join(', ')})`);

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);

  await toggle.click();
  await expect(landing).toHaveAttribute('data-theme', 'light');
});

test('walkthrough links to the receipt and original decision report', async ({ page, request }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Watch the 36-second demo' }).click();
  await expect(
    page.getByRole('heading', { name: 'Should the agent export this report?' }),
  ).toBeVisible();
  const src = await page.locator('video').getAttribute('src');
  expect(src).toBe('permiscope.mp4');
  const video = await request.get(new URL(src!, page.url()).href);
  expect(video.ok()).toBe(true);
  expect((await video.body()).subarray(4, 8).toString()).toBe('ftyp');
  await page.locator('summary').click();
  await expect(page.getByText('A separate Claude Code test', { exact: false })).toBeVisible();
  await page.getByRole('link', { name: 'View a sample receipt' }).click();
  await expect(page.getByText('APPROVAL REQUESTED', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'View the redacted CLI export' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(3);
  await expect(page.locator('body')).toContainText('5 verified, 0 unsigned');
});
