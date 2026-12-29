import assert from 'node:assert/strict';
import test from 'node:test';
import { filterActivities, localFirst, matches } from '../src/utils/discovery.ts';
import type { Activity } from '../src/types/domain.ts';

const base: Activity = {
  id: 'a',
  areaId: 'north',
  place: 'Park',
  time: '1h',
  category: 'Cleanup',
  likes: 0,
  author: { id: 'one', name: 'Sam', avatar: 1 },
  comments: [],
  after: 2,
  description: 'Demo',
};
const other: Activity = { ...base, id: 'b', areaId: 'south', category: 'Planting' };
const posts = [base, other];

test('nearby and saved scopes combine with activity categories', () => {
  assert.deepEqual(filterActivities(posts, 'Nearby', 'south', []), [other]);
  assert.deepEqual(filterActivities(posts, 'Saved', 'north', ['b']), [other]);
  assert.deepEqual(filterActivities(posts, 'Saved', 'north', ['b'], 'Cleanup'), []);
  assert.deepEqual(filterActivities(posts, 'For you', 'north', [], 'Planting'), [other]);
  assert.deepEqual(filterActivities(posts, 'For you', 'south', []), posts);
});

test('discovery prioritizes the chosen area and preserves source ordering', () => {
  const original = [base, other, { ...base, id: 'c' }];
  const reordered = localFirst(original, 'south');
  assert.deepEqual(
    reordered.map((item) => item.id),
    ['b', 'a', 'c'],
  );
  assert.deepEqual(
    original.map((item) => item.id),
    ['a', 'b', 'c'],
  );
});

test('search matches all terms across fields regardless of case and spacing', () => {
  assert.ok(matches('   LAKE  clean ', 'Clean crew', 'Ulsoor Lake'));
  assert.ok(matches(' ', 'Any'));
  assert.equal(matches('lake park', 'Lake'), false);
});
