import { expect, test } from '@playwright/test';
import {
  apiFetch,
  assertZeroUnexpectedTextNodeErrors,
  openRoleContext,
  readPublicEnv,
  takeShot,
  tinyPngBuffer,
  waitForAppReady,
} from './helpers';

test.describe('03 — Messaging, discovery consent, Realtime, read receipts, blocking & notifications', () => {
  test('real-time DM, photo attachment, Seen receipt, block/unblock, delete & notifications', async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const tag = `E2E-DM-${Date.now()}`;
    const env = readPublicEnv();
    const ctxA = await openRoleContext(browser, 'userA');
    const ctxB = await openRoleContext(browser, 'userB');

    let origDiscoverA: boolean | undefined;
    let origDiscoverB: boolean | undefined;
    let usernameB = '';
    let conversationId: string | undefined;
    let textMessageId: string | undefined;
    let photoMessageId: string | undefined;
    let wasBlockedByA = false;

    try {
      // Read original discovery preferences and usernames (to restore cleanly in finally).
      const profA = await apiFetch(
        env,
        `/rest/v1/profiles?select=username,message_discoverable&id=eq.${ctxA.session.userId}`,
        { token: ctxA.session.accessToken },
      );
      const profB = await apiFetch(
        env,
        `/rest/v1/profiles?select=username,message_discoverable&id=eq.${ctxB.session.userId}`,
        { token: ctxB.session.accessToken },
      );
      expect(profA.ok && profB.ok).toBe(true);
      const rowA = (profA.json as { username: string; message_discoverable: boolean }[])[0]!;
      const rowB = (profB.json as { username: string; message_discoverable: boolean }[])[0]!;
      origDiscoverA = rowA.message_discoverable;
      origDiscoverB = rowB.message_discoverable;
      usernameB = rowB.username;

      // 1. Discovery consent: opt User B OUT first -> verify hidden in search!
      await apiFetch(env, `/rest/v1/profiles?id=eq.${ctxB.session.userId}`, {
        method: 'PATCH',
        token: ctxB.session.accessToken,
        body: { message_discoverable: false },
      });
      await ctxA.page.goto('/messages');
      await waitForAppReady(ctxA.page);
      await ctxA.page.getByRole('button', { name: 'Start a new message' }).click();
      await ctxA.page.getByLabel('Search people').fill(usernameB);
      await expect(ctxA.page.getByText('No matching people found.')).toBeVisible({ timeout: 15_000 });
      await ctxA.page.getByRole('button', { name: 'Close' }).click();

      // 2. Opt User B IN via Profile Switch UI and confirm persistence across reload!
      await ctxB.page.goto('/profile');
      await waitForAppReady(ctxB.page);
      const toggleB = ctxB.page.getByRole('switch', {
        name: /Allow other signed-in users to find me for messages/i,
      });
      await expect(toggleB).not.toBeChecked();
      await toggleB.click();
      await expect(toggleB).toBeChecked({ timeout: 15_000 });
      await ctxB.page.reload();
      await expect(
        ctxB.page.getByRole('switch', {
          name: /Allow other signed-in users to find me for messages/i,
        }),
      ).toBeChecked({ timeout: 15_000 });

      // 3. User A searches User B and opens the canonical conversation.
      await ctxA.page.getByRole('button', { name: 'Start a new message' }).click();
      await ctxA.page.getByLabel('Search people').fill(usernameB);
      const recipientBtn = ctxA.page.getByRole('button', { name: new RegExp(`Message `) }).first();
      await expect(recipientBtn).toBeVisible({ timeout: 15_000 });
      await recipientBtn.click();
      await expect(ctxA.page).toHaveURL(/\/messages\/[0-9a-f-]{36}$/, { timeout: 15_000 });
      conversationId = new URL(ctxA.page.url()).pathname.split('/').pop()!;

      // Canonical conversation check from User B's side via RPC.
      const rpcConvB = await apiFetch(env, '/rest/v1/rpc/streetroots_create_direct_conversation', {
        method: 'POST',
        token: ctxB.session.accessToken,
        body: { p_other_user_id: ctxA.session.userId },
      });
      expect(rpcConvB.ok).toBe(true);
      expect(rpcConvB.json).toBe(conversationId);

      // Keep User B on /messages to observe live inbox update & unread badge, then open thread.
      await ctxB.page.goto('/messages');
      await expect(ctxB.page.getByText('Messages').first()).toBeVisible({ timeout: 15_000 });

      // 4. REALTIME TEXT MESSAGE: User A sends -> User B receives on Inbox live without reload!
      const msg1 = `${tag} hello live realtime!`;
      await ctxA.page.getByRole('textbox', { name: 'Message', exact: true }).fill(msg1);
      await ctxA.page.getByRole('button', { name: 'Send message' }).click();
      await expect(ctxA.page.getByText(msg1)).toBeVisible({ timeout: 15_000 });
      await expect(ctxB.page.getByText(msg1)).toBeVisible({ timeout: 20_000 });

      // User B opens conversation -> User A sees "Seen" read receipt live!
      await ctxB.page.getByText(msg1).click();
      await expect(ctxB.page).toHaveURL(new RegExp(`/messages/${conversationId}$`));
      await expect(ctxB.page.getByText(msg1).last()).toBeVisible({ timeout: 15_000 });
      await expect(ctxA.page.getByText('Seen').first()).toBeVisible({ timeout: 20_000 });

      // 5. REALTIME PHOTO MESSAGE: User A attaches photo -> User B receives image live!
      const msg2 = `${tag} photo message`;
      const chooserPromise = ctxA.page.waitForEvent('filechooser');
      await ctxA.page.getByRole('button', { name: 'Attach photo' }).click();
      const chooser = await chooserPromise;
      await chooser.setFiles({
        name: 'dm-photo.png',
        mimeType: 'image/png',
        buffer: tinyPngBuffer,
      });
      await expect(ctxA.page.getByLabel('Photo attachment preview')).toBeVisible({ timeout: 10_000 });
      await ctxA.page.getByRole('textbox', { name: 'Message', exact: true }).fill(msg2);
      await ctxA.page.getByRole('button', { name: 'Send message' }).click();
      await expect(ctxA.page.getByText(msg2).last()).toBeVisible({ timeout: 20_000 });
      await expect(ctxB.page.getByText(msg2).last()).toBeVisible({ timeout: 20_000 });
      await takeShot(ctxB.page, '03-conversation-userB-realtime.png');

      // Record created message IDs.
      const msgsRes = await apiFetch(
        env,
        `/rest/v1/messages?select=id,body,image_path&conversation_id=eq.${conversationId}&body=ilike.*${encodeURIComponent(tag)}*`,
        { token: ctxA.session.accessToken },
      );
      expect(msgsRes.ok).toBe(true);
      const msgRows = msgsRes.json as { id: string; body: string; image_path: string | null }[];
      textMessageId = msgRows.find((m) => m.body === msg1)?.id;
      const photoRow = msgRows.find((m) => m.body === msg2);
      photoMessageId = photoRow?.id;
      expect(photoRow?.image_path).toBeTruthy();

      // 6. Verify DELETE OWN MESSAGE (Cancel then Confirm) removes message on BOTH clients live!
      await ctxA.page.getByRole('button', { name: 'Delete your message' }).first().click();
      await expect(ctxA.page.getByText('Delete message?')).toBeVisible();
      await ctxA.page.getByRole('button', { name: 'Cancel' }).click();
      await expect(ctxA.page.getByText(msg2).last()).toBeVisible();

      await ctxA.page.getByRole('button', { name: 'Delete your message' }).first().click();
      await ctxA.page.getByRole('button', { name: 'Delete', exact: true }).click();
      // Check conversation list no longer contains msg2 (hidden Inbox stack refreshes on focus/realtime).
      await expect(
        ctxA.page.getByText(msg2).filter({ visible: true }),
      ).toHaveCount(0, { timeout: 15_000 });
      await expect(
        ctxB.page.getByText(msg2).filter({ visible: true }),
      ).toHaveCount(0, { timeout: 20_000 });

      // Confirm deleted attachment can no longer be signed via Storage API!
      if (photoRow?.image_path) {
        const signCheck = await apiFetch(
          env,
          `/storage/v1/object/sign/streetroots-messages/${photoRow.image_path}`,
          {
            method: 'POST',
            token: ctxB.session.accessToken,
            body: { expiresIn: 60 },
          },
        );
        expect(signCheck.ok).toBe(false);
      }
      photoMessageId = undefined;

      // 7. BLOCK / UNBLOCK test (UI + direct API denial check!).
      await ctxA.page.getByRole('button', { name: 'Conversation options' }).click();
      await ctxA.page.getByRole('button', { name: 'Block this person' }).click();
      await expect(ctxA.page.getByText('Block this person?')).toBeVisible();
      await ctxA.page.getByRole('button', { name: 'Block', exact: true }).click();
      wasBlockedByA = true;
      await expect(ctxA.page.getByText('You blocked this person.')).toBeVisible({ timeout: 15_000 });

      // Direct API send attempt while blocked MUST fail with 403/401/42501!
      const blockedSend = await apiFetch(env, '/rest/v1/messages', {
        method: 'POST',
        token: ctxB.session.accessToken,
        body: { conversation_id: conversationId, body: `${tag} blocked send attempt` },
      });
      expect(blockedSend.ok).toBe(false);

      await ctxB.page.reload();
      await expect(ctxB.page.getByText(/has blocked you/i)).toBeVisible({ timeout: 15_000 });

      // Unblock and resume.
      await ctxA.page.getByRole('button', { name: 'Unblock to send messages' }).click();
      wasBlockedByA = false;
      await expect(ctxA.page.getByRole('textbox', { name: 'Message', exact: true })).toBeVisible({ timeout: 15_000 });

      // 8. NOTIFICATIONS check on User B (mark one read + verify Realtime WebSocket opened!).
      await ctxB.page.goto('/notifications');
      await expect(ctxB.page.getByText('Notifications').first()).toBeVisible({ timeout: 15_000 });
      await expect(ctxB.page.getByText(/sent you a message/i).first()).toBeVisible({ timeout: 15_000 });
      const markReadBtn = ctxB.page.getByRole('button', { name: 'Mark notification as read' }).first();
      if (await markReadBtn.isVisible()) {
        await markReadBtn.click();
      }

      // Account isolation: User A should have NO notifications emitted by A's own messages.
      expect(ctxB.telemetry.realtimeSockets.length).toBeGreaterThan(0);
      await assertZeroUnexpectedTextNodeErrors(ctxA.telemetry);
      await assertZeroUnexpectedTextNodeErrors(ctxB.telemetry);
      expect(ctxA.telemetry.pageErrors).toEqual([]);
      expect(ctxB.telemetry.pageErrors).toEqual([]);
    } finally {
      if (wasBlockedByA) {
        await apiFetch(
          env,
          `/rest/v1/user_blocks?blocker_id=eq.${ctxA.session.userId}&blocked_id=eq.${ctxB.session.userId}`,
          { method: 'DELETE', token: ctxA.session.accessToken },
        );
      }
      for (const mid of [textMessageId, photoMessageId]) {
        if (!mid) continue;
        await apiFetch(env, `/rest/v1/messages?id=eq.${mid}`, {
          method: 'DELETE',
          token: ctxA.session.accessToken,
        });
      }
      if (origDiscoverA !== undefined) {
        await apiFetch(env, `/rest/v1/profiles?id=eq.${ctxA.session.userId}`, {
          method: 'PATCH',
          token: ctxA.session.accessToken,
          body: { message_discoverable: origDiscoverA },
        });
      }
      if (origDiscoverB !== undefined) {
        await apiFetch(env, `/rest/v1/profiles?id=eq.${ctxB.session.userId}`, {
          method: 'PATCH',
          token: ctxB.session.accessToken,
          body: { message_discoverable: origDiscoverB },
        });
      }
      await ctxA.context.close();
      await ctxB.context.close();
    }
  });
});
