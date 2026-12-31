import assert from 'node:assert/strict';
import test from 'node:test';
import {
  filterActivities,
  filterLiveActivities,
  localFirst,
  matches,
  neighborhoodFirst,
  prioritiseAccountAreas,
} from '../src/utils/discovery.ts';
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

test('live discovery prioritizes the selected neighborhood without mutating posts', () => {
  const posts = [
    { id: 'one', neighbourhood: 'South' },
    { id: 'two', neighbourhood: '  NORTH  ' },
    { id: 'three', neighbourhood: 'South' },
  ];
  assert.deepEqual(
    neighborhoodFirst(posts, 'north').map((post) => post.id),
    ['two', 'one', 'three'],
  );
  assert.deepEqual(posts.map((post) => post.id), ['one', 'two', 'three']);
});

test('live feed tabs and categories filter actual posts', () => {
  const livePosts = [
    { id: 'one', neighbourhood: 'Domlur', category: 'Cleanup' as const },
    { id: 'two', neighbourhood: '  DOMLUR ', category: 'Planting' as const },
    { id: 'three', neighbourhood: 'Indiranagar', category: 'Cleanup' as const },
  ];
  assert.deepEqual(
    filterLiveActivities(livePosts, 'Nearby', ' domlur ', [], 'Cleanup').map((post) => post.id),
    ['one'],
  );
  assert.deepEqual(
    filterLiveActivities(livePosts, 'Saved', 'Domlur', ['two'], 'Planting').map((post) => post.id),
    ['two'],
  );
  assert.deepEqual(
    filterLiveActivities(livePosts, 'For you', 'Domlur', [], 'Cleanup').map((post) => post.id),
    ['one', 'three'],
  );
});

test('search matches all terms across fields regardless of case and spacing', () => {
  assert.ok(matches('   LAKE  clean ', 'Clean crew', 'Ulsoor Lake'));
  assert.ok(matches(' ', 'Any'));
  assert.equal(matches('lake park', 'Lake'), false);
});

test('prioritiseAccountAreas prepends non-fixture areas and moves matching areas first', () => {
  const areas = [
    { id: 'indiranagar', name: 'Indiranagar', city: 'Bengaluru', trees: 10, wasteKg: 20 },
    { id: 'ulsoor', name: 'Ulsoor', city: 'Bengaluru', trees: 5, wasteKg: 10 },
  ];
  const nonFixture = prioritiseAccountAreas(areas, { neighbourhood: 'KR Puram', city: 'Bengaluru' });
  assert.equal(nonFixture[0]?.id, 'account-area');
  assert.equal(nonFixture[0]?.name, 'KR Puram');
  assert.equal(nonFixture.length, 3);
  const existing = prioritiseAccountAreas(areas, { neighbourhood: '  ulsoor ', city: 'bengaluru' });
  assert.equal(existing[0]?.id, 'ulsoor');
  assert.equal(existing.length, 2);
});
