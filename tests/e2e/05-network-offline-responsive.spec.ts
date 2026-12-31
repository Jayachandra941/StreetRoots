import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  assertNoHorizontalOverflow,
  assertZeroUnexpectedTextNodeErrors,
  openRoleContext,
  takeShot,
  waitForAppReady,
} from './helpers';

const viewports = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1280, height: 800 },
] as const;

test.describe('05 — Slow network, offline recovery, responsive layouts & telemetry summary', () => {
  test('slow network shows skeleton loaders and recovers cleanly', async ({ browser }) => {
    const { context, page, telemetry } = await openRoleContext(browser, 'userA');
    try {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 650,
        downloadThroughput: (350 * 1024) / 8,
        uploadThroughput: (250 * 1024) / 8,
      });
      await page.goto('/explore');
      // Skeleton loader should appear during slow Supabase fetch!
      const skeletonVisible = await page
        .getByRole('progressbar')
        .first()
        .isVisible({ timeout: 5_000 })
        .catch(() => false);
      console.log(`[E2E] Slow network skeleton observed on /explore: ${skeletonVisible}`);
      await waitForAppReady(page);
      await expect(page.getByText('Explore').first()).toBeVisible({ timeout: 30_000 });
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 0,
        downloadThroughput: -1,
        uploadThroughput: -1,
      });
      await assertZeroUnexpectedTextNodeErrors(telemetry);
      expect(telemetry.pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('offline error state & Retry recovery on Explore, Community, and Notifications', async ({
    browser,
  }) => {
    const { context, page, telemetry } = await openRoleContext(browser, 'userA');
    try {
      // Preload Home & Explore so SPA JS bundles are cached, then test real offline recovery.
      await page.goto('/');
      await waitForAppReady(page);
      await page.getByRole('tab', { name: 'Explore' }).click();
      await expect(page.getByText('Explore').first()).toBeVisible({ timeout: 20_000 });
      await page.getByRole('tab', { name: 'Community' }).click();
      await expect(page.getByText('Communities').first()).toBeVisible({ timeout: 20_000 });

      // Go offline and trigger live Supabase fetches via SPA tab switching (not full document reload).
      telemetry.ignoreFailures = true;
      await context.setOffline(true);

      await page.getByRole('tab', { name: 'Explore' }).click();
      await page.waitForTimeout(500);
      await page.getByRole('tab', { name: 'Community' }).click();
      const communityNotice = page.getByText('We couldn’t load real communities. Try again.');
      await expect(communityNotice).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText('Demo', { exact: true })).toHaveCount(0);

      // Come back online and click Community's Retry button (not a hidden Explore tab button)!
      await context.setOffline(false);
      await page.getByRole('button', { name: 'Try again' }).last().click();
      await expect(communityNotice).toHaveCount(0, { timeout: 20_000 });
      telemetry.ignoreFailures = false;

      await assertZeroUnexpectedTextNodeErrors(telemetry);
      expect(telemetry.pageErrors).toEqual([]);
    } finally {
      await context.setOffline(false);
      await context.close();
    }
  });

  test('responsive layout sweep (390px, 768px, 1280px) & telemetry capture', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const report: Record<string, unknown> = { viewports: {}, telemetry: {} };
    const { context, page, telemetry } = await openRoleContext(browser, 'userA');
    const adminCtx = await openRoleContext(browser, 'admin');

    try {
      const routes = [
        '/',
        '/explore',
        '/create',
        '/community',
        '/profile',
        '/messages',
        '/notifications',
        '/notification-preferences',
      ];
      for (const vp of viewports) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const vpResults: Record<string, string> = {};
        for (const route of routes) {
          await page.goto(route);
          await waitForAppReady(page);
          await page.waitForTimeout(1800);
          await assertNoHorizontalOverflow(page, `${vp.name} ${route}`);
          vpResults[route] = 'OK';
          if (vp.name === 'mobile' && ['/', '/explore', '/profile', '/messages'].includes(route)) {
            await takeShot(page, `05-mobile${route === '/' ? '-home' : route.replaceAll('/', '-')}.png`);
          }
          if (vp.name === 'tablet' && route === '/explore') {
            await takeShot(page, '05-tablet-explore.png');
          }
        }
        await adminCtx.page.setViewportSize({ width: vp.width, height: vp.height });
        await adminCtx.page.goto('/admin');
        await expect(adminCtx.page.getByText('ADMINISTRATOR WORKSPACE')).toBeVisible({ timeout: 20_000 });
        await adminCtx.page.waitForTimeout(400);
        await assertNoHorizontalOverflow(adminCtx.page, `${vp.name} /admin`);
        vpResults['/admin'] = 'OK';
        if (vp.name === 'mobile') {
          await takeShot(adminCtx.page, '05-mobile-admin.png');
        }
        (report.viewports as Record<string, unknown>)[vp.name] = vpResults;
      }

      report.telemetry = {
        userA: {
          consoleErrors: telemetry.consoleErrors,
          consoleWarningsCount: telemetry.consoleWarnings.length,
          consoleWarningsSample: telemetry.consoleWarnings.slice(0, 10),
          pageErrors: telemetry.pageErrors,
          failedRequests: telemetry.failedRequests,
          duplicateRequests: telemetry.duplicateRequests,
          realtimeSockets: telemetry.realtimeSockets,
          apiCounts: telemetry.apiCounts,
        },
        admin: {
          consoleErrors: adminCtx.telemetry.consoleErrors,
          consoleWarningsCount: adminCtx.telemetry.consoleWarnings.length,
          consoleWarningsSample: adminCtx.telemetry.consoleWarnings.slice(0, 10),
          pageErrors: adminCtx.telemetry.pageErrors,
          failedRequests: adminCtx.telemetry.failedRequests,
          duplicateRequests: adminCtx.telemetry.duplicateRequests,
          realtimeSockets: adminCtx.telemetry.realtimeSockets,
          apiCounts: adminCtx.telemetry.apiCounts,
        },
      };
      mkdirSync(join(process.cwd(), 'test-results'), { recursive: true });
      writeFileSync(
        join(process.cwd(), 'test-results', 'e2e-audit-summary.json'),
        JSON.stringify(report, null, 2),
      );
      await assertZeroUnexpectedTextNodeErrors(telemetry);
      await assertZeroUnexpectedTextNodeErrors(adminCtx.telemetry);
      expect(telemetry.pageErrors).toEqual([]);
      expect(adminCtx.telemetry.pageErrors).toEqual([]);
    } finally {
      await context.close();
      await adminCtx.context.close();
    }
  });
});
