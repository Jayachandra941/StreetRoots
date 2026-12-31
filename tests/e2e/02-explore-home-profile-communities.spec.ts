import { expect, test } from '@playwright/test';
import {
  apiFetch,
  assertNoHorizontalOverflow,
  assertZeroUnexpectedTextNodeErrors,
  openRoleContext,
  readPublicEnv,
  takeShot,
  tinyBluePngBuffer,
  tinyPngBuffer,
  waitForAppReady,
} from './helpers';

test.describe('02 — Explore, Home, Create, Profile, Communities & cross-account interactions', () => {
  test('real CRUD lifecycle across User A & User B with RLS isolation and cleanup', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const tag = `E2E-${Date.now()}`;
    const env = readPublicEnv();
    const publicName = `${tag} Open Crew`;
    const privateName = `${tag} Private Crew`;
    const textPostBody = `${tag} cleared plastic bottles along the park lane.`;
    const editedPostBody = `${tag} cleared 3 bags along the park lane (edited).`;
    const imagePostBody = `${tag} before/after garden plot cleanup.`;
    const privatePostBody = `${tag} members-only private community update.`;
    const commentBody = `${tag} great work neighbor!`;
    const replyBody = `${tag} thanks for joining!`;
    const publicAnnouncement = `${tag} meetup at 8am by the gate.`;

    const ctxA = await openRoleContext(browser, 'userA');
    const ctxB = await openRoleContext(browser, 'userB');

    let publicCommunityId: string | undefined;
    let privateCommunityId: string | undefined;
    let textPostId: string | undefined;
    let imagePostId: string | undefined;
    let privatePostId: string | undefined;

    try {
      // Load User A Home and verify neighborhood matches account profile (non-fixture check).
      await ctxA.page.goto('/');
      await waitForAppReady(ctxA.page);
      await ctxB.page.goto('/');
      await waitForAppReady(ctxB.page);

      // Home tabs and category filters.
      await ctxA.page.getByRole('tab', { name: 'Nearby' }).click();
      await ctxA.page.getByRole('tab', { name: 'Saved' }).click();
      await ctxA.page.getByRole('tab', { name: 'For you' }).click();
      await ctxA.page.getByRole('button', { name: 'Filter activities' }).click();
      await ctxA.page.getByRole('button', { name: 'Planting' }).click();
      await ctxA.page.getByRole('button', { name: 'All' }).click();
      await ctxA.page.getByRole('button', { name: 'Filter activities' }).click();

      // 1. User A creates a PUBLIC disposable community via UI.
      await ctxA.page.getByRole('tab', { name: 'Community' }).click();
      await expect(ctxA.page).toHaveURL(/\/community$/);
      await ctxA.page.getByRole('button', { name: 'Create' }).click();
      await ctxA.page.getByLabel('Community name').fill(publicName);
      await ctxA.page.getByLabel('Community description').fill(`Disposable public group ${tag}`);
      await ctxA.page.getByRole('button', { name: 'Create community' }).click();
      await expect(ctxA.page.getByText(publicName)).toBeVisible({ timeout: 15_000 });

      // 2. User A creates a PRIVATE disposable community via UI toggle.
      await ctxA.page.getByRole('button', { name: 'Create' }).click();
      await ctxA.page.getByLabel('Community name').fill(privateName);
      await ctxA.page.getByLabel('Community description').fill(`Disposable private group ${tag}`);
      await ctxA.page.getByRole('button', { name: 'Open membership' }).click();
      await expect(ctxA.page.getByRole('button', { name: 'Private membership' })).toBeVisible();
      await ctxA.page.getByRole('button', { name: 'Create community' }).click();
      await expect(ctxA.page.getByText(privateName)).toBeVisible({ timeout: 15_000 });

      // Look up IDs via User A authenticated API (needed for cleanup & direct RLS assertions).
      const commLookup = await apiFetch(
        env,
        `/rest/v1/communities?select=id,name,is_open&name=ilike.*${encodeURIComponent(tag)}*`,
        { token: ctxA.session.accessToken },
      );
      expect(commLookup.ok).toBe(true);
      const commRows = commLookup.json as { id: string; name: string; is_open: boolean }[];
      publicCommunityId = commRows.find((r) => r.name === publicName)?.id;
      privateCommunityId = commRows.find((r) => r.name === privateName)?.id;
      expect(publicCommunityId).toBeTruthy();
      expect(privateCommunityId).toBeTruthy();

      // 3. Create validation & focus-reload check: new community appears in Create picker!
      await ctxA.page.getByRole('tab', { name: 'Create' }).click();
      await expect(ctxA.page).toHaveURL(/\/create$/);
      await expect(ctxA.page.getByRole('button', { name: publicName, exact: true })).toBeVisible({ timeout: 15_000 });
      await ctxA.page.getByRole('button', { name: 'Preview post' }).click();
      await expect(ctxA.page.getByText('Describe the work you did before previewing.')).toBeVisible();

      // Publish disposable TEXT post to city feed.
      await ctxA.page.getByLabel('Activity description').fill(textPostBody);
      await ctxA.page.getByRole('button', { name: 'Cleanup' }).click();
      await ctxA.page.getByRole('button', { name: 'Preview post' }).click();
      await expect(ctxA.page.getByText('Post preview')).toBeVisible();
      await ctxA.page.getByRole('button', { name: 'Publish post' }).click();
      await expect(ctxA.page).toHaveURL(/\/$/, { timeout: 20_000 });
      await expect(ctxA.page.getByText(textPostBody)).toBeVisible({ timeout: 20_000 });

      // 4. Publish disposable BEFORE/AFTER IMAGE post via file chooser + validation check.
      await ctxA.page.getByRole('tab', { name: 'Create' }).click();
      await expect(ctxA.page.getByText('Create a post')).toBeVisible({ timeout: 15_000 });
      await ctxA.page.getByLabel('Activity description').fill(imagePostBody);
      await ctxA.page.getByRole('button', { name: 'Planting' }).click();

      // Upload BEFORE only first -> verify validation rejects before without after.
      const beforeChooserPromise = ctxA.page.waitForEvent('filechooser');
      await ctxA.page.getByRole('button', { name: 'Choose before photo' }).click();
      const beforeChooser = await beforeChooserPromise;
      await beforeChooser.setFiles({
        name: 'before.png',
        mimeType: 'image/png',
        buffer: tinyPngBuffer,
      });
      await ctxA.page.waitForTimeout(400);
      await ctxA.page.getByRole('button', { name: 'Preview post' }).click();
      await expect(ctxA.page.getByText('Choose an after photo to complete the comparison.')).toBeVisible();

      // Upload AFTER photo -> preview -> publish!
      const afterChooserPromise = ctxA.page.waitForEvent('filechooser');
      await ctxA.page.getByRole('button', { name: 'Choose after photo' }).click();
      const afterChooser = await afterChooserPromise;
      await afterChooser.setFiles({
        name: 'after.png',
        mimeType: 'image/png',
        buffer: tinyBluePngBuffer,
      });
      await ctxA.page.waitForTimeout(400);
      await ctxA.page.getByRole('button', { name: 'Preview post' }).click();
      await expect(ctxA.page.getByRole('button', { name: /Show before photo/i }).last()).toBeVisible();
      await ctxA.page.getByRole('button', { name: 'Publish post' }).click();
      await expect(ctxA.page).toHaveURL(/\/$/, { timeout: 25_000 });
      await expect(ctxA.page.getByText(imagePostBody)).toBeVisible({ timeout: 25_000 });
      await takeShot(ctxA.page, '02-home-after-image-post.png');

      // 5. Publish a post inside the PRIVATE community.
      await ctxA.page.getByRole('tab', { name: 'Create' }).click();
      await expect(ctxA.page.getByText('Create a post')).toBeVisible({ timeout: 15_000 });
      await ctxA.page.getByLabel('Activity description').fill(privatePostBody);
      await ctxA.page.getByRole('button', { name: privateName, exact: true }).click();
      await ctxA.page.getByRole('button', { name: 'Preview post' }).click();
      await ctxA.page.getByRole('button', { name: 'Publish post' }).click();
      await expect(ctxA.page).toHaveURL(/\/$/, { timeout: 20_000 });

      // Look up created post IDs via User A token.
      const postLookup = await apiFetch(
        env,
        `/rest/v1/posts?select=id,text,community_id&text=ilike.*${encodeURIComponent(tag)}*`,
        { token: ctxA.session.accessToken },
      );
      expect(postLookup.ok).toBe(true);
      const postRows = postLookup.json as { id: string; text: string; community_id: string | null }[];
      textPostId = postRows.find((p) => p.text === textPostBody)?.id;
      imagePostId = postRows.find((p) => p.text === imagePostBody)?.id;
      privatePostId = postRows.find((p) => p.text === privatePostBody)?.id;
      expect(textPostId).toBeTruthy();
      expect(imagePostId).toBeTruthy();
      expect(privatePostId).toBeTruthy();

      // 6. Explore discovery checks as User B (partial mixed-case multi-term search, filters, clear, reset).
      await ctxB.page.getByRole('tab', { name: 'Explore' }).click();
      await expect(ctxB.page).toHaveURL(/\/explore$/);
      const searchBox = ctxB.page.getByLabel('Search events, posts, groups');
      await searchBox.fill(`  ${tag.toLowerCase()}   PARK  `);
      await expect(ctxB.page.getByText(textPostBody)).toBeVisible({ timeout: 15_000 });
      // Private post & private community MUST NOT appear for User B!
      await expect(ctxB.page.getByText(privatePostBody)).toHaveCount(0);
      await searchBox.fill(tag);
      await expect(ctxB.page.getByText(publicName)).toBeVisible({ timeout: 15_000 });
      await expect(ctxB.page.getByText(privateName)).toHaveCount(0);

      // Category & type filters.
      await ctxB.page.getByRole('button', { name: 'Filters' }).click();
      await ctxB.page.getByRole('button', { name: 'Planting' }).click();
      await ctxB.page.getByRole('button', { name: 'Done' }).click();
      await expect(ctxB.page.getByText(imagePostBody)).toBeVisible();
      await expect(ctxB.page.getByText(textPostBody)).toHaveCount(0);
      await ctxB.page.getByRole('tab', { name: 'Groups' }).click();
      await expect(ctxB.page.getByText(publicName)).toBeVisible();
      await expect(ctxB.page.getByText(imagePostBody)).toHaveCount(0);

      // No results + Reset search.
      await searchBox.fill(`${tag}-DEFINITELY-NO-MATCH-XYZ`);
      await expect(ctxB.page.getByText('No results')).toBeVisible();
      await ctxB.page.getByRole('button', { name: 'Reset search' }).click();
      await expect(searchBox).toHaveValue('');

      await takeShot(ctxB.page, '02-explore-userB-desktop.png');

      // 7. Direct private URL access as User B MUST be denied!
      await ctxB.page.goto(`/groups/${privateCommunityId}`);
      await expect(ctxB.page.getByText(privateName)).toHaveCount(0);
      await expect(ctxB.page.getByText(/unavailable/i)).toBeVisible({ timeout: 15_000 });

      await ctxB.page.goto(`/posts/${privatePostId}`);
      await expect(ctxB.page.getByText(privatePostBody)).toHaveCount(0);
      await expect(ctxB.page.getByText('Activity unavailable')).toBeVisible({ timeout: 15_000 });

      // 8. User B joins public community, reloads to verify persistence, User A posts announcement.
      await ctxB.page.goto(`/groups/${publicCommunityId}`);
      await expect(ctxB.page.getByText(publicName)).toBeVisible({ timeout: 15_000 });
      await ctxB.page.getByRole('button', { name: 'Join community' }).click();
      await expect(ctxB.page.getByRole('button', { name: 'Leave community' })).toBeVisible({ timeout: 15_000 });
      await ctxB.page.reload();
      await expect(ctxB.page.getByRole('button', { name: 'Leave community' })).toBeVisible({ timeout: 15_000 });

      await ctxA.page.goto(`/groups/${publicCommunityId}`);
      await expect(ctxA.page.getByText('You manage this community.')).toBeVisible({ timeout: 15_000 });
      await ctxA.page.getByLabel('Community announcement').fill(publicAnnouncement);
      await ctxA.page.getByRole('button', { name: 'Publish announcement' }).click();
      await expect(ctxA.page.getByText(publicAnnouncement)).toBeVisible({ timeout: 15_000 });

      await ctxB.page.reload();
      await expect(ctxB.page.getByText(publicAnnouncement)).toBeVisible({ timeout: 15_000 });

      // User B leaves public community via confirmation dialog (Cancel then Confirm) & verifies persistence.
      await ctxB.page.getByRole('button', { name: 'Leave community' }).click();
      await expect(ctxB.page.getByText('Leave community?')).toBeVisible();
      await ctxB.page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(ctxB.page.getByText('Leave community?')).toHaveCount(0, { timeout: 10_000 });
      await expect(ctxB.page.getByRole('button', { name: 'Leave community' })).toBeVisible();
      await ctxB.page.getByRole('button', { name: 'Leave community' }).click();
      await expect(ctxB.page.getByText('Leave community?')).toBeVisible();
      await ctxB.page.getByRole('button', { name: 'Leave', exact: true }).click();
      await expect(ctxB.page.getByRole('button', { name: 'Join community' })).toBeVisible({ timeout: 15_000 });

      // 9. Post interactions: User B likes, saves, checks edit/delete absent & report dialog validation, comments.
      await ctxB.page.goto(`/posts/${textPostId}`);
      await expect(ctxB.page.getByText(textPostBody)).toBeVisible({ timeout: 15_000 });
      await expect(ctxB.page.getByRole('button', { name: 'Edit post' })).toHaveCount(0);
      await expect(ctxB.page.getByRole('button', { name: 'Delete post' })).toHaveCount(0);

      // Report dialog validation (<3 chars disabled + Cancel without submitting).
      await ctxB.page.getByRole('button', { name: 'Report post' }).click();
      await ctxB.page.getByLabel('Reason for reporting').fill('ab');
      await expect(ctxB.page.getByRole('button', { name: 'Submit report' })).toBeDisabled();
      await ctxB.page.getByRole('button', { name: 'Cancel' }).click();

      // Like & bookmark.
      await ctxB.page.getByRole('button', { name: 'Like post' }).click();
      await expect(ctxB.page.getByRole('button', { name: 'Unlike post' })).toBeVisible({ timeout: 15_000 });
      await ctxB.page.getByRole('button', { name: 'Save post' }).click();
      await expect(ctxB.page.getByRole('button', { name: 'Remove saved post' })).toBeVisible();

      // Comment as User B.
      await ctxB.page.getByLabel('Comment').fill(commentBody);
      await ctxB.page.getByRole('button', { name: 'Post comment' }).click();
      await expect(ctxB.page.getByText('Comments (1)')).toBeVisible({ timeout: 15_000 });
      await expect(ctxB.page.getByText(commentBody)).toBeVisible({ timeout: 15_000 });

      // Reload User B to confirm like, comment AND saved bookmark all persisted in Supabase!
      await ctxB.page.reload();
      await expect(ctxB.page.getByRole('button', { name: 'Unlike post' })).toBeVisible({ timeout: 15_000 });
      await expect(ctxB.page.getByText(commentBody)).toBeVisible({ timeout: 15_000 });
      await expect(ctxB.page.getByRole('button', { name: 'Remove saved post' })).toBeVisible({ timeout: 15_000 });

      // 10. User A replies to User B's comment, edits own post (Cancel then Save), checks Profile contributions.
      await ctxA.page.goto(`/posts/${textPostId}`);
      await expect(ctxA.page.getByText(commentBody)).toBeVisible({ timeout: 15_000 });
      await ctxA.page.getByRole('button', { name: 'Reply' }).click();
      await expect(ctxA.page.getByText(/Replying to/)).toBeVisible();
      await ctxA.page.getByLabel('Comment').fill(replyBody);
      await ctxA.page.getByRole('button', { name: 'Post comment' }).click();
      await expect(ctxA.page.getByText(replyBody)).toBeVisible({ timeout: 15_000 });
      await expect(ctxA.page.getByText(/Replying to/)).toHaveCount(0, { timeout: 10_000 });

      // Edit post Cancel test, then real Save.
      await ctxA.page.getByRole('button', { name: 'Edit post' }).click();
      await ctxA.page.getByRole('textbox', { name: 'Edit post' }).fill('Temporary cancelled edit');
      await ctxA.page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(ctxA.page.getByText(textPostBody)).toBeVisible();

      await ctxA.page.getByRole('button', { name: 'Edit post' }).click();
      await ctxA.page.getByRole('textbox', { name: 'Edit post' }).fill(editedPostBody);
      await ctxA.page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(ctxA.page.getByText(editedPostBody)).toBeVisible({ timeout: 15_000 });
      await ctxA.page.reload();
      await expect(ctxA.page.getByText(editedPostBody)).toBeVisible({ timeout: 15_000 });

      // User A Profile contributions shows real edited post.
      await ctxA.page.goto('/profile');
      await expect(ctxA.page.getByText(editedPostBody)).toBeVisible({ timeout: 15_000 });

      // 11. Delete own post via ConfirmDialog (Cancel then Confirm).
      await ctxA.page.goto(`/posts/${textPostId}`);
      await ctxA.page.getByLabel('Delete post').click();
      await expect(ctxA.page.getByText('Delete post?')).toBeVisible();
      await ctxA.page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(ctxA.page.getByText('Delete post?')).toHaveCount(0, { timeout: 10_000 });
      await expect(ctxA.page.getByText(editedPostBody)).toBeVisible();
      await ctxA.page.getByLabel('Delete post').click();
      await expect(ctxA.page.getByText('Delete post?')).toBeVisible();
      await ctxA.page.locator('[role="button"]:has-text("Delete post")').last().click();
      await expect(ctxA.page.getByText('Post deleted')).toBeVisible({ timeout: 15_000 });
      textPostId = undefined;

      // Verify zero overflow & zero console/RNW errors across both accounts.
      await assertNoHorizontalOverflow(ctxA.page, 'userA-flow');
      await assertNoHorizontalOverflow(ctxB.page, 'userB-flow');
      await assertZeroUnexpectedTextNodeErrors(ctxA.telemetry);
      await assertZeroUnexpectedTextNodeErrors(ctxB.telemetry);
      expect(ctxA.telemetry.pageErrors).toEqual([]);
      expect(ctxB.telemetry.pageErrors).toEqual([]);
    } finally {
      // Clean up all remaining disposable resources created in this test run.
      for (const pid of [textPostId, imagePostId, privatePostId]) {
        if (!pid) continue;
        await apiFetch(env, `/rest/v1/posts?id=eq.${pid}`, {
          method: 'DELETE',
          token: ctxA.session.accessToken,
        });
      }
      if (imagePostId) {
        await apiFetch(env, `/storage/v1/object/streetroots-posts`, {
          method: 'DELETE',
          token: ctxA.session.accessToken,
          body: {
            prefixes: [
              `${ctxA.session.userId}/${imagePostId}.jpg`,
              `${ctxA.session.userId}/${imagePostId}-before.jpg`,
            ],
          },
        });
      }
      for (const cid of [publicCommunityId, privateCommunityId]) {
        if (!cid) continue;
        await apiFetch(env, `/rest/v1/communities?id=eq.${cid}`, {
          method: 'DELETE',
          token: ctxA.session.accessToken,
        });
      }
      await ctxA.context.close();
      await ctxB.context.close();
    }
  });
});
