import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

// PostgreSQL policy integration test, with a minimal local stand-in for Supabase Auth.
test('migrations enforce owner boundaries in PostgreSQL', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const a = '00000000-0000-4000-8000-000000000001';
  const b = '00000000-0000-4000-8000-000000000002';
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    grant usage on schema auth to authenticated, anon;
    create table auth.users (id uuid primary key);
    insert into auth.users values ('${a}'), ('${b}');
    create function auth.uid() returns uuid language sql stable as
    $$select current_setting('request.jwt.claim.sub', true)::uuid$$;
  `);
  const folder = new URL('../supabase/migrations/', import.meta.url);
  for (const file of (await readdir(folder)).filter((name) => name.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(file, folder), 'utf8'));
  }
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
  const group = (
    await db.query<{ id: string }>(
      "insert into communities (owner_id,name,city) values (auth.uid(),'Growers','Bengaluru') returning id",
    )
  ).rows[0]!.id;
  await asUser(b);
  assert.equal(await count('select * from profiles'), 0);
  assert.equal(await count('select * from user_interests'), 0);
  await denied(save(b, 'ANNA'), '23505');
  await save(b, 'ben');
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
  await asUser(a);
  assert.equal(await count('delete from community_members returning user_id'), 1);
});
