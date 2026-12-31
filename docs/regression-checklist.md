# StreetRoots regression checklist

Copy this checklist for each verification run. Do not mark a check complete until you observed its expected result. Record `PASS`, `FAIL`, `BLOCKED`, `NOT TESTED` or `NOT APPLICABLE`, with brief evidence.

## Run details

- Date/build:
- Environment and Supabase project reference:
- Platform/device/browser:
- Accounts and roles used (test accounts only):
- Tester:
- Related report or issue:

Use an isolated development or staging project and clearly labeled disposable content. Verify the app's Supabase host before testing. Do not reset a shared database or use real private content. Obtain approval before remote migrations or destructive operations.

## Authentication and onboarding

- [ ] Registration, duplicate registration, email verification and callback navigation.
- [ ] Valid/invalid login, password validation, forgot password and recovery flow.
- [ ] Session persistence after refresh/relaunch, token refresh, expired session and logout.
- [ ] Protected routes, direct URL access, incomplete onboarding and completed profile.
- [ ] Profile edits, username uniqueness, avatar upload, city/neighborhood and account switching.
- [ ] Network failure during auth/profile loading does not grant access or leak prior-account state.

## Routes and navigation

- [ ] Open every route in the current route inventory directly and through its in-app link.
- [ ] Bottom tabs, headers, back button, browser back/forward and native hardware back.
- [ ] Deep links, notification destinations, detail routes and invalid/deleted resource routes.
- [ ] Refresh protected pages and switch accounts on the same device/browser profile.
- [ ] No blank screens, loops, stale private data, duplicate screens or unexpected destinations.

## Explore and discovery

- [ ] Search posts/activities and communities with partial text, multiple terms, mixed case and extra spaces.
- [ ] Clear search; reset filters; verify no-results and empty-city states.
- [ ] Category chips filter matching activities and can be cleared.
- [ ] Change neighborhood/city; confirm selected-neighborhood results are prioritized and city scope is correct.
- [ ] Confirm authenticated results come from Supabase; demo fixtures never appear in live mode.
- [ ] Confirm private communities and private posts never appear for unauthorized accounts.
- [ ] Refresh by pull-to-refresh and by leaving/reopening Explore; newly created content appears.
- [ ] Load another activity page; retry a failed page; verify no duplicate rows.
- [ ] Open a post and community card, then return; verify correct destination, filter state and scroll position.
- [ ] Record unsupported areas (for example user search, saved/recent suggestions, events, trending or recommendations) as unsupported rather than passed.

## Home feed and social content

- [ ] City feed, nearby/saved/category scopes, refresh and pagination.
- [ ] In live mode, verify Nearby matches the selected neighborhood, category chips filter real posts, and For you shows the city feed.
- [ ] Live screens never show demo-only events, groups, sample conversations, or fixture impact totals.
- [ ] Create text, image and before/after posts; edit/delete only own posts.
- [ ] Like/unlike, comments/replies, save state and report; verify cross-account persistence.
- [ ] Confirm profile identity, timestamps, counts, image fallback and deleted/restricted-content handling.
- [ ] Private community posts stay hidden from nonmembers; new activity appears after refresh.

## Communities

- [ ] Create open and private communities; verify city normalization and owner display.
- [ ] Discover/join/leave open communities; verify no duplicates and persistence after refresh/login.
- [ ] Verify owner/member/private permissions and unauthorized deep-link behavior.
- [ ] Community posts and announcements respect membership and owner permissions.
- [ ] Suspended community is excluded and cannot accept posts, memberships or announcements; restoration behaves as intended.
- [ ] Deleted/unavailable communities show a recoverable empty/error state.

## Messaging and notifications

- [ ] Message-discovery opt-in is off by default; only opted-in accounts appear in new-recipient search.
- [ ] Start the same one-to-one conversation from both accounts; verify only one conversation exists.
- [ ] Text/photo delivery in both directions, timestamps, unread counts, receipts and pagination.
- [ ] Conversation search, persistence, reconnect after network loss, block/unblock and report.
- [ ] Delete own message; verify its private attachment is no longer available.
- [ ] A third nonparticipant cannot list/open the conversation or read/download its attachments.
- [ ] Like, comment, reply, message, membership and announcement notifications persist, deduplicate and navigate correctly.
- [ ] Mark one/all notifications read; switch accounts and confirm unread state/data isolation.
- [ ] Distinguish in-app notifications from device push; do not mark push as implemented unless verified.

## Profile and moderation

