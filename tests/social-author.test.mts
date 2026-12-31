import assert from 'node:assert/strict';
import test from 'node:test';
import { socialAuthor } from '../src/utils/socialAuthor.ts';

const profile = {
  id: 'member-a',
  full_name: 'Asha Rao',
  username: 'asha',
  avatar_base64: 'photo',
};

test('visible content keeps the author ID when profile access is restricted', () => {
  const row = { author_id: profile.id, author: null };
  assert.deepEqual(socialAuthor(row, 1), {
    id: profile.id,
    name: 'StreetRoots member',
    username: null,
    avatar: 1,
  });
});

test('a visible author retains their name, handle and optional photo', () => {
  const row = { author_id: profile.id, author: profile };
  assert.deepEqual(socialAuthor(row, 1), {
    id: profile.id,
    name: profile.full_name,
    username: profile.username,
    avatar: { uri: 'data:image/jpeg;base64,photo' },
  });
  assert.equal(socialAuthor({ ...row, author: { ...profile, avatar_base64: null } }, 1).avatar, 1);
});

test('a mismatched embedded profile cannot supply another member’s identity', () => {
  const row = { author_id: 'member-b', author: profile };
  assert.deepEqual(socialAuthor(row, 1), socialAuthor({ ...row, author: null }, 1));
});
