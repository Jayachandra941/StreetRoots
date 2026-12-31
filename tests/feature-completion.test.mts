import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from './postgres.mts';

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const userC = '33333333-3333-4333-8333-333333333333';

async function asRole(db: PGlite, role: 'anon' | 'authenticated' | 'service_role', uid?: string) {
  await db.exec(`reset role; set local role ${role};`);
  await db.query("select set_config('request.jwt.claim.sub', $1, true)", [uid ?? '']);
}

async function expectFail(db: PGlite, fn: () => Promise<unknown>, label?: string) {
  await db.exec('savepoint sp_expect_fail');
  try {
    await assert.rejects(fn, label);
  } finally {
    await db.exec('rollback to savepoint sp_expect_fail; release savepoint sp_expect_fail');
  }
}

async function seedUsers(db: PGlite) {
  await db.exec(`
    insert into auth.users(id, email_confirmed_at, last_sign_in_at) values
      ('${userA}', now(), now()),
      ('${userB}', now(), now()),
      ('${userC}', now(), now());
  `);
  for (const [id, name, handle, city, area, discover] of [
    [userA, 'Alice One', 'alice_one', 'Bengaluru', 'Indiranagar', false],
    [userB, 'Bob Two', 'bob_two', 'Bengaluru', 'KR Puram', true],
    [userC, 'Cara Three', 'cara_three', 'Mumbai', 'Bandra', true],
  ] as const) {
    await db.exec('begin');
    await asRole(db, 'authenticated', id);
    await db.query(
      'select public.complete_onboarding($1,$2,$3,$4,null,$5,$6,$7,$8)',
      [id, name, handle, 'Volunteer', 'Karnataka', city, area, ['Cleanup', 'Planting']],
    );
    await db.query('update public.profiles set message_discoverable = $2 where id = $1', [
      id,
      discover,
    ]);
    await db.exec('commit');
  }
}

