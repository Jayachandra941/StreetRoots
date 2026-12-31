import { expect, test } from '@playwright/test';
import {
  assertNoHorizontalOverflow,
  assertZeroUnexpectedTextNodeErrors,
  attachTelemetry,
  openRoleContext,
  takeShot,
  waitForAppReady,
} from './helpers';

test.describe('01 — Routes, protection, auth validation, history & deep links', () => {
  test('guest redirects, auth form validation, and password visibility toggle', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const telemetry = attachTelemetry(page, 'guest');

    try {
      for (const route of ['/', '/explore', '/create', '/community', '/profile', '/admin', '/messages', '/notifications', '/posts/00000000-0000-0000-0000-000000000000']) {
        await page.goto(route);
        await expect(page).toHaveURL(/\/welcome$/, { timeout: 20_000 });
        await expect(page.getByText('Grow a greener neighbourhood.')).toBeVisible();
      }
      // Demo badge must NOT appear in live-configured build.
      await expect(page.getByText('Demo', { exact: true })).toHaveCount(0);

      // Navigate to Login & test form validation + visibility toggle.
      await page.getByRole('button', { name: 'Log in' }).click();
      await expect(page).toHaveURL(/\/login$/);
      await page.getByRole('button', { name: 'Log in' }).click();
      await expect(page.getByText('Enter a valid email address.')).toBeVisible();
      await page.getByLabel('Email').fill('test@example.com');
      await page.getByRole('button', { name: 'Log in' }).click();
      await expect(page.getByText('Enter your password.')).toBeVisible();

      const passwordBox = page.getByRole('textbox', { name: 'Password', exact: true });
      await passwordBox.fill('Secret12345');
      await expect(passwordBox).toHaveAttribute('type', 'password');
      await page.getByRole('button', { name: 'Show password' }).click();
      await expect(passwordBox).not.toHaveAttribute('type', 'password');
      await page.getByRole('button', { name: 'Hide password' }).click();

      // Forgot password validation.
      await page.getByRole('link', { name: 'Forgot password?' }).click();
      await expect(page).toHaveURL(/\/forgot-password$/);
      await page.getByRole('button', { name: 'Send reset link' }).click();
      await expect(page.getByText('Enter a valid email address.')).toBeVisible();

      // Register validation (short password + mismatch).
      await page.getByRole('link', { name: 'Back to login' }).click();
      await page.getByRole('link', { name: 'Create an account' }).click();
      await expect(page).toHaveURL(/\/register$/);
      await page.getByRole('textbox', { name: 'Email' }).fill('newuser@example.com');
      const regPw = page.getByRole('textbox', { name: 'Password', exact: true });
      const regConfirm = page.getByRole('textbox', { name: 'Confirm password', exact: true });
      await regPw.fill('five5');
      await regConfirm.fill('five5');
      await page.getByRole('button', { name: 'Create account' }).click();
      await expect(page.getByText('Use a password with 6 to 128 characters.')).toBeVisible();
      await regPw.fill('longenough123');
      await regConfirm.fill('different1234');
      await page.getByRole('button', { name: 'Create account' }).click();
      await expect(page.getByText('The passwords don’t match.')).toBeVisible();

      // Verify screen.
      await page.getByRole('link', { name: 'Back to login' }).click();
      await page.getByRole('link', { name: 'Resend verification email' }).click();
      await expect(page).toHaveURL(/\/verify$/);

      // Browser back/forward check.
      await page.goBack();
      await expect(page).toHaveURL(/\/login$/);
      await page.goForward();
      await expect(page).toHaveURL(/\/verify$/);

      await assertZeroUnexpectedTextNodeErrors(telemetry);
      expect(telemetry.pageErrors).toEqual([]);
      expect(telemetry.failedRequests).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('authenticated regular user routes, history, live-mode copy, and /admin redirect', async ({
    browser,
  }) => {
    const { context, page, telemetry } = await openRoleContext(browser, 'userA');
    try {
      await page.goto('/');
      await waitForAppReady(page);
      await expect(page.getByLabel('Neighborhood activity statistics')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText('Live neighborhood impact totals are not available yet.')).toHaveCount(0);
      await expect(page.getByText('Demo', { exact: true })).toHaveCount(0);
      await takeShot(page, '01-home-userA-desktop.png');

      // Direct /admin must redirect regular User A away.
      await page.goto('/admin');
      await expect(page).not.toHaveURL(/\/admin$/, { timeout: 15_000 });
      await expect(page.getByText(/ADMINISTRATOR WORKSPACE|MODERATOR WORKSPACE/)).toHaveCount(0);

      // Explore route & reload persistence.
      await page.getByRole('tab', { name: 'Explore' }).click();
      await expect(page).toHaveURL(/\/explore$/);
      await expect(page.getByRole('button', { name: 'Events', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'People', exact: true })).toBeVisible();
      await page.reload();
      await expect(page).toHaveURL(/\/explore$/);
      await expect(page.getByText('Explore').first()).toBeVisible();

      // Area picker must show live copy (not "demo area").
      await page.goto('/area');
      await expect(page.getByText(/demo area/i)).toHaveCount(0);
      await expect(page.getByText(/prioritize nearby posts/i)).toBeVisible();

      // Invalid/non-UUID event route in live mode must show unavailable copy (no demo copy).
      await page.goto('/events/sunday-sweep');
      await expect(page.getByText('Event unavailable')).toBeVisible();
      await expect(page.getByText(/in the demo/i)).toHaveCount(0);

      // Nonexistent group / post / unmatched route (no demo copy).
      await page.goto('/groups/00000000-0000-0000-0000-000000000001');
      await expect(page.getByText(/community is unavailable/i)).toBeVisible();
      await expect(page.getByText(/in the demo/i)).toHaveCount(0);

      await page.goto('/posts/00000000-0000-0000-0000-000000000001');
      await expect(page.getByText('Activity unavailable')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();

      await page.goto('/this-route-does-not-exist');
      await expect(page.getByText(/couldn’t find this page/i)).toBeVisible();
      await expect(page.getByText(/in the demo/i)).toHaveCount(0);

      // Create, Community, Profile, Messages, Notifications routes.
      await page.goto('/create');
      await expect(page.getByText('Create a post')).toBeVisible();
      await expect(page.getByText(/Nothing is uploaded/i)).toHaveCount(0);
      await expect(page.getByText(/private on this device until you publish/i)).toBeVisible();

      await page.goto('/community');
      await expect(page.getByText('Community').first()).toBeVisible();

      await page.goto('/profile');
      await expect(page.getByText('My account')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Moderation' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Edit profile' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Notification preferences' })).toBeVisible();
      await expect(page.getByText('Impact tracking unavailable')).toHaveCount(0);
      await expect(page.getByText('Likes received')).toBeVisible({ timeout: 15_000 });

      await page.goto('/messages');
      await expect(page.getByText('Messages').first()).toBeVisible();

      await page.goto('/notifications');
      await expect(page.getByText('Notifications').first()).toBeVisible();

      // Browser history back/forward across routes.
      await page.goBack();
      await expect(page).toHaveURL(/\/messages$/);
      await page.goForward();
      await expect(page).toHaveURL(/\/notifications$/);

      await assertNoHorizontalOverflow(page, 'userA-routes');
      await assertZeroUnexpectedTextNodeErrors(telemetry);
      expect(telemetry.pageErrors).toEqual([]);
      expect(telemetry.consoleErrors, `Console errors: ${telemetry.consoleErrors.join(' | ')}`).toEqual([]);
      expect(telemetry.failedRequests).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
