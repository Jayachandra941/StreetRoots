import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { migrate } from './postgres.mts';

test('Phase 6 authorization with authenticated PostgreSQL roles', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await migrate(db);
  const admin = randomUUID(),
    mod = randomUUID(),
    owner = randomUUID(),
    member = randomUUID();
  const accounts = [admin, mod, owner, member];
  const asUser = (id: string) =>
    db.exec(`set role authenticated; set request.jwt.claim.sub='${id}'`);
  const deny = (sql: string, code = '42501') => assert.rejects(db.query(sql), { code });
  const value = async <T = number,>(sql: string) =>
    (await db.query<{ v: T }>(`select (${sql}) as v`)).rows[0]!.v;
  const count = (from: string) => value(`select count(*)::int from ${from}`);
  const action = (name: string, id: string, review?: string) =>
    `select moderation_action('${name}','${id}','Community guidelines',${review ? `'${review}'` : 'null'})`;
  const report = (kind: string, id: string) =>
    `select report_content('${kind}','${id}','Review this')`;
  const review = (id: string) => `moderation_evidence('${id}')`;
  const list = (section: string, q = '', filter = 'all') =>
    value<Record<string, string>[]>(`moderation_list('${section}','${q}','${filter}',0)`);
  for (const [i, id] of accounts.entries()) {
    await db.exec(`reset role; insert into auth.users(id,last_sign_in_at) values ('${id}',now())`);
    await asUser(id);
    await db.query(
      `select complete_onboarding(auth.uid(),'Test Member','member${i}','',null,'State','City','Area','{Planting}')`,
    );
  }
  await db.exec(
    `reset role; insert into sr_private.accounts(user_id,role) values ('${admin}','admin'),('${mod}','moderator')`,
  );
  const message = randomUUID(),
    other = randomUUID(),
    post = randomUUID(),
    privatePost = randomUUID();
  let chat = '',
    community = '',
    comment = '',
    path = '',
    caseId = '';
  await t.test(
    'private state has RLS, invoker entry points and no direct client grants',
    async () => {
      assert.equal(
        await count(`pg_class where relnamespace='sr_private'::regnamespace
      and relkind='r' and (not relrowsecurity or has_table_privilege('authenticated',oid,'select,insert,update,delete')
      or has_table_privilege('anon',oid,'select,insert,update,delete'))`),
        0,
      );
      assert.equal(
        await count(`pg_proc where pronamespace='public'::regnamespace
      and (proname like 'moderation_%' or proname='report_content')
      and (prosecdef or has_function_privilege('anon',oid,'execute'))`),
        0,
      );
      assert.equal(
        await count(`pg_proc where pronamespace='sr_private'::regnamespace
      and (has_function_privilege('anon',oid,'execute') or
      (proname like 'streetroots_%' and has_function_privilege('authenticated',oid,'execute')))`),
        0,
      );
    },
  );
  await t.test('anonymous and regular sessions cannot manage users, roles or history', async () => {
    await db.exec('set role anon');
    await deny('select moderation_self()');
    await deny('select moderation_dashboard()');
    await asUser(member);
    assert.equal(await value("moderation_self()->>'role'"), 'user');
    for (const sql of [
      "select moderation_list('users')",
      'select moderation_dashboard()',
      action('suspend', owner),
      "insert into sr_private.accounts(user_id,role) values (auth.uid(),'admin')",
      "update sr_private.accounts set role='admin'",
      'select * from sr_private.cases',
      'select * from sr_private.audit',
      'delete from sr_private.audit',
    ])
      await deny(sql);
  });
  await t.test('reports require real visibility, consent and participation', async () => {
    await asUser(member);
    await db.query('update profiles set message_discoverable=true');
    await asUser(owner);
    chat = await value<string>(`streetroots_create_direct_conversation('${member}')`);
    path = `${chat}/${owner}/${message}.jpg`;
    await db.exec(`insert into storage.objects(bucket_id,name) values ('streetroots-messages','${path}');
      insert into messages(id,conversation_id,body,image_path) values ('${message}','${chat}','Reported','${path}'),('${other}','${chat}','Unrelated',null);
      insert into posts(id,author_id,city,neighbourhood,category,text) values ('${post}',auth.uid(),'City','Area','Cleanup','Public post');
      insert into post_comments(author_id,post_id,text) values (auth.uid(),'${post}','Reviewed reply');
      insert into communities(name,city,is_open,owner_id) values ('Hidden garden','City',true,auth.uid())`);
    community = await value<string>('select id from communities');
    comment = await value<string>('select id from post_comments');
    await deny(report('message', message));
    await asUser(member);
    await db.query(
      `insert into community_members(community_id,user_id) values ('${community}',auth.uid())`,
    );
    await asUser(owner);
    await db.exec(`update communities set is_open=false;
      insert into posts(id,author_id,community_id,city,neighbourhood,category,text)
      values ('${privatePost}',auth.uid(),'${community}','City','Area','Cleanup','Hidden post')`);
    await asUser(admin);
    await deny(report('message', message));
    await deny(report('community', community));
    await asUser(member);
    await db.exec(`insert into direct_message_reports(conversation_id,reporter_id,reported_user_id,reason)
        values ('${chat}',auth.uid(),'${owner}','Check this person');
      insert into post_reports(post_id,reporter_id,reason) values ('${post}',auth.uid(),'Check this post'),('${privatePost}',auth.uid(),'Group post');
      ${report('comment', comment)}; ${report('community', community)}; ${report('message', message)};`);
    await deny(report('message', message), '23505');
  });
  await t.test(
    'moderator sees only specific pending evidence, never other messages or private groups',
    async () => {
      await asUser(mod);
      const reports = await list('reports');
      assert.equal(reports.length, 6);
      const person = reports.find((r) => r.kind === 'person')!;
      caseId = reports.find((r) => r.kind === 'message')!.id!;
      assert.equal(await count('messages'), 0);
      assert.equal(await count('storage.objects'), 0);
      assert.equal(await count('communities'), 0);
      assert.equal((await list('communities'))[0]?.name, null);
      assert.equal((await list('communities', 'garden')).length, 0);
      for (const id of [person.id!, reports.find((r) => r.reason === 'Group post')!.id!, other])
        await deny('select ' + review(id));
      await asUser(member);
      await deny('select ' + review(caseId));
      await asUser(mod);
      const msg = await value<{ body: string; review_id: string }>(review(caseId));
      assert.equal(msg.body, 'Reported');
      assert.equal(await count('storage.objects'), 1);
      assert.equal(await count('messages'), 0);
      await asUser(admin);
      assert.equal(await count('storage.objects'), 0);
      await asUser(mod);
      await db.query(action('remove', caseId, msg.review_id));
      await deny('select ' + review(caseId));
      await deny(action('dismiss', caseId));
      assert.equal(await count('storage.objects'), 0);
      await db.query(action('dismiss', person.id!));
      await asUser(owner);
      assert.equal(await count('storage.objects'), 0);
      await asUser(member);
      assert.equal(await count("messages where body='Unrelated'"), 1);
      assert.equal(await count('messages'), 1);
      assert.equal(await count('storage.objects'), 0);
    },
  );
  await t.test(
    'case actions require review, reject changed content and retain history',
    async () => {
      await asUser(mod);
      const reports = await list('reports', '', 'pending');
      const postCase = reports.find((r) => r.reason === 'Check this post')!.id!;
      const commentCase = reports.find((r) => r.kind === 'comment')!.id!;
      await deny(action('remove', postCase));
      const checked = await value<{ body: string; review_id: string }>(review(postCase));
      assert.equal(checked.body, 'Public post');
      await asUser(owner);
      await db.query(`update posts set text='Edit' where id='${post}'`);
      await asUser(mod);
      await deny(action('remove', postCase, checked.review_id), '40001');
      await db.query(action('resolve', postCase));
      await asUser(member);
      assert.equal(
        await value("select status from post_reports where post_id='" + post + "'"),
        'reviewed',
      );
      await asUser(mod);
      const commentReview = await value<string>(review(commentCase) + "->>'review_id'");
      await deny(action('remove', commentCase, checked.review_id));
      await db.query(action('remove', commentCase, commentReview));
      assert.equal(await count('post_comments'), 0);
      await deny('delete from sr_private.audit');
      assert.ok((await list('history', caseId)).some((row) => row.action === 'remove'));
    },
  );
  await t.test(
    'staff hierarchy, suspension gates, warning delivery, reactivation and ban',
    async () => {
      await asUser(mod);
      for (const sql of [
        action('ban', owner),
        action('reactivate', member),
        action('suspend', admin),
        action('suspend', mod),
        action('pause', community),
        action('admin', member),
      ]) {
        await deny(sql, sql.includes("'admin'") ? '22023' : '42501');
      }
      await db.query(action('warn', owner));
      await asUser(owner);
      assert.equal(await value("moderation_self()->>'notice'"), 'Community guidelines');
      await asUser(mod);
      await db.query(action('suspend', owner));
      await asUser(owner);
      assert.equal(await value("moderation_self()->>'status'"), 'suspended');
      assert.equal(await count('profiles'), 0);
      assert.equal(await count('messages'), 0);
      assert.equal(await count('storage.objects'), 0);
      for (const sql of [
        "insert into posts(author_id,city,neighbourhood,category,text) values(auth.uid(),'City','Area','Cleanup','Restricted')",
        `insert into messages(conversation_id,body) values ('${chat}','No')`,
        `select streetroots_create_direct_conversation('${member}')`,
        'select * from streetroots_list_my_conversations()',
        'select * from streetroots_list_my_notifications()',
        'select streetroots_mark_all_notifications_read()',
        "select streetroots_search_message_recipients('me')",
        "insert into storage.objects(bucket_id,name) values ('streetroots-posts',auth.uid()::text||'/test.jpg')",
        report('message', other),
      ])
        await deny(sql);
      await asUser(admin);
      assert.equal((await list('users', 'member2', 'suspended')).length, 1);
      await db.query(action('ban', owner));
      await asUser(owner);
      assert.equal(await value("moderation_self()->>'status'"), 'banned');
      await asUser(admin);
      await db.query(action('reactivate', owner));
      await asUser(owner);
      assert.equal(await count('profiles'), 1);
    },
  );
  await t.test(
    'community suspension stops posts and announcements, metrics use live rows',
    async () => {
      await asUser(admin);
      await db.query(action('pause', community));
      await asUser(owner);
      assert.equal(await count('communities'), 0);
      assert.equal(await count(`posts where id='${privatePost}'`), 0);
      await deny(
        `insert into community_announcements(community_id,body) values ('${community}','Unavailable')`,
      );
      await asUser(admin);
      const summary = await value<Record<string, number>>('moderation_dashboard()');
      assert.equal(summary.users, 4);
      assert.equal(summary.active_users, 4);
      assert.equal(summary.active_communities, 0);
      assert.equal(summary.resolved, 3);
      assert.equal(summary.messages, 1);
      assert.equal(summary.pending, 2);
      assert.equal(summary.dismissed, 1);
      await db.query(action('restore', community));
      await asUser(member);
      assert.equal(await count('communities'), 1);
      await db.exec(
        `reset role; update sr_private.accounts set role='user' where user_id='${mod}'`,
      );
      await asUser(mod);
      await deny('select moderation_dashboard()');
    },
  );
  await t.test('reviewed post removal protects the photo and preserves the decision', async () => {
    const photoPost = randomUUID();
    const photo = `${owner}/${photoPost}.jpg`;
    await asUser(owner);
    await db.exec(`insert into storage.objects(bucket_id,name) values ('streetroots-posts','${photo}');
      insert into posts(id,author_id,city,neighbourhood,category,text,image_path)
      values ('${photoPost}',auth.uid(),'City','Area','Cleanup','Photo post','${photo}')`);
    await asUser(member);
    await db.exec(
      `insert into post_reports(post_id,reporter_id,reason) values ('${photoPost}',auth.uid(),'Photo report')`,
    );
    await asUser(admin);
    const id = (await list('reports', 'Photo report'))[0]!.id!;
    const proof = await value<{ review_id: string; image: string }>(review(id));
    assert.equal(proof.image, photo);
    await db.query(action('remove', id, proof.review_id));
    assert.equal((await list('reports', 'Photo report'))[0]?.status, 'resolved');
    assert.equal((await list('history', id)).length, 2);
    await asUser(owner);
    assert.equal(await count(`posts where id='${photoPost}'`), 0);
    assert.equal(await count('storage.objects'), 0);
  });
});
