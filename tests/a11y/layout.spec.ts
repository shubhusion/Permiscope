import { test, expect } from '@playwright/test';

const viewports = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'laptop', width: 1024, height: 768 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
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
          hostLogos: document.querySelectorAll('.host-card img.host-logo').length,
          stripItems: document.querySelectorAll('.logo-strip-item').length,
        }));

        expect(metrics.heroHeight).toBeLessThanOrEqual(900);
        expect(metrics.cardTop).toBeLessThan(900);
        expect(metrics.actions).toBe(2);
        expect(metrics.hostLogos).toBe(3);
        expect(metrics.stripItems).toBe(4);
      });
    }

    test('feature cards stay equal width with a bounded measure', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('.feature').first()).toBeVisible();

      const widths = await page.locator('.feature').evaluateAll((elements) =>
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

    const eyebrow = await page.locator('.console .eyebrow').first().evaluate((element) => {
      const computed = getComputedStyle(element);
      return { size: computed.fontSize, marginBottom: computed.marginBottom };
    });
    expect(eyebrow.size).toBe('12px');
    expect(eyebrow.marginBottom).toBe('0px');
  });
});