- [ ] Profile details, avatar, saved items, impact/statistics and message-discovery setting.
- [ ] Live profile contributions load the signed-in user's real posts, paginate, refresh, and recover from errors; do not show fixture impact totals as live data.
- [ ] Warnings, suspension, ban/reactivation, reports, evidence access/removal, community suspension/restoration and history.
- [ ] Regular users cannot open staff routes or invoke staff operations; moderators/admins have only their intended permissions.
- [ ] Role revocation and account switching remove staff-only data and controls.
- [ ] Do not use real accounts or content for destructive moderation tests.

## Database, security and failure handling

- [ ] Run `npm run check`; verify TypeScript, ESLint and all tests pass.
- [ ] Review migrations, constraints, indexes, triggers, RPCs, RLS, Storage policies and Realtime publication.
- [ ] Test authorized and unauthorized requests as authenticated users; do not rely only on database-owner fixtures.
- [ ] Offline, slow network, API failure, upload failure, Realtime disconnect and repeated submissions.
- [ ] Open deleted/restricted content; retry actions; verify clear errors, no silent fallback and no stale account state.
- [ ] Check subscription cleanup, duplicate requests, pagination edges, memory use and image behavior.

## Cross-platform and sign-off

- [ ] Desktop web and mobile web; responsive small, tablet and desktop layouts.
- [ ] Android emulator/device: permissions, keyboard, image selection, back navigation and scrolling.
- [ ] iOS simulator/device: permissions, keyboard, image selection, back navigation and scrolling.
- [ ] Production exports/builds complete; do not treat exports as installed-device verification.
- [ ] Record screenshots/logs for failures without capturing credentials, private messages or signed URLs.
- [ ] Re-run failed cases after fixes. Keep Phase 7 on hold until required live-account and device checks are reviewed.

| Area | Result | Evidence / issue | Retest result |
|---|---|---|---|
| Auth/onboarding | NOT TESTED | | |
| Routes/navigation | NOT TESTED | | |
| Explore/discovery | NOT TESTED | | |
| Home/social | NOT TESTED | | |
| Communities | NOT TESTED | | |
| Messaging/notifications | NOT TESTED | | |
| Profile/moderation | NOT TESTED | | |
| Database/security | NOT TESTED | | |
| Failure/performance | NOT TESTED | | |
| Cross-platform | NOT TESTED | | |

## Stage 2 live E2E checkpoint — 2026-12-30

| Check | Result | Evidence / issue | Retest result |
|---|---|---|---|
| Live app launch | PASS | `.env.local` points to `uvsistmgdggnpfttlojz`; Expo web responds at `http://127.0.0.1:8083/` and redirects to Welcome. | Awaiting authenticated run |
| Account sign-in | PARTIAL / IDENTITY NOT VERIFIED | A later integrated-browser retry opened the live Explore page with live activity/community content. No credentials or account identifiers were inspected. | Account identity and session validity still need explicit verification |
| Separate user/admin contexts | PARTIAL / ADMIN BLOCKED | Shared-page metadata lists `/admin` and `/profile`; the `/profile` page is readable and the user identifies it as Account B. Browser APIs still return “Page not found” for the admin page ID. Account IDs were not inspected. | Need a valid browser handle for the admin context |
| Live database / RLS / Storage / Realtime | NOT TESTED DIRECTLY | The live page rendered activity/community data, but browser request instrumentation was inconclusive; no direct request status or RLS/storage/realtime policy check was completed. No remote data was changed. | Pending separate accounts and reliable request/database evidence |

## Live browser retry — 2026-12-30