test('Feature completion migrations enforce Events, Saved, Profile edit, Impact, Explore & Push RLS', async () => {
  const db = new PGlite();
  await migrate(db);
  await seedUsers(db);

  // 1. Anon is denied on all new tables and RPCs.
  await db.exec('begin');
  await asRole(db, 'anon');
  for (const query of [
    'select * from public.events',
    'select * from public.event_participants',
    'select * from public.saved_posts',
    'select * from public.notification_preferences',
    'select * from public.push_tokens',
    "select * from public.streetroots_list_events('Bengaluru','upcoming',null,'',null,20,0)",
    "select * from public.streetroots_explore_posts('Bengaluru','','',null,'recent',false,20,0)",
    "select * from public.streetroots_search_communities('Bengaluru','',20,0)",
    "select * from public.streetroots_discover_people('Bengaluru','',20,0)",
    "select public.streetroots_impact_stats('Bengaluru','Indiranagar')",
  ]) {
    await expectFail(db, () => db.query(query), `anon should be rejected: ${query}`);
  }
  await db.exec('rollback');

  // 2. Events CRUD, capacity limit, duplicate join prevention, notifications & private community isolation.
  let openCommId = '';
  let privCommId = '';
  let cityEventId = '';
  let privEventId = '';
  await db.exec('begin');
  await asRole(db, 'authenticated', userA);
  openCommId = (
    await db.query<{ id: string }>(
      "insert into public.communities(owner_id,name,description,city,is_open) values ($1,'Open Park','Open group','Bangalore',true) returning id",
      [userA],
    )
  ).rows[0]!.id;
  privCommId = (
    await db.query<{ id: string }>(
      "insert into public.communities(owner_id,name,description,city,is_open) values ($1,'Secret Grove','Invite group','Bengaluru',false) returning id",
      [userA],
    )
  ).rows[0]!.id;
  cityEventId = (
    await db.query<{ id: string }>(
      `insert into public.events(
        organizer_id, title, description, category, city, neighbourhood, location_label, starts_at, ends_at, capacity
      ) values ($1,'Sunday Sweep','Clean the main lane together','Cleanup','Bangalore','Indiranagar','12th Main Park Gate',now()+interval '1 day',now()+interval '1 day 2 hours',1) returning id`,
      [userA],
    )
  ).rows[0]!.id;
  privEventId = (
    await db.query<{ id: string }>(
      `insert into public.events(
        organizer_id, community_id, title, description, category, city, neighbourhood, location_label, starts_at, ends_at
      ) values ($1,$2,'Private Sapling','Private community planting','Planting','Bengaluru','Indiranagar','Secret Gate',now()+interval '2 days',now()+interval '2 days 2 hours') returning id`,
      [userA, privCommId],
    )
  ).rows[0]!.id;
  await db.exec('commit');

  // User B can see cityEvent, NOT privEvent; joins cityEvent (fills capacity=1).
  await db.exec('begin');
  await asRole(db, 'authenticated', userB);
  const bEvents = await db.query<{ id: string; city: string }>(
    "select id, city from public.streetroots_list_events('Bengaluru','upcoming',null,'',null,20,0)",
  );
  assert.deepEqual(
    bEvents.rows.map((r) => r.id),
    [cityEventId],
  );
  assert.equal(bEvents.rows[0]?.city, 'Bengaluru');
  // streetroots_get_event resolves visible event with accurate counts and blocks private event.
  const bGetCity = await db.query<{ id: string; participant_count: number; organizer_username: string | null }>(
    'select id, participant_count, organizer_username from public.streetroots_get_event($1)',
    [cityEventId],
  );
  assert.equal(bGetCity.rows.length, 1);
  assert.equal(bGetCity.rows[0]?.organizer_username, null);
  const bGetPriv = await db.query(
    'select id from public.streetroots_get_event($1)',
    [privEventId],
  );
  assert.equal(bGetPriv.rows.length, 0);
  await expectFail(db, () =>
    db.query('select public.streetroots_join_event($1)', [privEventId]),
  );
  const count1 = (
    await db.query<{ c: number }>('select public.streetroots_join_event($1) as c', [cityEventId])
  ).rows[0]!.c;
  assert.equal(count1, 1);
  // Idempotent re-join never duplicates.
  const count2 = (
    await db.query<{ c: number }>('select public.streetroots_join_event($1) as c', [cityEventId])
  ).rows[0]!.c;
  assert.equal(count2, 1);
  // User B cannot edit or delete User A's event.
  const upd = await db.query(
    "update public.events set title='Hacked' where id=$1 returning id",
    [cityEventId],
  );
  assert.equal(upd.rows.length, 0);
  await db.exec('commit');

  // Capacity=1 enforced when organizer tries to join their own full event.
  await db.exec('begin');
  await asRole(db, 'authenticated', userA);
  await expectFail(db, () =>
    db.query('select public.streetroots_join_event($1)', [cityEventId]),
  );
  // Organizer edits location -> event_updated notification sent to User B; event_join notification received by A.
  await db.query("update public.events set location_label='North Gate' where id=$1", [cityEventId]);
  const aNotifs = await db.query<{ notification_type: string }>(
    'select notification_type from public.streetroots_list_my_notifications(20)',
  );
  assert.ok(aNotifs.rows.some((n) => n.notification_type === 'event_join'));
  await db.exec('commit');

  await db.exec('begin');
  await asRole(db, 'authenticated', userB);
  const bNotifs = await db.query<{ notification_type: string; event_title: string | null }>(
    'select notification_type, event_title from public.streetroots_list_my_notifications(20)',
  );
  assert.ok(bNotifs.rows.some((n) => n.notification_type === 'event_updated' && n.event_title === 'Sunday Sweep'));
  await db.exec('commit');

  // Organizer cancels event -> moves to 'past' scope and notifies participant.
  await db.exec('begin');
  await asRole(db, 'authenticated', userA);
  await db.query("update public.events set status='cancelled' where id=$1", [cityEventId]);
  await db.exec('commit');

  await db.exec('begin');
  await asRole(db, 'authenticated', userB);
  const past = await db.query<{ id: string }>(
    "select id from public.streetroots_list_events('Bengaluru','past',null,'',null,20,0)",
  );
  assert.ok(past.rows.some((r) => r.id === cityEventId));
  const bNotifs2 = await db.query<{ notification_type: string }>(
    'select notification_type from public.streetroots_list_my_notifications(20)',
  );
  assert.ok(bNotifs2.rows.some((n) => n.notification_type === 'event_cancelled'));
  await expectFail(db, () =>
    db.query('select public.streetroots_join_event($1)', [cityEventId]),
  );
  await db.exec('commit');

  // 3. Saved posts: persist, deduplicate, owner-only, cascade delete.
  const postId = '44444444-4444-4444-8444-444444444441';
  const privPostId = '44444444-4444-4444-8444-444444444442';
  await db.exec('begin');
  await asRole(db, 'authenticated', userA);
  await db.query(
    "insert into public.posts(id,author_id,city,neighbourhood,category,text) values ($1,$2,'Bengaluru','Indiranagar','Cleanup','Unique saved post test')",
    [postId, userA],
  );
  await db.query(
    "insert into public.posts(id,author_id,community_id,city,neighbourhood,category,text) values ($1,$2,$3,'Bengaluru','Indiranagar','Planting','Hidden private post')",
    [privPostId, userA, privCommId],
  );
  await db.exec('commit');

  await db.exec('begin');
  await asRole(db, 'authenticated', userB);
  await db.query('insert into public.saved_posts(user_id, post_id) values ($1,$2)', [userB, postId]);
  await expectFail(db, () =>
    db.query('insert into public.saved_posts(user_id, post_id) values ($1,$2)', [userB, postId]),
  );
  await expectFail(db, () =>
    db.query('insert into public.saved_posts(user_id, post_id) values ($1,$2)', [userB, privPostId]),
  );
  await db.exec('commit');

  // User A cannot see User B's saved posts.
  await db.exec('begin');
  await asRole(db, 'authenticated', userA);
  const aSaved = await db.query('select * from public.saved_posts');
  assert.equal(aSaved.rows.length, 0);
  await db.exec('commit');

  // 4. Profile editing: update atomically, reject duplicate username.
  await db.exec('begin');
  await asRole(db, 'authenticated', userA);
  await expectFail(db, () =>
    db.query('select public.update_profile($1,$2,$3,$4,null,$5,$6,$7,$8)', [
      userA,
      'Alice Edited',
      'bob_two',
      'Updated bio',
      'Karnataka',
      'Bengaluru',
      'Indiranagar',
      ['Recycling'],
    ]),
  );
  await db.query('select public.update_profile($1,$2,$3,$4,null,$5,$6,$7,$8)', [
    userA,
    'Alice Edited',
    'alice_edited',
    'Updated bio',
    'Karnataka',
    'Bangalore',
    'Indiranagar',
    ['Recycling', 'Planting'],
  ]);
  const updated = (
    await db.query<{ full_name: string; username: string; city: string }>(
      'select full_name, username, city from public.profiles where id=$1',
      [userA],
    )
  ).rows[0]!;
  assert.equal(updated.full_name, 'Alice Edited');
  assert.equal(updated.username, 'alice_edited');
  assert.equal(updated.city, 'Bengaluru');
  await db.exec('commit');

  // 5. Impact statistics reflect real rows (no fabricated counts) and exclude private posts.
  await db.exec('begin');
  await asRole(db, 'authenticated', userB);
  const stats = (
    await db.query<{ stats: { personal: { posts: number }; area: { posts: number; cleanup_posts: number } } }>(
      "select public.streetroots_impact_stats('Bengaluru','Indiranagar') as stats",
    )
  ).rows[0]!.stats;
  assert.equal(stats.personal.posts, 0);
  assert.equal(stats.area.posts, 1);
  assert.equal(stats.area.cleanup_posts, 1);
  const commStats = (
    await db.query<{ stats: { posts: number } }>(
      'select public.streetroots_community_stats($1) as stats',
      [openCommId],
    )
  ).rows[0]!.stats;
  assert.equal(commStats.posts, 0);
  await expectFail(db, () =>
    db.query('select public.streetroots_community_stats($1)', [privCommId]),
  );
  await db.exec('commit');

  // 6. Explore server search, author privacy masking, pagination (>20 posts), trending & user discovery.
  await db.exec('begin');
  await asRole(db, 'authenticated', userA);
  const selfExplore = await db.query<{ id: string; author_full_name: string | null }>(
    "select id, author_full_name from public.streetroots_explore_posts('Bengaluru','Indiranagar','UNIQUE','Cleanup','recent',false,20,0)",
  );
  assert.equal(selfExplore.rows[0]?.author_full_name, 'Alice Edited');
  for (let i = 1; i <= 22; i++) {
    await db.query(
      "insert into public.posts(id,author_id,city,neighbourhood,category,text) values ($1,$2,'Bengaluru','Indiranagar','Cleanup',$3)",
      [`55555555-5555-4555-8555-${String(i).padStart(12, '0')}`, userA, `Pagination check post ${i}`],
    );
  }
  await db.exec('commit');

  await db.exec('begin');
  await asRole(db, 'authenticated', userB);
  const foundPosts = await db.query<{
    id: string;
    saved_by_me: boolean;
    author_full_name: string | null;
  }>(
    "select id, saved_by_me, author_full_name from public.streetroots_explore_posts('Bengaluru','Indiranagar','  UNIQUE   test  ','Cleanup','trending',false,20,0)",
  );
  assert.equal(foundPosts.rows.length, 1);
  assert.equal(foundPosts.rows[0]?.id, postId);
  assert.equal(foundPosts.rows[0]?.saved_by_me, true);
  assert.equal(foundPosts.rows[0]?.author_full_name, null);
  const page1 = await db.query<{ id: string }>(
    "select id from public.streetroots_explore_posts('Bengaluru','Indiranagar','','Cleanup','recent',false,20,0)",
  );
  const page2 = await db.query<{ id: string }>(
    "select id from public.streetroots_explore_posts('Bengaluru','Indiranagar','','Cleanup','recent',false,20,20)",
  );
  assert.equal(page1.rows.length, 20);
  assert.equal(page2.rows.length, 3);
  const overlap = page1.rows.filter((r) => page2.rows.some((r2) => r2.id === r.id));
  assert.equal(overlap.length, 0);
  // Private post never appears.
  const privSearch = await db.query(
    "select id from public.streetroots_explore_posts('Bengaluru','','hidden',null,'recent',false,20,0)",
  );
  assert.equal(privSearch.rows.length, 0);
  // Community search excludes private group for B.
  const foundComms = await db.query<{ id: string }>(
    "select id from public.streetroots_search_communities('Bengaluru','',20,0)",
  );
  assert.deepEqual(
    foundComms.rows.map((r) => r.id),
    [openCommId],
  );
  // User discovery returns opted-in Mumbai/all users, NEVER non-opted-in userA!
  const people = await db.query<{ user_id: string }>(
    "select user_id from public.streetroots_discover_people('','',20,0)",
  );
  assert.deepEqual(
    people.rows.map((r) => r.user_id),
    [userC],
  );
  await db.exec('commit');

  // 7. Push tokens & notification preferences RLS + token format check.
  await db.exec('begin');
  await asRole(db, 'authenticated', userB);
  await expectFail(db, () =>
    db.query("select public.streetroots_register_push_token('bad-token','ios','Phone')"),
  );
  await db.query(
    "select public.streetroots_register_push_token('ExponentPushToken[abcdefghijklmnop1234]','ios','Test iPhone')",
  );
  await db.query(
    'insert into public.notification_preferences(user_id, push_enabled, likes) values ($1, true, false)',
    [userB],
  );
  await expectFail(db, () =>
    db.query("select public.streetroots_push_allowed($1, 'post_like')", [userB]),
  );
  await db.exec('commit');

  await db.exec('begin');
  await asRole(db, 'anon');
  await expectFail(db, () =>
    db.query("select public.streetroots_push_allowed($1, 'post_like')", [userB]),
  );
  await db.exec('commit');

  await db.exec('begin');
  await asRole(db, 'authenticated', userA);
  assert.equal((await db.query('select * from public.push_tokens')).rows.length, 0);
  assert.equal((await db.query('select * from public.notification_preferences')).rows.length, 0);
  await db.exec('commit');

  // 7b. service_role push RPC enforces opt-in push_enabled, categories, unknown types & active status.
  await db.exec('begin');
  await asRole(db, 'service_role');
  const checkPush = async (uid: string, type: string) =>
    (
      await db.query<{ ok: boolean }>('select public.streetroots_push_allowed($1, $2) as ok', [
        uid,
        type,
      ])
    ).rows[0]!.ok;
  assert.equal(await checkPush(userA, 'post_like'), false); // no prefs row -> push off
  assert.equal(await checkPush(userB, 'post_like'), false); // likes=false
  assert.equal(await checkPush(userB, 'direct_message'), true); // push_enabled=true, messages=true
  assert.equal(await checkPush(userB, 'unknown_type'), false);
  await db.exec('commit');

  // Suspended or banned accounts never pass push authorization.
  await db.query(
    "insert into sr_private.accounts(user_id, role, status) values ($1, 'user', 'suspended') on conflict (user_id) do update set status = 'suspended'",
    [userB],
  );
  await db.exec('begin');
  await asRole(db, 'service_role');
  assert.equal(await checkPush(userB, 'direct_message'), false);
  await db.exec('commit');
  await db.query("update sr_private.accounts set status = 'banned' where user_id = $1", [userB]);
  await db.exec('begin');
  await asRole(db, 'service_role');
  assert.equal(await checkPush(userB, 'direct_message'), false);
  await db.exec('commit');
  await db.query("update sr_private.accounts set status = 'active' where user_id = $1", [userB]);

  // 7c. Category preferences mute in-app notifications even when push_enabled is false.
  await db.exec('begin');
  await asRole(db, 'authenticated', userA);
  await db.query('update public.profiles set message_discoverable = true where id = $1', [userA]);
  await db.query(
    'insert into public.notification_preferences(user_id, push_enabled, likes, comments, messages, communities, events) values ($1, false, false, false, false, false, false)',
    [userA],
  );
  const beforeCount = (
    await db.query<{ c: number }>('select count(*)::int as c from public.streetroots_list_my_notifications(100)')
  ).rows[0]!.c;
  await db.exec('commit');

  await db.exec('begin');
  await asRole(db, 'authenticated', userB);
  await db.query('insert into public.post_likes(post_id, user_id) values ($1, $2)', [postId, userB]);
  await db.query(
    'insert into public.post_comments(post_id, author_id, text) values ($1, $2, $3)',
    [postId, userB, 'Muted comment'],
  );
  await db.query('insert into public.community_members(community_id, user_id) values ($1, $2)', [
    openCommId,
    userB,
  ]);
  await db.query(
    `insert into public.events(organizer_id, community_id, title, description, category, city, neighbourhood, location_label, starts_at, ends_at)
     values ($1,$2,'Muted event','Should not notify A','Cleanup','Bengaluru','Indiranagar','Park',now()+interval '3 days',now()+interval '3 days 2 hours')`,
    [userB, openCommId],
  );
  const convId = (
    await db.query<{ id: string }>('select public.streetroots_create_direct_conversation($1) as id', [
      userA,
    ])
  ).rows[0]!.id;
  await db.query('insert into public.messages(conversation_id, body) values ($1,$2)', [
    convId,
    'Muted DM',
  ]);
  await db.exec('commit');

  await db.exec('begin');
  await asRole(db, 'authenticated', userA);
  const afterCount = (
    await db.query<{ c: number }>('select count(*)::int as c from public.streetroots_list_my_notifications(100)')
  ).rows[0]!.c;
  assert.equal(afterCount, beforeCount);
  // DM itself and unread badge remain intact even when DM notifications are muted.
  const unreadDms = (
    await db.query<{ c: number }>('select public.streetroots_unread_message_count() as c')
  ).rows[0]!.c;
  assert.equal(unreadDms, 1);
  // Re-enabling likes allows new in-app likes while push stays off.
  await db.query('update public.notification_preferences set likes = true where user_id = $1', [userA]);
  await db.exec('commit');

  await db.exec('begin');
  await asRole(db, 'authenticated', userB);
  await db.query('delete from public.post_likes where post_id = $1 and user_id = $2', [postId, userB]);
  await db.query('insert into public.post_likes(post_id, user_id) values ($1, $2)', [postId, userB]);
  await db.exec('commit');

  await db.exec('begin');
  await asRole(db, 'authenticated', userA);
  const afterUnmute = (
    await db.query<{ c: number }>('select count(*)::int as c from public.streetroots_list_my_notifications(100)')
  ).rows[0]!.c;
  assert.equal(afterUnmute, beforeCount + 1);
  await db.exec('commit');

  // 7d. Verify the 3 new FK indexes and all 9 optimized auth_rls_initplan policies.
  const idxNames = (
    await db.query<{ indexname: string }>(
      "select indexname from pg_indexes where schemaname='public' and indexname in ('saved_posts_post_idx','post_comments_parent_idx','post_likes_user_idx')",
    )
  ).rows.map((r) => r.indexname);
  assert.equal(idxNames.length, 3);

  const unoptPolicies = (
    await db.query<{ policyname: string }>(
      `select policyname from pg_policies
       where schemaname='public'
         and policyname in ('announcements_insert_owner','conversations_read_participant','reports_insert_participant','reports_read_own','messages_delete_own','notifications_read_recipient','blocks_delete_own','blocks_insert_own','blocks_read_own')
         and (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%auth.uid()%'
         and (coalesce(qual,'') || ' ' || coalesce(with_check,'')) not like '%SELECT auth.uid()%'`,
    )
  ).rows;
  assert.equal(unoptPolicies.length, 0);

  // 8. Deleted post cascades saved_posts cleanly.
  await db.exec('begin');
  await asRole(db, 'authenticated', userA);
  await db.query('delete from public.posts where id=$1', [postId]);
  await db.exec('commit');
  await db.exec('begin');
  await asRole(db, 'authenticated', userB);
  assert.equal((await db.query('select * from public.saved_posts')).rows.length, 0);
  await db.exec('commit');
});
