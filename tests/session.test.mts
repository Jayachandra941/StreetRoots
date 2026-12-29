import assert from 'node:assert/strict';
import test from 'node:test';
import { initialSession, reduceSession } from '../src/state/session.ts';

test('independent, reversible reactions never mutate the source session', () => {
  const initial = initialSession('north');
  const like = { type: 'toggle', list: 'liked', id: 'post-1' } as const;
  const liked = reduceSession(initial, like);
  const saved = reduceSession(liked, { ...like, list: 'saved' });
  assert.deepEqual(initial.liked, []);
  assert.deepEqual(liked.saved, []);
  assert.deepEqual(saved.saved, ['post-1']);
  assert.deepEqual(saved.liked, ['post-1']);
  assert.deepEqual(reduceSession(saved, like).liked, []);
});

test('switching areas keeps the draft location and other session choices', () => {
  const following = reduceSession(initialSession('north'), {
    type: 'toggle',
    list: 'following',
    id: 'crew',
  });
  const interested = reduceSession(following, { type: 'toggle', list: 'interested', id: 'walk' });
  const next = reduceSession(interested, {
    type: 'draft',
    value: { areaId: 'north', category: 'Planting', description: 'Planted a tree' },
  });
  const switched = reduceSession(next, { type: 'area', id: 'south' });
  assert.equal(switched.areaId, 'south');
  assert.equal(switched.draft?.areaId, 'north');
  assert.deepEqual(switched.following, ['crew']);
  assert.deepEqual(switched.interested, ['walk']);
  assert.equal(reduceSession(switched, { type: 'draft' }).draft, undefined);
});

test('reply drafts are isolated per group and reset in a new session', () => {
  const first = reduceSession(initialSession('north'), { type: 'reply', id: 'crew', text: 'Private' });
  const second = reduceSession(first, { type: 'reply', id: 'friends', text: 'Another draft' });
  assert.deepEqual(second.replies, { crew: 'Private', friends: 'Another draft' });
  assert.deepEqual(initialSession('north').replies, {});
});
