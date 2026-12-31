import assert from 'node:assert/strict';
import { migrate } from './postgres.mts';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

// PostgreSQL policy integration test, with a minimal local stand-in for Supabase Auth.
test('migrations enforce owner boundaries in PostgreSQL', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const a = '00000000-0000-4000-8000-000000000001';
  const b = '00000000-0000-4000-8000-000000000002';
  const c = '00000000-0000-4000-8000-000000000003';
  await migrate(db);
  await db.exec(`insert into auth.users(id) values ('${a}'), ('${b}'), ('${c}')`);
  assert.equal(
    (await db.query<{ allowed: boolean }>(
      "select has_column_privilege('authenticated','public.posts','id','INSERT') as allowed",
    )).rows[0]?.allowed,
    true,
  );
  assert.equal(
    (await db.query<{ allowed: boolean }>(
      "select has_table_privilege('authenticated','public.posts','INSERT') as allowed",
    )).rows[0]?.allowed,
    true,
  );
  const asUser = (id: string) => db.exec(`set role authenticated; set request.jwt.claim.sub = '${id}'`);
  const save = (id: string, username: string, choices = ['Planting']) =>
    db.query(
      "select public.complete_onboarding($1,'Test Member',$2,'',null,'Karnataka','Bengaluru','Domlur',$3)",
      [id, username, choices],
    );
  const count = async (sql: string) => (await db.query(sql)).rows.length;
  const denied = (promise: Promise<unknown>, code = '42501') => assert.rejects(promise, { code });
  await db.exec('set role anon');
  for (const table of ['profiles', 'communities', 'user_interests', 'community_members']) {
    await denied(db.query('select * from public.' + table));
  }
  await denied(save(a, 'anna'));
  await asUser(a);
  await save(a, 'Anna');
  await denied(save(b, 'other'));
  await denied(save(a, 'changed', ['Unknown']), '23514');
  assert.equal(await count("select * from profiles where username='anna'"), 1);
  assert.equal(await count("select * from user_interests where interest='Planting'"), 1);
  await save(a, 'anna', ['Cleanup', 'Wildlife']);
  await denied(
    db.query(
      "insert into posts(id,author_id,city,neighbourhood,category,text) values ($1,$2,'Bengaluru','Domlur','Cleanup','Returning is not permitted') returning id",
      ['00000000-0000-4000-8000-000000000101', a],
    ),
    '42501',
  );
  await db.query(
    "insert into posts(id,author_id,city,neighbourhood,category,text) values ($1,$2,'Bengaluru','Domlur','Cleanup','Authenticated publish regression')",
    ['00000000-0000-4000-8000-000000000102', a],
  );
  assert.equal(await count("select * from posts where text='Authenticated publish regression'"), 1);
  await db.query(
    "insert into posts(id,author_id,city,neighbourhood,category,text,image_path,before_image_path) values ($1,$2,'Bengaluru','Domlur','Cleanup','Before after regression',$3,$4)",
    [
      '00000000-0000-4000-8000-000000000103',
      a,
      `${a}/00000000-0000-4000-8000-000000000103.jpg`,
      `${a}/00000000-0000-4000-8000-000000000103-before.jpg`,
    ],
  );
  await denied(
    db.query(
      "insert into posts(id,author_id,city,neighbourhood,category,text,image_path,before_image_path) values ($1,$2,'Bengaluru','Domlur','Cleanup','Invalid before path',$3,$4)",
      [
        '00000000-0000-4000-8000-000000000104',
        a,
        `${a}/00000000-0000-4000-8000-000000000104.jpg`,
        `${b}/00000000-0000-4000-8000-000000000104-before.jpg`,
      ],
    ),
  );
  assert.equal(await count("select * from posts where text='Before after regression'"), 1);
  const group = (
    await db.query<{ id: string }>(
      "insert into communities (owner_id,name,city) values (auth.uid(),'Growers','  Bangalore  ') returning id",
    )
  ).rows[0]!.id;
  assert.equal(await count("select * from communities where city='Bengaluru'"), 1);
  await asUser(b);
  assert.equal(await count('select * from profiles'), 0);
  assert.equal(await count('select * from user_interests'), 0);
  assert.equal(await count('select * from communities'), 0);
  await denied(save(b, 'ANNA'), '23505');
  await save(b, 'ben');
  assert.equal(
    await count(
      'update profiles set message_discoverable=true where id=auth.uid() returning id',
    ),
    1,
  );
  await asUser(c);
  await save(c, 'cora');
  await asUser(b);
  assert.equal(await count(`update profiles set bio='test' where id='${a}' returning id`), 0);
  assert.equal(await count(`delete from user_interests where user_id='${a}' returning user_id`), 0);
  await denied(db.query(`insert into user_interests(user_id,interest) values ('${a}','Gardening')`));
  assert.equal(await count("update communities set name='Other' returning id"), 0);
  assert.equal(await count('delete from communities returning id'), 0);
  await denied(
    db.query(`insert into communities(owner_id,name,city) values ('${a}','Other','Bengaluru')`),
  );
  const join = (id: string) =>
    db.query('insert into community_members(community_id,user_id) values ($1,$2)', [group, id]);
  await denied(join(b));
  await asUser(a);
  assert.equal(await count('select * from user_interests'), 2);
  await denied(db.query(`update communities set owner_id='${b}'`));
  await db.exec('update communities set is_open=true');
  await asUser(b);
  await denied(join(a));
  await join(b);
  assert.equal(await count('select * from community_members'), 1);
  await denied(join(b), '23505');
  assert.equal(await count('select * from communities'), 1);
  await asUser(a);
  await db.exec("update communities set is_open=false");
  await asUser(b);
  assert.equal(await count('select * from communities'), 1);
  assert.equal(await count("delete from community_members returning user_id"), 1);
  assert.equal(await count('select * from communities'), 0);
  await asUser(a);
  await db.exec("update communities set is_open=true");
  await asUser(b);
  await join(b);
  await asUser(a);
  assert.equal(await count("delete from community_members returning user_id"), 1);
  await db.exec("update communities set is_open=false");
  await asUser(b);
  await denied(
    db.query(
      "insert into posts(author_id,community_id,city,neighbourhood,category,text) values (auth.uid(),$1,'Bengaluru','Domlur','Cleanup','Unauthorized private post')",
      [group],
    ),
  );
  await db.query(
    "insert into posts(author_id,city,neighbourhood,category,text) values (auth.uid(),'Bengaluru','Domlur','Cleanup','Account B public update')",
  );
  const bPost = (
    await db.query<{ id: string }>(
      "select id from posts where text='Account B public update'",
    )
  ).rows[0]!.id;
  await denied(db.query(`update posts set community_id='${group}' where id='${bPost}'`));
  await asUser(a);
  await db.query(
    "insert into posts(author_id,city,neighbourhood,category,text) values (auth.uid(),'Bengaluru','Domlur','Cleanup','Cleanup update')",
  );
  const publicPost = (
    await db.query<{ id: string }>("select id from posts where text='Cleanup update'")
  ).rows[0]!.id;
  await asUser(b);
  assert.equal(await count(`select * from posts where id='${publicPost}'`), 1);
  await db.query('insert into post_likes(post_id,user_id) values ($1,$2)', [publicPost, b]);
  await denied(
    db.query('insert into post_likes(post_id,user_id) values ($1,$2)', [publicPost, b]),
    '23505',
  );
  await db.query(
    "insert into post_comments(post_id,author_id,text) values ($1,$2,'Nice work')",
    [publicPost, b],
  );
  assert.equal(await count(`select * from post_comments where post_id='${publicPost}'`), 1);
  const parentComment = (
    await db.query<{ id: string }>(
      `select id from post_comments where post_id='${publicPost}'`,
    )
  ).rows[0]!.id;
  await denied(
    db.query(
      'insert into post_comments(post_id,parent_id,author_id,text) values ($1,$2,$3,$4)',
      [bPost, parentComment, b, 'Cross-post reply'],
    ),
  );
  await db.query(
    "insert into post_reports(post_id,reporter_id,reason) values ($1,$2,'Spam')",
    [publicPost, b],
  );
  await denied(
    db.query("insert into post_reports(post_id,reporter_id,reason) values ($1,$2,'Duplicate report')", [
      publicPost,
      b,
    ]),
    '23505',
  );
  await asUser(a);
  assert.equal(await count(`update posts set text='Changed' where id='${publicPost}' returning id`), 1);
  await asUser(b);
  assert.equal(await count(`update posts set text='Unauthorized' where id='${publicPost}' returning id`), 0);
  await asUser(a);
  await db.query(
    "insert into posts(author_id,community_id,city,neighbourhood,category,text) values (auth.uid(),$1,'Bengaluru','Domlur','Planting','Private update')",
    [group],
  );
  const privatePost = (
    await db.query<{ id: string }>("select id from posts where text='Private update'")
  ).rows[0]!.id;
  await asUser(b);
  assert.equal(await count(`select * from posts where id='${privatePost}'`), 0);

  await asUser(a);
  assert.equal(await count("select * from notifications where type='post_like'"), 1);
  assert.equal(await count("select * from notifications where type='post_comment'"), 1);
  assert.equal(await count("select * from notifications where type='community_join'"), 2);
  assert.equal(await count("select * from notifications where type='community_leave'"), 2);
  await denied(
    db.query(
      "insert into notifications(recipient_id,actor_id,type,source_id) values (auth.uid(),auth.uid(),'post_like',gen_random_uuid())",
    ),
  );
  assert.equal(
    await count("select * from public.streetroots_search_message_recipients('co')"),
    0,
  );
  await denied(
    db.query(`select public.streetroots_create_direct_conversation('${c}')`),
    '22023',
  );
  await asUser(c);
  assert.equal(
    await count(
      'update profiles set message_discoverable=true where id=auth.uid() returning id',
    ),
    1,
  );
  await asUser(a);
  assert.equal(
    await count(
      `update profiles set message_discoverable=false where id='${b}' returning id`,
    ),
    0,
  );
  const conversation = (
    await db.query<{ streetroots_create_direct_conversation: string }>(
      `select public.streetroots_create_direct_conversation('${b}')`,
    )
  ).rows[0]!.streetroots_create_direct_conversation;
  const duplicateConversation = (
    await db.query<{ streetroots_create_direct_conversation: string }>(
      `select public.streetroots_create_direct_conversation('${b}')`,
    )
  ).rows[0]!.streetroots_create_direct_conversation;
  assert.equal(duplicateConversation, conversation);
  await asUser(b);
  await db.query('update profiles set message_discoverable=false where id=auth.uid()');
  assert.equal(
    (
      await db.query<{ message_discoverable: boolean }>(
        'select message_discoverable from profiles where id=auth.uid()',
      )
    ).rows[0]?.message_discoverable,
    false,
  );
  await asUser(a);
  assert.equal(
    await count("select * from public.streetroots_search_message_recipients('ben')"),
    0,
  );
  assert.equal(
    (
      await db.query<{ streetroots_create_direct_conversation: string }>(
        `select public.streetroots_create_direct_conversation('${b}')`,
      )
    ).rows[0]?.streetroots_create_direct_conversation,
    conversation,
  );
  await asUser(b);
  await db.query('update profiles set message_discoverable=true where id=auth.uid()');
  await asUser(a);
  const otherConversation = (
    await db.query<{ streetroots_create_direct_conversation: string }>(
      `select public.streetroots_create_direct_conversation('${c}')`,
    )
  ).rows[0]!.streetroots_create_direct_conversation;
  assert.notEqual(otherConversation, conversation);
  const imagePath = `${conversation}/${a}/00000000-0000-4000-8000-000000000202.jpg`;
  await db.query(
    "insert into storage.objects(bucket_id,name) values ('streetroots-messages',$1)",
    [imagePath],
  );
  assert.equal(
    (await db.query<{ user_id: string }>("select user_id from public.streetroots_search_message_recipients('ben')"))
      .rows[0]?.user_id,
    b,
  );
  await db.query(
    `insert into messages(id,conversation_id,body) values ('00000000-0000-4000-8000-000000000201','${conversation}','Hello from A')`,
  );
  await db.query(
    `insert into messages(id,conversation_id,body,image_path) values ('00000000-0000-4000-8000-000000000202','${conversation}',null,'${conversation}/${a}/00000000-0000-4000-8000-000000000202.jpg')`,
  );
  await denied(
    db.query(
      `insert into messages(id,conversation_id,body,image_path) values ('00000000-0000-4000-8000-000000000203','${conversation}',null,'${conversation}/${b}/00000000-0000-4000-8000-000000000203.jpg')`,
    ),
  );
  await asUser(c);
  assert.equal(await count(`select * from conversations where id='${conversation}'`), 0);
  assert.equal(await count(`select * from messages where conversation_id='${conversation}'`), 0);
  assert.equal(await count('select * from notifications'), 0);
  assert.equal(
    await count(`select * from storage.objects where name='${imagePath}'`),
    0,
  );
  await asUser(b);
  assert.equal(await count(`select * from messages where conversation_id='${conversation}'`), 2);
  assert.equal(
    await count(`select * from storage.objects where name='${imagePath}'`),
    1,
  );
  assert.equal(
    (await db.query<{ unread_count: number }>('select unread_count from public.streetroots_list_my_conversations()'))
      .rows[0]?.unread_count,
    2,
  );
  await db.query(`select public.streetroots_mark_conversation_read('${conversation}')`);
  assert.equal(
    (
      await db.query<{ streetroots_unread_notification_count: number }>(
        'select public.streetroots_unread_notification_count()',
      )
    ).rows[0]?.streetroots_unread_notification_count,
    2,
  );
  assert.equal(
    await count("select * from notifications where type='direct_message' and recipient_id=auth.uid()"),
    2,
  );
  const firstNotification = (
    await db.query<{ id: string }>(
      "select id from notifications where type='direct_message' order by created_at limit 1",
    )
  ).rows[0]!.id;
  await db.query(
    `select public.streetroots_mark_notification_read('${firstNotification}')`,
  );
  assert.equal(
    (
      await db.query<{ streetroots_unread_notification_count: number }>(
        'select public.streetroots_unread_notification_count()',
      )
    ).rows[0]?.streetroots_unread_notification_count,
    1,
  );
  await asUser(a);
  assert.ok(
    (
      await db.query<{ other_read_at: string | null }>(
        'select other_read_at from public.streetroots_list_my_conversations() where conversation_id=$1',
        [conversation],
      )
    ).rows[0]?.other_read_at,
  );
  await asUser(b);
  await db.query('select public.streetroots_mark_all_notifications_read()');
  assert.equal(
    (
      await db.query<{ streetroots_unread_notification_count: number }>(
        'select public.streetroots_unread_notification_count()',
      )
    ).rows[0]?.streetroots_unread_notification_count,
    0,
  );
  await db.query(`insert into user_blocks(blocker_id,blocked_id) values (auth.uid(),'${a}')`);
  await asUser(a);
  assert.equal(await count('select * from user_blocks'), 0);
  await denied(
    db.query(`select public.streetroots_create_direct_conversation('${b}')`),
  );
  await denied(
    db.query(
      `insert into messages(id,conversation_id,body) values ('00000000-0000-4000-8000-000000000204','${conversation}','Blocked attempt')`,
    ),
  );
  assert.equal(await count(`select * from messages where conversation_id='${conversation}'`), 2);
  assert.deepEqual(
    (
      await db.query<{ folders: string[] }>(
        'select storage.foldername($1) as folders',
        [imagePath],
      )
    ).rows[0]?.folders,
    [conversation, a],
  );
  assert.equal(
    (
      await db.query<{ allowed: boolean }>(
        `select exists (
          select 1 from public.conversations c
          where c.id::text = (storage.foldername($1))[1]
            and public.streetroots_is_conversation_participant(c.id)
        ) as allowed`,
        [imagePath],
      )
    ).rows[0]?.allowed,
    true,
  );
  assert.equal(
    await count(
      `delete from messages where id='00000000-0000-4000-8000-000000000202' returning id`,
    ),
    1,
  );
  const deletedImage = await db.query(`delete from storage.objects where name='${imagePath}'`);
  assert.equal(deletedImage.rowCount, 1);
  assert.equal(await count(`select * from storage.objects where name='${imagePath}'`), 0);
  assert.equal(
    await count("select * from public.streetroots_search_message_recipients('ben')"),
    0,
  );
  await asUser(b);
  await denied(
    db.query(
      "insert into community_announcements(community_id,body) values ($1,'Unauthorized announcement')",
      [group],
    ),
  );
  await asUser(b);
  await db.query(
    `insert into direct_message_reports(conversation_id,reporter_id,reported_user_id,reason) values ('${conversation}',auth.uid(),'${a}','Unwanted messages')`,
  );
  await denied(
    db.query(
      `insert into direct_message_reports(conversation_id,reporter_id,reported_user_id,reason) values ('${conversation}',auth.uid(),'${a}','Duplicate')`,
    ),
    '23505',
  );
  assert.equal(await count(`delete from messages where id='00000000-0000-4000-8000-000000000201' returning id`), 0);

  await asUser(a);
  await db.exec('update communities set is_open=true');
  await asUser(b);
  await join(b);
  await asUser(a);
  await db.query(
    "insert into community_announcements(community_id,body) values ($1,'Saturday cleanup')",
    [group],
  );
  await db.exec('update communities set is_open=false');
  await asUser(b);
  assert.equal(await count(`select * from community_announcements where community_id='${group}'`), 1);
  assert.equal(await count("select * from notifications where type='community_announcement'"), 1);
  await db.query('select public.streetroots_mark_all_notifications_read()');
  assert.equal(
    (
      await db.query<{ streetroots_unread_notification_count: number }>(
        'select public.streetroots_unread_notification_count()',
      )
    ).rows[0]?.streetroots_unread_notification_count,
    0,
  );
  await asUser(c);
  assert.equal(await count(`select * from community_announcements where community_id='${group}'`), 0);
  assert.equal(await count("select * from notifications where type='community_announcement'"), 0);
});
