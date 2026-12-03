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
          '.host-card',
          '.prompt-block',
          '.feature',
          '.hosts .section-head',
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
            '.landing-workflow h2',
            '.path-card',
            '.features .section-head',
            '.host-card',
            '.prompt-block',
            '.quickstart-copy',
          ].map(left),
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });

      expect(new Set(positions.leftEdges).size).toBe(1);
      expect(positions.overflow).toBeLessThanOrEqual(0);
    });

    test('hosts and agent sections have top padding', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('h1')).toBeVisible();

      const gaps = await page.evaluate(() => {
        const gap = (section: string, heading: string) => {
          const outer = document.querySelector(section)!.getBoundingClientRect();
          const inner = document.querySelector(heading)!.getBoundingClientRect();
          return Math.round(inner.top - outer.top);
        };
        return {
          hosts: gap('.hosts', '.hosts .section-head'),
          agent: gap('.agent-setup', '.agent-setup .section-head'),
        };
      });

      expect(gaps.hosts).toBeGreaterThan(32);
      expect(gaps.agent).toBeGreaterThan(32);
    });

    test('body copy uses the readable type scale', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('h1')).toBeVisible();

      const type = await page.evaluate(() => {
        const style = (selector: string) => {
          const computed = getComputedStyle(document.querySelector(selector)!);
          return { size: parseFloat(computed.fontSize), family: computed.fontFamily };
        };
        return { lede: style('.hero-lede'), card: style('.feature p') };
      });

      expect(type.lede.size).toBeGreaterThanOrEqual(16);
      expect(type.lede.family).toContain('IBM Plex Sans');
      expect(type.card.size).toBeGreaterThanOrEqual(14);
    });

    if (name === 'desktop') {
      test('hero shows the proof and host logos above the fold', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('.hero-visual')).toBeVisible();

        const metrics = await page.evaluate(() => ({
          heroHeight: Math.round(document.querySelector('.hero')!.getBoundingClientRect().height),
          cardTop: Math.round(document.querySelector('.scope-card')!.getBoundingClientRect().top),
          actions: document.querySelectorAll('.hero .hero-actions > *').length,
          hostLogos: document.querySelectorAll('.host-card .brand-logo.host-logo').length,
          stripItems: document.querySelectorAll('.logo-strip-item').length,
        }));

        expect(metrics.heroHeight).toBeLessThanOrEqual(900);
        expect(metrics.cardTop).toBeLessThan(900);
        expect(metrics.actions).toBe(2);
        expect(metrics.hostLogos).toBe(3);
        expect(metrics.stripItems).toBe(4);
      });
    }

    test('host cards fill every row without an orphan', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('.host-card').first()).toBeVisible();

      const tops = await page
        .locator('.host-card')
        .evaluateAll((elements) =>
          elements.map((element) => Math.round(element.getBoundingClientRect().top)),
        );
      const rows: number[][] = [];
      for (const top of [...tops].sort((a, b) => a - b)) {
        const last = rows[rows.length - 1];
        if (last && Math.abs(last[0] - top) <= 8) last.push(top);
        else rows.push([top]);
      }

      const columns = width >= 1200 ? 4 : width > 600 ? 2 : 1;
      expect(rows.map((row) => row.length)).toEqual(Array(Math.ceil(4 / columns)).fill(columns));
    });

    test('brand marks are masked and tinted', async ({ page }) => {
      await page.goto('/');
      const mark = page.locator('.brand-logo').first();
      await expect(mark).toBeVisible();

      const style = await mark.evaluate((element) => {
        const computed = getComputedStyle(element);
        return { mask: computed.maskImage, background: computed.backgroundColor };
      });
      expect(style.mask).toContain('/logos/');
      expect(style.background).not.toBe('rgba(0, 0, 0, 0)');
    });

    test('new-tab links announce their behaviour and internal cards use an arrow', async ({
      page,
    }) => {
      await page.goto('/');

      await expect(
        page.getByRole('link', { name: /Full integration guide.*opens in a new tab/i }),
      ).toBeVisible();
      expect(await page.locator('.path-card .external-icon').count()).toBe(0);
      expect(await page.locator('.path-card .path-arrow').count()).toBe(2);
    });

    test('feature cards stay equal width with a bounded measure', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('.feature').first()).toBeVisible();

      const widths = await page
        .locator('.feature')
        .evaluateAll((elements) =>
          elements.map((element) => Math.round(element.getBoundingClientRect().width)),
        );

      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(2);
      expect(Math.max(...widths)).toBeLessThanOrEqual(430);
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
    const hooks = page.getByRole('link', { name: 'Hooks', exact: true });
    await expect(hooks).toBeVisible();
    await hooks.focus();
    await page.keyboard.press('Escape');
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await toggle.click();
    await hooks.click();
    await page.waitForTimeout(400);

    const positions = await page.evaluate(() => ({
      navBottom: document.querySelector('.landing-nav')!.getBoundingClientRect().bottom,
      headingTop: document.querySelector('#hosts .section-head')!.getBoundingClientRect().top,
    }));
    expect(positions.headingTop).toBeGreaterThanOrEqual(positions.navBottom - 2);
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
  const href = await page.locator('link[rel="icon"]').evaluate((icon: HTMLLinkElement) => icon.href);
  const response = await request.get(href);
  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toContain('image/svg+xml');
  expect(await response.text()).toContain('<title>Permiscope</title>');
});