| Check | Result | Evidence / issue | Retest result |
|---|---|---|---|
| Explore partial/case-insensitive search | PASS (one live session) | `KR PURAM` matched two visible activity cards and one community. | Completed |
| Explore no-results and clear/reset | PASS (one live session) | A unique unmatched query showed `No results`; Reset search cleared the query. | Completed |
| Category and group filters | PASS (one live session) | Planting removed the two Cleanup activity cards; Groups showed the public community and no activity cards. | Completed |
| Post/community navigation | PASS (one live session) | Post detail loaded one comment and returned to Explore; public community detail showed an announcement and Join control. Join was not activated. | Completed |
| Live neighborhood filtering | INCOMPLETE / COPY MISMATCH | `/area` says “Choose a demo area”; live Explore is city-scoped and prioritizes selected neighborhood rather than applying a neighborhood-only filter. No area was changed. | Product behavior/copy needs confirmation |
| Console errors | FAIL / ROOT CAUSE UNRESOLVED | Repeated `Unexpected text node: . A text node cannot be a child of a <View>.` messages appeared during reload and navigation. Expo LogBox’s toast for the warning intercepted a normal Explore-tab click until dismissed; some follow-up checks needed forced Playwright interaction. Source scan did not identify a literal JSX text child; no speculative source change was made. | Requires component-level trace and fix; reassess normal clicks after fix |
| Account A write workflows | NOT TESTED | User authorized disposable test writes, but none have been performed. Existing account content was not modified; cleanup/deletion of remote test records is not approved. | Test writes can be used when they support a verifiable scenario |
| Account B / cross-account RLS | PARTIAL | The user-shared second profile (reported as B) found the same public community seen in Account A’s earlier view. Its detail showed Leave before and after a full page reload. No join/leave action was performed; account IDs and private-community denial were not verified. | Public visibility and existing membership persistence observed for one community; private/RLS checks remain blocked |
| Administrator workflows | VISUAL ONLY / INTERACTIONS BLOCKED | The 03:00 user screenshot shows the live Moderation Administrator Workspace overview. The attached `/admin` page ID still returns “Page not found” from `readPage` and `runPlaywrightCode`; no role, data, or control was independently tested. | Repair the shared-page/browser bridge before live admin workflow tests |

This retry did not complete the Stage 2 audit. Keep Phase 7 on hold until remaining live-account, RLS, Realtime, Storage, failure, responsive, and device checks are passed or explicitly accepted as gaps.

## Stage 2 real authenticated E2E run — 2026-12-30

### Run details

- Date/build: 2026-12-30 (post-audit fixes; `npm run check` 36/36 pass; `npm run test:e2e` 9/9 pass)
- Environment and Supabase project reference: `http://127.0.0.1:8083/` (fresh Metro `--clear`) → `https://uvsistmgdggnpfttlojz.supabase.co`
- Platform/device/browser: Google Chrome via Playwright (`390×844`, `768×1024`, `1280×800`)
- Accounts and roles used (test accounts only): 3 isolated manually signed-in sessions — `userA` (regular, fp `b4af6193d67e`), `userB` (regular, fp `6b8f8a6506aa`), `admin` (administrator, fp `06b099c3d168`). Zero credentials shared or logged.
- Tester: Antigravity automated suite (`tests/e2e/01`–`05`) + user manual sign-in
- Related report or issue: [`full-product-audit.md`](./full-product-audit.md)

| Area | Result | Evidence / issue | Retest result |
| --- | --- | --- | --- |
| Auth/onboarding | PARTIAL (`PASS` login/validation/guards) | Guest redirects, login/register/forgot validation, password visibility toggle, reload session persistence passed (`01`). Email inbox signup/confirm/recovery roundtrip not run. | PASS (form & session checks) |
| Routes/navigation | PASS | All live routes, back/forward history, deep-link reloads, live-mode copy (no demo text), and `/admin` redirect for regular user passed (`01`). | PASS after live-copy fixes |
| Explore/discovery | PASS (documented limits) | Mixed-case/multi-term/whitespace search, category & Groups filters, no-results/reset, private exclusion, real neighborhood `KR puram, Bengaluru` verified live (`02`, `05`). Events, >50 communities, server-side search, user search, trending remain out-of-scope/incomplete. | PASS after RNW + neighborhood fixes |
| Home/social | PASS | Tabs/filters, subdued mobile `ImpactBanner`, text + before/after image upload & publish, edit Cancel/Save/reload, like/comment/reply, delete ConfirmDialog Cancel/Confirm, Profile real contributions passed (`02`, `05`). `Saved` confirmed session-local. 20+ post cursor pagination untested live (fixed `authorId` in `useSocialFeed.ts`). | PASS after `CreateScreen` + `ImpactBanner` + `useSocialFeed` fixes |
| Communities | PASS | Public + private creation via UI, Create-tab focus reload, public join/reload/leave, owner announcement cross-account, private direct URL denial passed (`02`). | PASS after inline error fixes |
| Messaging/notifications | PASS | Consent opt-out/opt-in + reload, canonical DM, live Realtime text & photo delivery, live `Seen` receipt, live delete on both clients + Storage signing denied, block/unblock UI + API denial, notifications + mark read + Realtime WS passed (`03`). Device push out-of-scope. | PASS after reconnect/duplicate-RPC fixes |
| Profile/moderation | PARTIAL (`PASS` Profile + Admin read-only) | Profile contributions & consent toggle passed. Admin console (`ADMINISTRATOR WORKSPACE`, Overview charts, all 5 tabs, all filters, search, empty states, Refresh) passed (`04`). Live Moderator session & destructive Admin moderation writes deferred (immutable audit log on shared project; covered by PGlite `tests/moderation.test.mts`). | PASS (read-only live Admin) |
| Database/security | PASS | `anon` blocked across 14 tables & 3 moderation RPCs; `sr_private` not exposed; cross-user profile read/update, `author_id` spoof, notification insert, staff RPCs, and cross-user Storage prefix upload all denied live (`04`). | PASS |
| Failure/performance | PASS | Slow network (650 ms / 350 kbps) showed skeleton loader (`true`) and recovered; offline tab navigation showed error + no Demo fallback and `Try again` recovered (`05`). `e2e-audit-summary.json`: **0** console errors, **0** warnings, **0** page errors, **0** failed requests, **0** duplicate requests. | PASS after `Unexpected text node` + `needsResync` fixes |
| Cross-platform | PARTIAL (`PASS` responsive web) | Mobile (`390×844`), tablet (`768×1024`), desktop (`1280×800`) × 8 routes = **24/24 OK**, 0 horizontal overflow (`05`). Native iOS/Android installed-device tests remain NOT TESTED. | PASS (web viewports) |

