# StreetRoots moderation and administration

## Deployment and staff setup

Use the project’s [Supabase setup](../README.md#configure-supabase) and review the target before applying the two Phase 6 migrations in order. Obtain explicit approval for any remote migration. Run a second dry run and verify no unexpected files remain. Keep `sr_private` out of the schemas exposed through the Data API. Do not enable Realtime for its tables.

A new installation has no staff. An authorized database operator assigns roles in Supabase SQL Editor. The highest StreetRoots role is `admin`. The first administrator has the same permissions as any later administrator. There is no separate primary administrator flag.

### Assign the first administrator

1. Open the StreetRoots project in the Supabase dashboard. Go to **Authentication → Users** and search for the exact email you use to sign in to StreetRoots. Open that existing user and copy the **User UID** (UUID). Confirm the email belongs to you. See [Supabase User Management](https://supabase.com/docs/guides/auth/managing-user-data). Keep passwords, keys and tokens private.
2. Open **SQL Editor → New query** in that same project. Paste the statement below and replace only `YOUR_USER_UUID`, keeping the single quotes. Check it against the user you selected before clicking **Run**.

```sql
insert into sr_private.accounts as a (user_id, role)
select u.id, 'admin'
from auth.users u
join public.profiles p on p.id = u.id
where u.id = 'YOUR_USER_UUID'::uuid
  and u.email_confirmed_at is not null
  and p.onboarded_at is not null
  and exists (select 1 from public.user_interests i where i.user_id = u.id)
  and not exists (
    select 1 from sr_private.accounts other
    where other.role = 'admin' and other.user_id <> u.id
  )
on conflict (user_id) do update set role = excluded.role
where a.status = 'active'
returning a.user_id, a.role, a.status;
```

3. Expect **one row** with the copied UUID, `admin` and `active`. The statement only adds or updates the existing user's moderation record. It preserves existing notices and never lifts a suspension or ban. If zero rows return, stop and verify the project, UUID, email confirmation, profile completion, selected interests, account status and whether another administrator already exists.
4. Reload StreetRoots or sign out and back in with the same account. Open **Profile → Moderation** and check for **ADMINISTRATOR WORKSPACE** and a loaded Overview. Look in **History** for the role change.
5. In a separate browser profile with an existing regular user, verify that **Profile** has no **Moderation** button and opening `/admin` redirects away. Keep the account unassigned. Do not create a second copy of your own account.

### Assign an administrator and a moderator together

Use this alternative only when you intend to assign both roles. Verify each existing identity in **Authentication → Users** and copy its UUID. Use a dedicated staging project and test accounts for destructive checks. Never assign a role by matching a user-editable name or accepting a client-provided role.

Replace the two placeholders below with **different, verified account UUIDs**. Run only after checking the project and the role assignments. The statement requires both accounts to be confirmed, onboarded and active. It must return exactly two rows. It does not change the status of either account.

```sql
with requested(user_id, role) as (
  values ('ADMIN_UUID'::uuid, 'admin'),
         ('MODERATOR_UUID'::uuid, 'moderator')
), eligible as (
  select r.* from requested r
  join auth.users u on u.id = r.user_id
  join public.profiles p on p.id = u.id
  left join sr_private.accounts a on a.user_id = u.id
  where u.email_confirmed_at is not null and p.onboarded_at is not null
    and exists (select from public.user_interests i where i.user_id=u.id)
    and coalesce(a.status,'active') = 'active'
)
insert into sr_private.accounts(user_id,role)
select user_id,role from eligible
where (select count(distinct user_id) from eligible) = 2
on conflict (user_id) do update set role = excluded.role
returning user_id,role,status;
```

Leave regular users unassigned. To revoke a staff role without changing existing restrictions, run the following as the database operator after replacing the placeholder.

```sql
update sr_private.accounts set role='user'
where user_id='STAFF_UUID'::uuid and role in ('admin','moderator')
returning user_id,role,status;
```

Sign back in or refresh the app. Open **Profile → Moderation** or `/admin`. The app uses the existing public client and the signed-in account. A missing moderation endpoint during a Phase 5 rollout gives no staff access. Demo mode has no dashboard.

## Authority and workflow

| Capability | Regular account | Moderator | Administrator |
| --- | --- | --- | --- |
| Report accessible posts, comments, groups, people and incoming messages | Yes | Yes | Yes |
| Dashboard, user directory, evidence review and history | No | Yes | Yes |
| Dismiss or resolve a report, remove reviewed content | No | Yes | Yes |
| Warn or suspend a regular account | No | Yes | Yes |
| Ban or reactivate a regular account | No | No | Yes |
| Suspend or restore a community managed by someone else | No | No | Yes |
| Assign roles or moderate staff accounts through the app | No | No | No |

Search users by display name, username or ID. The directory includes account verification, last sign-in, registration time, status and warning count. Staff do not receive email addresses, precise locations or authentication tokens. Notices for warnings, suspensions and bans are visible to the affected user. Enter a clear reason without quoting private messages or identifying the reporter. Reactivation clears the current notice. History retains the decision.

Open **Reports** to see pending cases. Person reports contain only the submitted reason and the reported account reference. To report a specific private message, the recipient uses the flag on that message. Only the selected message and its own photo are eligible for review. Staff cannot browse the surrounding thread. Evidence is requested separately and viewing it creates a history entry. The UI hides evidence after a minute. The server checks the same staff identity, case, row version and a review within ten minutes before deletion. A changed post or comment requires another review. A staff member involved as author or reporter must defer the case to a different reviewer.

**Dismiss** closes a report without enforcement. **Resolve** records a decision and keeps the content. **Remove** deletes the reviewed item and resolves the report together. Post removal cascades to comments and reactions. Removing a comment preserves its replies. Other reports about removed content retain their reason and require a separate decision. No evidence is available after deletion or closure. Changes to a person or community are separate from closing their reports.

Closed groups are visible under the existing owner and membership rules. Staff outside a private community may see a reported or suspended group's identifier, status and report count. Group names, city, descriptions and private posts remain restricted. Administrators may act on a pending community report without joining. Group suspension hides it, prevents new posts and announcements and preserves membership for restoration.

## Analytics

Metrics come from the database on each load or refresh. Registered accounts include people who have yet to complete onboarding. An active user has signed in or posted, liked, commented or sent a message in the last 30 days and is currently unrestricted. Active communities are those without a suspension. Growth counts new registrations per UTC day. Engagement counts existing posts, comments, likes and messages created on each of the last seven UTC days. Totals reflect current rows. Deletions and unlikes change the corresponding totals. Dismissed and resolved counts are separate. Listings fetch 20 rows per page plus one lookahead row.

## Security review and limitations

- **Identity and roles.** The database uses `auth.uid()` and operator-controlled role records. Public moderation entry points use invoker rights. Privileged implementations are in `sr_private` with fixed search paths, explicit grants and authorization checks. The app has no role-writing operation. All five private tables have RLS enabled and no direct client grants. See the [Supabase guide to function permissions](https://supabase.com/docs/guides/database/functions) and [RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security).
- **Restricted accounts.** Restrictive RLS applies across the 15 application tables and both media buckets. Existing messaging and notification operations also check account status. The app rechecks access on foreground and approximately every 45 seconds while ready. Existing screens may retain already loaded data until refreshed. Suspension and ban restrict application data and actions. Supabase Auth can still issue a session for the status screen, account recovery and logout. Neither action expires automatically.
- **Evidence and files.** Staff file access depends on the matching pending case, current permissions and recent logged review. The client requests 60-second signed evidence URLs. Existing signed links and local copies can outlive a decision. Removed object paths are denied by Storage policies and recorded in `sr_private.removed_media`. Physical blob cleanup requires an operator or a trusted backend using the Storage API. Retain the denial records. Do not delete Storage metadata with SQL. Define a retention and cleanup schedule before broad deployment.
- **Audit.** Decisions and access to evidence are logged transactionally with actor, target, time and reason. The database trigger records role changes. SQL operator changes may have a null app actor. Keep database operator logs as well. Database owners remain privileged. Report reasons and staff notes can contain personal data. Limit staff access, use MFA for operators and define data retention. This implementation has no external immutable archive or automatic appeals process.
- **Operations.** Staff can review only live reported content. Missing sources and private groups outside their audience show limited information. Lists use offset pagination. High-volume installations should measure aggregate query cost and add rollups as needed. Avoid production data for acceptance tests.

## Manual acceptance tests

Use the [Phase 6 test sheet](phase-6-manual-tests.md) for a step-by-step run with four test accounts, seven reports and expected dashboard totals.

Use separate browser profiles or devices for administrator A, moderator M and regular users U and V. Complete onboarding for all four. Assign only A and M using the instructions above. Use disposable test content.

1. **Route guards.** Open `/admin` signed out, in demo and as U. The console must stay unavailable. Sign in as A and M, refresh a direct link and verify the correct workspace. Switch from A to U on one device and verify no staff controls or data remain.
2. **Overview.** Compare registration and account status counts with the test project. Add a post, comment, like and message, refresh and verify the totals and UTC chart. Check empty filters, directory pagination, an offline request and retry.
3. **Evidence.** Have V enable message discovery, then have U start a chat. Send two messages from V, one with a test image. As U, report V using the conversation menu and separately flag just the image message. As M, verify only the flagged item can be opened. Check that A sees an audit entry. Remove the message, refresh both devices and verify the unrelated message remains. Confirm the closed case cannot reopen its evidence.
4. **Posts and comments.** Report a post and a comment from U. As M, review the post and cancel removal. Edit the post as V. Attempt removal from the old review and expect a refresh request. Review again and resolve. Dismiss another report and verify both filters and history. Remove a reported comment with a reply and check the reply remains.
5. **Users.** As M, filter by username and warn V. Check the notice on V’s profile. Suspend V and verify the account screen and denial of publishing, commenting, uploads and messaging. M should have no ban or reactivation controls. As A, ban V, then reactivate and use **Check account status** as V. Verify all decisions in account history.
6. **Communities.** Use an open group and an invite-only group owned by V with U as an existing member. Keep A and M outside the private group. Report it as U. Check that A sees limited details only. Suspend as A and verify members cannot view posts or publish announcements. Restore the community, check prior memberships, and close the report.
7. **Revocation and devices.** Revoke M through SQL and refresh. Verify the console closes and staff operations are denied. Repeat sign-in, keyboards, scrolling, report dialogs, confirmation cancellation and restoration on installed iOS and Android builds. Review all temporary assignments and remove any used only for testing.

Run `npm run check` for strict TypeScript, ESLint and automated tests. The PostgreSQL tests use the actual migrations with temporary roles, an Auth stand-in and Storage policy fixtures. They do not send emails or use the hosted database. Export bundling with `npx expo export --platform all` does not replace installed-device or live multi-account acceptance testing.
