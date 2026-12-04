import { test, expect } from '@playwright/test';

const viewports = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'laptop', width: 1024, height: 768 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
  { name: 'small mobile', width: 320, height: 700 },
] as const;

for (const { name, width, height } of viewports) {
  test.describe(`landing layout (${name})`, () => {
    test.use({ viewport: { width, height } });

    test('content never touches the viewport edges', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('h1')).toBeVisible();

      const offenders = await page.evaluate(() => {
        const vw = window.innerWidth;
        const selectors = [
          '.hero-copy',
          '.scope-card',
          '.prompt-block',
          '.footer-identity',
          '.landing-footer nav',
          '.agent-setup .section-head',
        ];
        return selectors
          .flatMap((selector) => [...document.querySelectorAll(selector)])
          .filter((element) => {
            const rect = element.getBoundingClientRect();
            return rect.width > 0 && (rect.left < 16 || rect.right > vw - 16);
          })
          .map((element) => {
            const rect = element.getBoundingClientRect();
            return `${element.className || element.tagName}: ${Math.round(rect.left)}..${Math.round(rect.right)}`;
          });
      });

      expect(offenders).toEqual([]);
    });

    test('the main sections align with the navigation and fit the viewport', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('h1')).toBeVisible();

      const positions = await page.evaluate(() => {
        const left = (selector: string) =>
          Math.round(document.querySelector(selector)!.getBoundingClientRect().left);
        return {
          leftEdges: [
            '.landing-brand',
            '.hero-copy',
            '.landing-boundary',
            '.paths h2',
            '.setup-paths',
          ].map(left),
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });

      expect(new Set(positions.leftEdges).size).toBe(1);
      expect(positions.overflow).toBeLessThanOrEqual(0);
    });

    test('setup starts with two visible guide links and optional inline examples', async ({
      page,
    }) => {
      await page.goto('/');
      const paths = page.locator('#paths');
      await expect(
        paths.getByRole('link', { name: 'Read the coding-agent guide' }),
      ).toHaveAttribute('href', '/docs/hooks.html');
      await expect(paths.getByRole('link', { name: 'Read the integration guide' })).toHaveAttribute(
        'href',
        '/docs/integrations.html',
      );
      await expect(page.locator('.prompt-block')).toBeHidden();
      await expect(page.locator('.code-tab-panel')).toBeHidden();
    });

    test('body copy uses the readable type scale', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('h1')).toBeVisible();

      const type = await page.evaluate(() => {
        const style = (selector: string) => {
          const computed = getComputedStyle(document.querySelector(selector)!);
          return { size: parseFloat(computed.fontSize), family: computed.fontFamily };
        };
        return { lede: style('.hero-lede'), card: style('.example-target') };
      });

      expect(type.lede.size).toBeGreaterThanOrEqual(16);
      expect(type.lede.family).toContain('IBM Plex Sans');
      expect(type.card.size).toBeGreaterThanOrEqual(14);
    });

    if (name === 'desktop') {
      test('the example and local demo are easy to reach', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('.scope-card')).toBeInViewport();
        await expect(page.locator('#demo h2')).toBeInViewport();
      });
    }

    test('coding-agent setup and verification adapt to the viewport', async ({ page }) => {
      await page.goto('/#hosts');
      const prompt = (await page.locator('.prompt-block').boundingBox())!;
      const verification = (await page.locator('.setup-verification').boundingBox())!;

      if (width > 900) {
        expect(verification.x).toBeGreaterThan(prompt.x + prompt.width);
        expect(verification.y).toBeCloseTo(prompt.y, 0);
      } else {
        expect(verification.x).toBeCloseTo(prompt.x, 0);
        expect(verification.y).toBeGreaterThan(prompt.y + prompt.height);
      }
    });

    test('footer groups stay readable within the viewport', async ({ page }) => {
      await page.goto('/');
      const footer = page.getByRole('contentinfo');
      await expect(footer.getByRole('heading', { name: 'Docs' })).toBeVisible();
      await expect(footer.getByRole('heading', { name: 'Project' })).toBeVisible();
      await expect(footer.getByRole('link', { name: 'Contributing' })).toBeVisible();
    });
  });
}