Disposable test records cleanup: **0** remaining `E2E-` posts, **0** remaining `E2E-` communities, **0** remaining `E2E-DM-` messages; `message_discoverable` restored. Keep Phase 7 on hold until deferred Moderator, live Admin write, email-inbox auth, 20+ pagination, and native iOS/Android checks are completed or explicitly accepted.

## Final Live Feature Completion & Acceptance Run — 2026-12-31

### Verification run details

- Target: `http://127.0.0.1:8083/` (fresh Metro `--clear`) → `https://uvsistmgdggnpfttlojz.supabase.co` (`production`, approved migrations `20261230000300`, `20261230000400`, `20261231000100`).
- `npm run check`: **PASS** (`tsc --noEmit` 0 errors, `eslint . --max-warnings=0` 0 errors/warnings, **38/38** unit + PGlite DB tests).
- `npx expo export --platform all`: **PASS** (30 web bundles, Android `8MB` HBC, iOS `8MB` HBC, including `expo-notifications` + `expo-device`).
- Remote catalog & advisors: **PASS** (5/5 new RLS tables, 12 indexes, 7 triggers, 14 `public.*` RPCs, 12 `sr_private.*` helpers, 10 Storage policies, 5 Realtime tables; 0 `ERROR` advisors).
- Cleanup sweep: **0** `E2E-` posts, **0** `E2E-` communities, **0** `E2E-` events, **0** `E2E-` messages, **0** `% E2E` profile names remaining.

| Feature / deferred check | Result | Live evidence |
| --- | --- | --- |
| Auth/onboarding/route guards (`01`) | PASS (form/session/redirect) | Guest redirects, login/register/forgot validation, password toggle, `/admin` redirect, back/forward, UUID deep-link guards (0 HTTP 400s). Email inbox roundtrip still NOT TESTED. |
| Real Events system (`06`) | PASS | Create, Explore discovery, capacity=1 enforcement, join/Realtime count, edit (`event_updated`), cancel (`event_cancelled`), past/upcoming classification, notification click redirect to `/events/[id]`, delete cleanup. |
| Saved Posts (`02`, `06`) | PASS | Fixed `ignoreDuplicates: true`; verified reload persistence, cross-account isolation, fresh-context persistence, idempotent duplicate save, and cascade delete. |
| Profile Editing (`06`) | PASS | Fixed silent `refreshProfile()`; verified duplicate username rejection, name/bio staying on `/profile`, Explore self-author sync, and restore. |
| Real Impact Statistics (`01`, `06`) | PASS | Factual DB-derived metrics on Home & Profile; zero fabricated trees/kg/hours; unavailable notices gone. |
| Complete Explore (`02`, `06`) | PASS | Fixed multi-term server search (`20261231000100`) & debounce `Load more` guard; verified `Events`/`Activities`/`Groups`/`People`, `Recent`/`Relevant`/`Trending`, `My interests`, `>20`-post pagination (22 posts), and `>50`-community pagination (52 communities, `20+20+12`). |
| Messaging/notifications/Admin/RLS (`03`, `04`) | PASS | Consent, canonical DM, Realtime text & photo, `Seen`, delete + Storage revoke, block/unblock, notifications, `anon` + cross-user RLS + `sr_private`, Admin read-only workspace. |
| Slow network, offline Retry & responsive (`05`) | PASS | Slow network recovered; offline Community `Try again` recovered with no Demo fallback; **27/27** responsive checks (`390`/`768`/`1280` × 9 routes); **0** console/page/network/duplicate errors. |
| Notification preferences (`06`) | PASS | Fixed `update` → `insert` avoiding missing `UPDATE (user_id)` grant; verified reload persistence and cross-account RLS denial. |
| Native push delivery | NOT VERIFIED / BLOCKED | `expo-notifications` + `expo-device` installed and wired with `safePushRoute()`; awaiting EAS `projectId`, APNs key, FCM v1 service account, Edge Function deploy + `PUSH_WEBHOOK_SECRET` + Database Webhook, and physical devices. |
| Live Moderator account | NOT TESTED / DEFERRED | Verified in PGlite (`tests/moderation.test.mts`); awaiting live Moderator test account. |
| Destructive Admin/Mod writes | NOT TESTED / DEFERRED | Verified in PGlite (`tests/moderation.test.mts`); awaiting isolated staging Supabase project. |
| Email signup / confirm / recovery inbox | NOT TESTED / DEFERRED | Form & PKCE unit tests pass; awaiting test mailbox run. |
| Installed iOS / Android devices | NOT TESTED / DEFERRED | Production HBC bundles export cleanly; awaiting physical device testing. |

