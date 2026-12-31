import { expect, test } from '@playwright/test';
import {
  apiFetch,
  assertNoHorizontalOverflow,
  assertZeroUnexpectedTextNodeErrors,
  loadSession,
  openRoleContext,
  readPublicEnv,
  takeShot,
  tinyPngBuffer,
} from './helpers';

test.describe('04 — Live Supabase RLS, Storage permissions, Realtime & Admin console', () => {
  test('anonymous, regular-user RLS, Storage prefix isolation, and sr_private non-exposure', async () => {
    const env = readPublicEnv();
    const userA = loadSession('userA');
    const userB = loadSession('userB');
    const admin = loadSession('admin');

    // 1. Anonymous access denied on private tables and RPCs.
    for (const table of [
      'profiles',
      'user_interests',
      'communities',
      'community_members',
      'posts',
      'post_likes',
      'post_comments',
      'post_reports',
      'conversations',
      'messages',
      'conversation_reads',
      'user_blocks',
      'community_announcements',
      'notifications',
    ]) {
      const res = await apiFetch(env, `/rest/v1/${table}?select=*&limit=1`);
      const blocked = !res.ok || (Array.isArray(res.json) && res.json.length === 0);
      expect(blocked, `anon SELECT on ${table} leaked data: status=${res.status}`).toBe(true);
    }

    for (const rpc of ['moderation_self', 'moderation_dashboard', 'moderation_list']) {
      const res = await apiFetch(env, `/rest/v1/rpc/${rpc}`, {
        method: 'POST',
        body: rpc === 'moderation_list' ? { p_section: 'users', p_query: '', p_filter: 'all', p_page: 0 } : {},
      });
      expect(res.ok, `anon RPC ${rpc} should be denied, got ${res.status}`).toBe(false);
    }

    // 2. sr_private schema is NOT exposed on PostgREST Data API.
    const privateSchema = await apiFetch(env, '/rest/v1/accounts?select=*', {
      token: admin.accessToken,
      headers: { 'Accept-Profile': 'sr_private' },
    });
    expect(privateSchema.ok, 'sr_private must not be exposed through Data API').toBe(false);

    // 3. Cross-user profile & preference isolation (User A vs User B).
    const readOtherProfile = await apiFetch(
      env,
      `/rest/v1/profiles?select=id,username&id=eq.${userB.userId}`,
      { token: userA.accessToken },
    );
    expect(readOtherProfile.ok && Array.isArray(readOtherProfile.json) && readOtherProfile.json.length === 0).toBe(true);

    const mutateOtherPref = await apiFetch(
      env,
      `/rest/v1/profiles?id=eq.${userB.userId}`,
      {
        method: 'PATCH',
        token: userA.accessToken,
        body: { message_discoverable: true },
        headers: { Prefer: 'return=representation' },
      },
    );
    const mutatedRows = Array.isArray(mutateOtherPref.json) ? mutateOtherPref.json : [];
    expect(mutatedRows.length, 'User A must not update User B message_discoverable').toBe(0);

    // 4. Regular users cannot call staff moderation RPCs.
    const userADash = await apiFetch(env, '/rest/v1/rpc/moderation_dashboard', {
      method: 'POST',
      token: userA.accessToken,
      body: {},
    });
    expect(userADash.ok, 'User A must not access moderation_dashboard').toBe(false);

    const userAList = await apiFetch(env, '/rest/v1/rpc/moderation_list', {
      method: 'POST',
      token: userA.accessToken,
      body: { p_section: 'users', p_query: '', p_filter: 'all', p_page: 0 },
    });
    expect(userAList.ok, 'User A must not access moderation_list').toBe(false);

    // 5. Regular user cannot spoof notification insert or post author_id.
    const spoofNotif = await apiFetch(env, '/rest/v1/notifications', {
      method: 'POST',
      token: userA.accessToken,
      body: { recipient_id: userB.userId, actor_id: userA.userId, type: 'post_like' },
    });
    expect(spoofNotif.ok, 'Client must not insert notifications directly').toBe(false);

    const spoofPost = await apiFetch(env, '/rest/v1/posts', {
      method: 'POST',
      token: userA.accessToken,
      body: {
        author_id: userB.userId,
        city: 'Bengaluru',
        neighbourhood: 'Indiranagar',
        category: 'Cleanup',
        text: 'spoof test',
      },
    });
    expect(spoofPost.ok, 'User A must not spoof author_id').toBe(false);

    // 6. Storage prefix isolation: User A cannot upload into User B's post folder!
    const crossUpload = await fetch(
      `${env.url}/storage/v1/object/streetroots-posts/${userB.userId}/e2e-unauthorized-probe.jpg`,
      {
        method: 'POST',
        headers: {
          apikey: env.key,
          Authorization: `Bearer ${userA.accessToken}`,
          'Content-Type': 'image/jpeg',
        },
        body: tinyPngBuffer,
      },
    );
    expect(crossUpload.ok, 'User A must not upload to User B storage prefix').toBe(false);

    // 7. Admin RPCs return valid live shape for Admin (read-only).
    const adminSelf = await apiFetch(env, '/rest/v1/rpc/moderation_self', {
      method: 'POST',
      token: admin.accessToken,
      body: {},
    });
    expect(adminSelf.ok).toBe(true);
    expect((adminSelf.json as { role?: string })?.role).toBe('admin');

    const userASelf = await apiFetch(env, '/rest/v1/rpc/moderation_self', {
      method: 'POST',
      token: userA.accessToken,
      body: {},
    });
    expect(userASelf.ok).toBe(true);
    expect((userASelf.json as { role?: string })?.role).toBe('user');
  });

  test('Administrator workspace loads, exercises all tabs, filters, search & empty states (read-only)', async ({
    browser,
  }) => {
    const { context, page, telemetry } = await openRoleContext(browser, 'admin');
    try {
      await page.goto('/profile');
      await expect(page.getByRole('button', { name: 'Moderation' })).toBeVisible({ timeout: 20_000 });
      await page.getByRole('button', { name: 'Moderation' }).click();
      await expect(page).toHaveURL(/\/admin$/);
      await expect(page.getByText('ADMINISTRATOR WORKSPACE')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText('Last 7 days')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText(/^New accounts · /)).toBeVisible();
      await expect(page.getByText(/^Interactions · /)).toBeVisible();
      await takeShot(page, '04-admin-overview-desktop.png');

      // Reload deep link preserves admin console.
      await page.reload();
      await expect(page.getByText('ADMINISTRATOR WORKSPACE')).toBeVisible({ timeout: 20_000 });

      // Refresh dashboard control.
      await page.getByRole('button', { name: 'Refresh dashboard' }).click();
      await expect(page.getByText('Last 7 days')).toBeVisible({ timeout: 20_000 });

      // Reports tab + filters + unmatched search empty state.
      await page.getByRole('button', { name: 'Reports', exact: true }).click();
      for (const f of ['Pending', 'Resolved', 'Dismissed', 'All']) {
        await page.getByRole('button', { name: f, exact: true }).click();
      }
      await page.getByLabel('Search reason, type or ID').fill('E2E_NO_SUCH_REPORT_XYZ_999');
      await expect(page.getByText('No reports found')).toBeVisible({ timeout: 15_000 });

      // Users tab + filters + role filter.
      await page.getByRole('button', { name: 'Users' }).click();
      for (const f of ['Active', 'Suspended', 'Banned', 'Admin', 'Moderator', 'User', 'All']) {
        await page.getByRole('button', { name: f, exact: true }).click();
      }
      // Verify staff rows do NOT expose staff action buttons (warn/suspend/ban).
      await page.getByRole('button', { name: 'Admin', exact: true }).click();
      await expect(page.getByText('ADMIN  ·  ACTIVE').first()).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole('button', { name: 'Ban', exact: true })).toHaveCount(0);
      await takeShot(page, '04-admin-users-desktop.png');

      // Communities tab + filters.
      await page.getByRole('button', { name: 'Communities' }).click();
      for (const f of ['Active', 'Suspended', 'All']) {
        await page.getByRole('button', { name: f, exact: true }).click();
      }

      // History tab + unmatched search.
      await page.getByRole('button', { name: 'History' }).click();
      await expect(page.getByText(/Target /).first()).toBeVisible({ timeout: 15_000 });
      await page.getByLabel('Search action, actor or ID').fill('E2E_NO_SUCH_HISTORY_XYZ_999');
      await expect(page.getByText('No history found')).toBeVisible({ timeout: 15_000 });

      await assertNoHorizontalOverflow(page, 'admin-console');
      await assertZeroUnexpectedTextNodeErrors(telemetry);
      expect(telemetry.pageErrors).toEqual([]);
      expect(telemetry.consoleErrors, `Admin console errors: ${telemetry.consoleErrors.join(' | ')}`).toEqual([]);
      expect(telemetry.failedRequests).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
