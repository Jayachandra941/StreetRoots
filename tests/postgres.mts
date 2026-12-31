import { readdir, readFile } from 'node:fs/promises';
import type { PGlite } from '@electric-sql/pglite';

export async function migrate(db: PGlite) {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    grant usage on schema auth to authenticated, anon, service_role;
    grant usage on schema public to service_role;
    create schema storage;
    grant usage on schema storage to authenticated, anon;
    create table storage.buckets (
      id text primary key,
      name text not null,
      public boolean not null,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text not null,
      name text not null,
      unique(bucket_id, name)
    );
    alter table storage.objects enable row level security;
    grant all on storage.objects to authenticated, anon;
    create function storage.foldername(path_value text) returns text[] language sql immutable as
    $$select string_to_array(trim(both '/' from regexp_replace(path_value, '/[^/]*$', '')), '/')$$;
    create function storage.filename(path_value text) returns text language sql immutable as
    $$select regexp_replace(path_value, '^.*/', '')$$;
    create table auth.users (
      id uuid primary key, created_at timestamptz default now(),
      last_sign_in_at timestamptz, email_confirmed_at timestamptz
    );

    create function auth.uid() returns uuid language sql stable as
    $$select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid$$;
  `);
  const folder = new URL('../supabase/migrations/', import.meta.url);
  for (const file of (await readdir(folder)).filter((name) => name.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(file, folder), 'utf8'));
  }
}
