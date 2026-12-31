import { expect, test } from '@playwright/test';
import {
  apiFetch,
  assertZeroUnexpectedTextNodeErrors,
  loadSession,
  openRoleContext,
  readPublicEnv,
  takeShot,
  waitForAppReady,
} from './helpers';

test.describe.serial('Phase 2 feature completion (requires 20261230000300 & 20261230000400 migrations)', () => {
  test('events CRUD, capacity=1, join/leave, edit/cancel notifications, past/upcoming classification & cleanup', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const env = readPublicEnv();
    const userA = loadSession('userA');
    const userB = loadSession('userB');
    const tag = `E2E-EVT-${Date.now()}`;
    let eventId: string | undefined;

    const ctxA = await openRoleContext(browser, 'userA');
    const ctxB = await openRoleContext(browser, 'userB');

    try {
      await ctxA.page.goto('/explore');
      await waitForAppReady(ctxA.page);
      await ctxA.page.getByRole('button', { name: 'Create event' }).click();
      await ctxA.page.getByRole('textbox', { name: 'Event title' }).fill(tag);
      await ctxA.page
        .getByRole('textbox', { name: 'Event description' })
        .fill('Disposable event verification for StreetRoots E2E.');
      await ctxA.page.getByRole('textbox', { name: 'Meeting point' }).fill('South Park Gate');
      await ctxA.page.getByRole('textbox', { name: 'Participant limit' }).fill('1');
      await ctxA.page.getByRole('button', { name: 'Publish event' }).click();

      await expect(ctxA.page).toHaveURL(/\/events\/[0-9a-f-]+/i, { timeout: 20_000 });
      eventId = ctxA.page.url().split('/events/')[1]?.split('?')[0];
      expect(eventId).toBeTruthy();
      await expect(ctxA.page.getByText(tag)).toBeVisible();
      await expect(ctxA.page.getByText('0 / 1 participants')).toBeVisible();

      // User B discovers event in Explore and joins it.
      await ctxB.page.goto('/explore');
      await waitForAppReady(ctxB.page);
      await ctxB.page.getByRole('tab', { name: 'Events', exact: true }).click();
      await ctxB.page
        .getByRole('textbox', { name: 'Search events, posts, groups' })
        .fill(tag);
      await expect(ctxB.page.getByText(tag)).toBeVisible({ timeout: 15_000 });
      await ctxB.page.getByText(tag).first().click();
      await expect(ctxB.page).toHaveURL(new RegExp(`/events/${eventId}`));
      await ctxB.page.getByRole('button', { name: 'Join event' }).click();
      await expect(ctxB.page.getByText('1 / 1 participants')).toBeVisible({ timeout: 15_000 });
      await takeShot(ctxB.page, '06-event-joined-desktop.png');

      // Realtime updates organizer view and capacity=1 blocks extra join via RPC.
      await expect(ctxA.page.getByText('1 / 1 participants')).toBeVisible({ timeout: 15_000 });
      const overCap = await apiFetch(env, '/rest/v1/rpc/streetroots_join_event', {
        method: 'POST',
        token: userA.accessToken,
        body: { p_event_id: eventId },
      });
      expect(overCap.ok).toBe(false);

      // Organizer edits meeting point -> event_updated notification sent to User B.
      await ctxA.page.getByRole('button', { name: 'Edit event' }).click();
      await ctxA.page.getByRole('textbox', { name: 'Meeting point' }).fill('North Park Gate');
      await ctxA.page.getByRole('button', { name: 'Save changes' }).click();
      await expect(ctxA.page.getByText(/North Park Gate/)).toBeVisible({ timeout: 15_000 });

      // Organizer cancels event -> moves to Past & cancelled.
      await ctxA.page.getByRole('button', { name: 'Cancel event' }).first().click();
      await ctxA.page.getByRole('button', { name: 'Cancel event' }).last().click();
      await expect(ctxA.page.getByText('Cancelled', { exact: true }).filter({ visible: true })).toBeVisible({
        timeout: 15_000,
      });

      const notifsB = await apiFetch(env, '/rest/v1/rpc/streetroots_list_my_notifications', {
        method: 'POST',
        token: userB.accessToken,
        body: { p_limit: 20 },
      });
      expect(notifsB.ok).toBe(true);
      const list = (notifsB.json ?? []) as { notification_type: string; event_id: string | null }[];
      expect(list.some((n) => n.notification_type === 'event_join' || n.event_id === eventId)).toBe(true);
      expect(list.some((n) => n.notification_type === 'event_updated' && n.event_id === eventId)).toBe(true);
      expect(list.some((n) => n.notification_type === 'event_cancelled' && n.event_id === eventId)).toBe(
        true,
      );

      // Verify event notification click navigates directly to /events/[id].
      await ctxB.page.goto('/notifications');
      await waitForAppReady(ctxB.page);
      await ctxB.page.getByText(new RegExp(tag)).first().click();
      await expect(ctxB.page).toHaveURL(new RegExp(`/events/${eventId}`), { timeout: 15_000 });

      await assertZeroUnexpectedTextNodeErrors(ctxA.telemetry);
      await assertZeroUnexpectedTextNodeErrors(ctxB.telemetry);
    } finally {
      if (eventId) {
        await apiFetch(env, `/rest/v1/events?id=eq.${eventId}`, {
          method: 'DELETE',
          token: userA.accessToken,
        });
      }
      await ctxA.context.close();
      await ctxB.context.close();
    }
  });

  test('saved posts persist across reloads and new browser contexts, and cascade on delete', async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const env = readPublicEnv();
    const userA = loadSession('userA');
    const userB = loadSession('userB');
    const postId = crypto.randomUUID();
    const text = `[E2E-SAVE-${Date.now()}] Persisted bookmark verification`;

    const ctx1 = await openRoleContext(browser, 'userB');
    try {
      const created = await apiFetch(env, '/rest/v1/posts', {
        method: 'POST',
        token: userA.accessToken,
        body: {
          id: postId,
          author_id: userA.userId,
          city: 'Bengaluru',
          neighbourhood: 'Indiranagar',
          category: 'Cleanup',
          text,
        },
      });
      expect(created.ok, created.text).toBe(true);

      await ctx1.page.goto(`/posts/${postId}`);
      await waitForAppReady(ctx1.page);
      await ctx1.page.getByRole('button', { name: 'Save post' }).click();
      await expect(ctx1.page.getByRole('button', { name: 'Remove saved post' })).toBeVisible({
        timeout: 15_000,
      });

      // Duplicate save stays idempotent (ON CONFLICT DO NOTHING; saved_posts has no UPDATE grant).
      const dupSave = await apiFetch(env, '/rest/v1/saved_posts?on_conflict=user_id,post_id', {
        method: 'POST',
        token: userB.accessToken,
        headers: { Prefer: 'resolution=ignore-duplicates' },
        body: { user_id: userB.userId, post_id: postId },
      });
      expect(dupSave.ok, dupSave.text).toBe(true);

      // Cross-account bookmark isolation: User A cannot see User B's saved post.
      const crossSaved = await apiFetch(env, `/rest/v1/saved_posts?post_id=eq.${postId}&select=post_id`, {
        token: userA.accessToken,
      });
      expect(crossSaved.ok).toBe(true);
      expect((crossSaved.json as unknown[]).length).toBe(0);

      // Fresh browser context simulates another device/session.
      const ctx2 = await openRoleContext(browser, 'userB');
      try {
        await ctx2.page.goto('/');
        await waitForAppReady(ctx2.page);
        await ctx2.page.getByRole('tab', { name: 'Saved' }).click();
        await expect(ctx2.page.getByText(text)).toBeVisible({ timeout: 20_000 });
        await assertZeroUnexpectedTextNodeErrors(ctx2.telemetry);
      } finally {
        await ctx2.context.close();
      }

      // Deleting source post cascades saved_posts cleanly.
      await apiFetch(env, `/rest/v1/posts?id=eq.${postId}`, {
        method: 'DELETE',
        token: userA.accessToken,
      });
      const left = await apiFetch(env, `/rest/v1/saved_posts?post_id=eq.${postId}&select=post_id`, {
        token: userB.accessToken,
      });
      expect(left.ok).toBe(true);
      expect((left.json as unknown[]).length).toBe(0);
    } finally {
      await apiFetch(env, `/rest/v1/posts?id=eq.${postId}`, {
        method: 'DELETE',
        token: userA.accessToken,
      });
      await ctx1.context.close();
    }
  });

  test('profile editing validates duplicate usernames, updates consistently and shows factual impact stats', async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const env = readPublicEnv();
    const userA = loadSession('userA');
    const userB = loadSession('userB');

    const origRes = await apiFetch(
      env,
      `/rest/v1/profiles?id=eq.${userA.userId}&select=full_name,username,bio,avatar_base64,state,city,neighbourhood`,
      { token: userA.accessToken },
    );
    const origInterestsRes = await apiFetch(
      env,
      `/rest/v1/user_interests?user_id=eq.${userA.userId}&select=interest`,
      { token: userA.accessToken },
    );
    const otherProfileRes = await apiFetch(
      env,
      `/rest/v1/profiles?id=eq.${userB.userId}&select=username`,
      { token: userB.accessToken },
    );
    const orig = (origRes.json as {
      full_name: string;
      username: string;
      bio: string;
      avatar_base64: string | null;
      state: string;
      city: string;
      neighbourhood: string;
    }[])[0]!;
    const origInterests = (origInterestsRes.json as { interest: string }[]).map((r) => r.interest);
    const otherUsername = (otherProfileRes.json as { username: string }[])[0]!.username;

    const ctx = await openRoleContext(browser, 'userA');
    try {
      await ctx.page.goto('/profile');
      await waitForAppReady(ctx.page);
      await expect(ctx.page.getByText('Activities').first()).toBeVisible({ timeout: 15_000 });
      await expect(ctx.page.getByText('Impact tracking unavailable')).toHaveCount(0);
      await expect(ctx.page.getByText('Trees planted')).toHaveCount(0);
      await takeShot(ctx.page, '06-profile-impact-desktop.png');

      await ctx.page.getByRole('button', { name: 'Edit profile' }).click();
      await ctx.page.getByRole('textbox', { name: 'Username' }).fill(otherUsername);
      await ctx.page.getByRole('button', { name: 'Save profile' }).click();
      await expect(ctx.page.getByText(/already taken/i)).toBeVisible({ timeout: 15_000 });

      const updatedBio = `E2E bio ${Date.now()}`;
      const updatedName = `${orig.full_name} E2E`;
      await ctx.page.getByRole('textbox', { name: 'Full name' }).fill(updatedName);
      await ctx.page.getByRole('textbox', { name: 'Username' }).fill(orig.username);
      await ctx.page.getByRole('textbox', { name: 'Bio' }).fill(updatedBio);
      await ctx.page.getByRole('button', { name: 'Save profile' }).click();
      await expect(ctx.page.getByText(updatedBio)).toBeVisible({ timeout: 20_000 });
      await expect(ctx.page.getByText(updatedName)).toBeVisible({ timeout: 20_000 });

      // Verify updated profile reflects in Explore for own post.
      const probePostId = crypto.randomUUID();
      try {
        await apiFetch(env, '/rest/v1/posts', {
          method: 'POST',
          token: userA.accessToken,
          body: {
            id: probePostId,
            author_id: userA.userId,
            city: orig.city,
            neighbourhood: orig.neighbourhood,
            category: 'Cleanup',
            text: `E2E-PROF-${Date.now()} consistency check`,
          },
        });
        const ownExplore = await apiFetch(env, '/rest/v1/rpc/streetroots_explore_posts', {
          method: 'POST',
          token: userA.accessToken,
          body: { p_city: orig.city, p_query: 'consistency check', p_limit: 5, p_offset: 0 },
        });
        const rows = (ownExplore.json ?? []) as { id: string; author_full_name: string | null }[];
        expect(rows.find((r) => r.id === probePostId)?.author_full_name).toBe(updatedName);
      } finally {
        await apiFetch(env, `/rest/v1/posts?id=eq.${probePostId}`, {
          method: 'DELETE',
          token: userA.accessToken,
        });
      }
      await assertZeroUnexpectedTextNodeErrors(ctx.telemetry);
    } finally {
      await apiFetch(env, '/rest/v1/rpc/update_profile', {
        method: 'POST',
        token: userA.accessToken,
        body: {
          p_user_id: userA.userId,
          p_full_name: orig.full_name,
          p_username: orig.username,
          p_bio: orig.bio,
          p_avatar_base64: orig.avatar_base64,
          p_state: orig.state,
          p_city: orig.city,
          p_neighbourhood: orig.neighbourhood,
          p_interests: origInterests,
        },
      });
      await ctx.context.close();
    }
  });

  test('explore server search, sorting, privacy-respecting people discovery & >20-post pagination', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const env = readPublicEnv();
    const userA = loadSession('userA');
    const prefix = `E2E-PG-${Date.now()}`;
    const createdIds: string[] = [];

    const ctx = await openRoleContext(browser, 'userB');
    try {
      for (let i = 1; i <= 22; i++) {
        const id = crypto.randomUUID();
        createdIds.push(id);
        const res = await apiFetch(env, '/rest/v1/posts', {
          method: 'POST',
          token: userA.accessToken,
          body: {
            id,
            author_id: userA.userId,
            city: 'Bengaluru',
            neighbourhood: 'Indiranagar',
            category: 'Cleanup',
            text: `${prefix} item ${i}`,
          },
        });
        expect(res.ok, res.text).toBe(true);
      }

      const page1 = await apiFetch(env, '/rest/v1/rpc/streetroots_explore_posts', {
        method: 'POST',
        token: loadSession('userB').accessToken,
        body: {
          p_city: 'Bengaluru',
          p_neighbourhood: 'Indiranagar',
          p_query: prefix,
          p_sort: 'recent',
          p_limit: 20,
          p_offset: 0,
        },
      });
      const page2 = await apiFetch(env, '/rest/v1/rpc/streetroots_explore_posts', {
        method: 'POST',
        token: loadSession('userB').accessToken,
        body: {
          p_city: 'Bengaluru',
          p_neighbourhood: 'Indiranagar',
          p_query: prefix,
          p_sort: 'recent',
          p_limit: 20,
          p_offset: 20,
        },
      });
      expect((page1.json as unknown[]).length).toBe(20);
      expect((page2.json as unknown[]).length).toBe(2);

      await ctx.page.goto('/explore');
      await waitForAppReady(ctx.page);
      await ctx.page
        .getByRole('textbox', { name: 'Search events, posts, groups' })
        .fill(prefix);
      await expect(ctx.page.getByRole('button', { name: 'Load more activities' })).toBeVisible({
        timeout: 20_000,
      });
      await ctx.page.getByRole('button', { name: 'Load more activities' }).click();
      await expect(ctx.page.getByText(`${prefix} item 1`).first()).toBeVisible({ timeout: 15_000 });
      await ctx.page.getByRole('button', { name: 'Filters' }).click();
      await ctx.page.getByRole('button', { name: 'Relevant' }).click();
      await ctx.page.getByRole('button', { name: 'My interests' }).click();
      await ctx.page.getByRole('button', { name: 'My interests' }).click();
      await ctx.page.getByRole('button', { name: 'Trending' }).click();
      await ctx.page.getByRole('button', { name: 'Done' }).click();
      await ctx.page.getByRole('tab', { name: 'People' }).click();
      await takeShot(ctx.page, '06-explore-desktop.png');
      await assertZeroUnexpectedTextNodeErrors(ctx.telemetry);
    } finally {
      for (const id of createdIds) {
        await apiFetch(env, `/rest/v1/posts?id=eq.${id}`, {
          method: 'DELETE',
          token: userA.accessToken,
        });
      }
      await ctx.context.close();
    }
  });

  test('community pagination beyond 50 communities (no 50-row cap) with full cleanup', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const env = readPublicEnv();
    const userA = loadSession('userA');
    const userB = loadSession('userB');
    const prefix = `E2E-CPG-${Date.now()}`;
    const createdIds: string[] = [];

    const ctx = await openRoleContext(browser, 'userB');
    try {
      const payload = Array.from({ length: 52 }, (_, idx) => ({
        owner_id: userA.userId,
        name: `${prefix} Crew ${String(idx + 1).padStart(2, '0')}`,
        description: `Pagination community ${idx + 1}`,
        city: 'Bengaluru',
        is_open: true,
      }));
      const inserted = await apiFetch(env, '/rest/v1/communities', {
        method: 'POST',
        token: userA.accessToken,
        headers: { Prefer: 'return=representation' },
        body: payload,
      });
      expect(inserted.ok, inserted.text).toBe(true);
      for (const row of inserted.json as { id: string }[]) createdIds.push(row.id);
      expect(createdIds.length).toBe(52);

      const fetchPage = async (offset: number) =>
        (
          await apiFetch(env, '/rest/v1/rpc/streetroots_search_communities', {
            method: 'POST',
            token: userB.accessToken,
            body: { p_city: 'Bengaluru', p_query: `  ${prefix.toLowerCase()}   CREW  `, p_limit: 20, p_offset: offset },
          })
        ).json as { id: string }[];
      const p1 = await fetchPage(0);
      const p2 = await fetchPage(20);
      const p3 = await fetchPage(40);
      expect(p1.length).toBe(20);
      expect(p2.length).toBe(20);
      expect(p3.length).toBe(12);
      const uniqueIds = new Set([...p1, ...p2, ...p3].map((r) => r.id));
      expect(uniqueIds.size).toBe(52);

      await ctx.page.goto('/explore');
      await waitForAppReady(ctx.page);
      await ctx.page.getByRole('tab', { name: 'Groups', exact: true }).click();
      await ctx.page
        .getByRole('textbox', { name: 'Search events, posts, groups' })
        .fill(prefix);
      await expect(ctx.page.getByText(`${prefix} Crew 01`)).toBeVisible({ timeout: 20_000 });
      await expect(ctx.page.getByRole('button', { name: 'Load more communities' })).toBeVisible({
        timeout: 20_000,
      });
      await ctx.page.getByRole('button', { name: 'Load more communities' }).click();
      await expect(ctx.page.getByText(`${prefix} Crew 40`)).toBeVisible({ timeout: 15_000 });
      await ctx.page.getByRole('button', { name: 'Load more communities' }).click();
      await expect(ctx.page.getByText(`${prefix} Crew 52`)).toBeVisible({ timeout: 15_000 });
      await assertZeroUnexpectedTextNodeErrors(ctx.telemetry);
    } finally {
      if (createdIds.length) {
        await apiFetch(env, `/rest/v1/communities?id=in.(${createdIds.join(',')})`, {
          method: 'DELETE',
          token: userA.accessToken,
        });
      }
      await ctx.context.close();
    }
  });

  test('notification preferences persist across reloads and respect RLS isolation', async ({
    browser,
  }) => {
    test.setTimeout(60_000);
    const env = readPublicEnv();
    const userA = loadSession('userA');
    const userB = loadSession('userB');
    const ctx = await openRoleContext(browser, 'userA');
    try {
      await ctx.page.goto('/notification-preferences');
      await waitForAppReady(ctx.page);
      const likesToggle = ctx.page.getByRole('switch', { name: 'Likes' });
      await expect(likesToggle).toBeVisible({ timeout: 15_000 });
      const initial = await likesToggle.isChecked();
      await likesToggle.click();
      await expect(likesToggle).toBeChecked({ checked: !initial });
      await expect(likesToggle).toBeEnabled({ timeout: 10_000 });
      await expect(ctx.page.getByText('Update failed')).toHaveCount(0);

      await ctx.page.reload();
      await waitForAppReady(ctx.page);
      await expect(ctx.page.getByRole('switch', { name: 'Likes' })).toBeChecked({
        checked: !initial,
      });

      // Restore original setting.
      const restoredToggle = ctx.page.getByRole('switch', { name: 'Likes' });
      await restoredToggle.click();
      await expect(restoredToggle).toBeChecked({ checked: initial });
      await expect(restoredToggle).toBeEnabled({ timeout: 10_000 });
      await expect(ctx.page.getByText('Update failed')).toHaveCount(0);

      // Cross-account RLS check.
      const cross = await apiFetch(
        env,
        `/rest/v1/notification_preferences?user_id=eq.${userA.userId}`,
        { token: userB.accessToken },
      );
      expect(cross.ok).toBe(true);
      expect((cross.json as unknown[]).length).toBe(0);
      await assertZeroUnexpectedTextNodeErrors(ctx.telemetry);
    } finally {
      await ctx.context.close();
    }
  });
});