test.describe('mobile navigation', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('compact menu opens on demand and anchors clear the header', async ({ page }) => {
    await page.goto('/');
    const toggle = page.locator('.nav-toggle');
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');

    const headerHeight = await page
      .locator('.landing-nav')
      .evaluate((element) => Math.round(element.getBoundingClientRect().height));
    expect(headerHeight).toBeLessThanOrEqual(80);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const setup = page.getByRole('link', { name: 'Setup', exact: true });
    await expect(setup).toBeVisible();
    await setup.focus();
    await page.keyboard.press('Escape');
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await toggle.click();
    await setup.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#paths')).toBeFocused();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document.querySelector('#paths h2')!.getBoundingClientRect().top -
            document.querySelector('.landing-nav')!.getBoundingClientRect().bottom,
        ),
      )
      .toBeGreaterThanOrEqual(-2);
    await expect(page.locator('.landing-nav nav')).not.toHaveClass(/nav-open/);
  });
});

test.describe('console layout (mobile)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('has no horizontal overflow', async ({ page }) => {
    await page.goto('/#/console/overview');
    await expect(page.locator('.page-head')).toBeVisible();

    const overflow = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    expect(overflow.width).toBeLessThanOrEqual(overflow.viewport);
  });

  test('console typography is not overridden by landing styles', async ({ page }) => {
    await page.goto('/#/console/overview');
    await expect(page.locator('.page-head')).toBeVisible();

    const eyebrow = await page
      .locator('.console .eyebrow')
      .first()
      .evaluate((element) => {
        const computed = getComputedStyle(element);
        return { size: computed.fontSize, marginBottom: computed.marginBottom };
      });
    expect(eyebrow.size).toBe('12px');
    expect(eyebrow.marginBottom).toBe('0px');
  });
});

test('the landing demo section does not resize the desktop console badge', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#/console/overview');
  const badge = page.getByText('DEMO DATA', { exact: true });
  await expect(badge).toBeVisible();
  expect((await badge.boundingBox())?.height).toBeLessThan(40);
});

test('the branded favicon resolves relative to the landing page', async ({ page, request }) => {
  await page.goto('/');
  const href = await page
    .locator('link[rel="icon"]')
    .evaluate((icon: HTMLLinkElement) => icon.href);
  const response = await request.get(href);
  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toContain('image/svg+xml');
  expect(await response.text()).toContain('<title>Permiscope</title>');
});

test('a saved setup bookmark scrolls to the coding-agent setup on initial load', async ({
  page,
}) => {
  await page.goto('/#agent');
  await expect(page.locator('#agent')).toBeInViewport();
  await expect(page.locator('.prompt-block')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});

test('GitHub and agent logos load with their text labels', async ({ page }) => {
  await page.goto('/');
  const hosts = page.getByRole('list', { name: 'Supported coding agents' });
  await expect(hosts.getByRole('listitem')).toHaveCount(4);
  const logos = page.locator('.nav-github img, .footer-github img, .setup-hosts img');
  await expect(logos).toHaveCount(6);
  await expect
    .poll(() =>
      logos.evaluateAll((images: HTMLImageElement[]) =>
        images.every((image) => image.complete && image.naturalWidth > 0 && image.alt === ''),
      ),
    )
    .toBe(true);

  await page.locator('#agent').click();
  const tabs = page.getByRole('tablist', { name: 'Agent host' });
  for (const name of ['Claude Code', 'Cursor', 'Codex', 'OpenCode V2']) {
    await expect(tabs.getByRole('tab', { name, exact: true }).locator('img')).toBeVisible();
  }
});
