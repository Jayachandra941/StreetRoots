import assert from 'node:assert/strict';
import test from 'node:test';
import { notificationTarget, safePushRoute } from '../src/utils/notificationRoute.ts';
import type { SocialNotification } from '../src/services/supabase/notifications.ts';

const notification: SocialNotification = {
  notification_id: 'n1',
  notification_type: 'post_like',
  actor_id: 'u1',
  actor_full_name: 'Member',
  actor_username: 'member',
  actor_avatar_base64: null,
  community_name: null,
  post_id: 'p1',
  comment_id: null,
  conversation_id: null,
  community_id: null,
  announcement_id: null,
  event_id: null,
  event_title: null,
  created_at: '2026-01-01T10:00:00Z',
  read_at: null,
};

test('notification routes resolve only to their related protected resource', () => {
  assert.deepEqual(notificationTarget(notification), {
    pathname: '/posts/[id]',
    params: { id: 'p1' },
  });
  assert.deepEqual(
    notificationTarget({
      ...notification,
      notification_type: 'direct_message',
      post_id: null,
      conversation_id: 'c1',
    }),
    { pathname: '/messages/[id]', params: { id: 'c1' } },
  );
  assert.deepEqual(
    notificationTarget({
      ...notification,
      notification_type: 'community_announcement',
      post_id: null,
      community_id: 'g1',
    }),
    { pathname: '/groups/[id]', params: { id: 'g1' } },
  );
  for (const eventType of ['event_created', 'event_join', 'event_updated', 'event_cancelled'] as const) {
    assert.deepEqual(
      notificationTarget({
        ...notification,
        notification_type: eventType,
        post_id: null,
        event_id: 'e1',
      }),
      { pathname: '/events/[id]', params: { id: 'e1' } },
    );
    assert.equal(
      notificationTarget({
        ...notification,
        notification_type: eventType,
        post_id: null,
        event_id: null,
      }),
      null,
    );
  }
  assert.equal(
    notificationTarget({ ...notification, post_id: null }),
    null,
  );
});

test('safePushRoute allows only validated internal StreetRoots notification paths', () => {
  const sampleId = '11111111-1111-4111-8111-111111111111';
  assert.equal(safePushRoute(`/posts/${sampleId}`), `/posts/${sampleId}`);
  assert.equal(safePushRoute(`/events/${sampleId}`), `/events/${sampleId}`);
  assert.equal(safePushRoute(`/messages/${sampleId}`), `/messages/${sampleId}`);
  assert.equal(safePushRoute(`/groups/${sampleId}`), `/groups/${sampleId}`);
  assert.equal(safePushRoute('/notifications'), '/notifications');
  assert.equal(safePushRoute('https://evil.example/steal'), null);
  assert.equal(safePushRoute('/admin'), null);
  assert.equal(safePushRoute('/events/not-a-uuid'), null);
  assert.equal(safePushRoute(null), null);
});