Keep **Phase 7 on hold** until you review and approve the final acceptance results and deferred items.

## Migration `20261231000200`, Advisor Audit & Zero-Row Check — 2026-12-31

- Target: `uvsistmgdggnpfttlojz` (`production`, `18` migrations, `last_migration = 20261231000200`).
- `npm run check`: **PASS** (`0` TS errors, `0` ESLint warnings, **38/38** tests).

| Check | Result | Evidence / remaining issue |
| --- | --- | --- |
| `auth_rls_initplan` policies (9) | PASS | `9` → `0` warnings; all 9 policies verified in `pg_policies` with `( SELECT auth.uid() AS uid)`. |
| FK covering indexes (3) | PASS | `saved_posts_post_idx`, `post_comments_parent_idx`, `post_likes_user_idx` verified; `unindexed_foreign_keys` `18` → `15` (`INFO`). |
| Push RPC & ACLs | PASS | `public.streetroots_push_allowed`: `service_role=true`, `anon=false`, `authenticated=false` (live HTTP `401 42501`). `sr_private.notification_allowed` & 7 triggers: `postgres` owner only. |
| Category preferences (in-app + push) | PASS | Live rollback test (`ALL_ROLLBACK_CHECKS_PASSED`): preserves existing notification, blocks future muted notification, keeps `push_enabled` independent, denies suspended/banned push across all 11 types. UI copy updated. |
| Remaining Supabase advisors | DOCUMENTED | `16` `WARNING: authenticated_security_definer_function_executable` (intentional 9 RPCs + 7 RLS predicates), `5` `INFO: rls_enabled_no_policy` (`sr_private.*`), `15` `INFO: unindexed_foreign_keys`, `6` `INFO: unused_index` (empty DB). Dashboard leaked-password check & raising `minimum_password_length` back to `10+` remain open. |
| Zero-row DB investigation (read-only) | VERIFIED | Expected from user-requested clears (`02:31 IST` & `12:13 IST`): `20/20` `public.*`, `auth.*`, `storage.objects`, `sr_private.accounts/removed_media/suspensions` = `0`; `storage.buckets` = `2`; `sr_private.audit` = `3` & `sr_private.cases` = `2` preserved. |
| Real email auth inbox roundtrip | BLOCKED (rate limit) | Blocked temporarily by Supabase built-in Free Tier hourly email cap; resume after ~12:55–1:00 PM IST or custom SMTP. |
| Staging 4-account moderation | READY / NOT RUN | `docs/staging-setup.md` prepared; awaiting free `streetroots-staging` project creation. |
| Native app IDs & `eas.json` | DRAFTED / WAITING | `eas.json` created; `app.json` untouched pending confirmed reverse-domain namespace. |
| Push Edge Function deploy & device test | UNDEPLOYED / NOT VERIFIED | `send-push-notification/index.ts` hardened and wired to `streetroots_push_allowed`, kept undeployed until remaining credentials/approvals are reviewed. |
| Phase 7 | ON HOLD | Held pending email auth, staging moderation, native/push verification, and final uninterrupted E2E run. |
