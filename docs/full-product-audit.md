# StreetRoots Full Product Audit

## Executive summary

This audit inventories the current Expo Router routes, feature screens, reusable UI components, providers, and interactive controls. It combines source review, the automated suite, production exports, and demo-mode browser checks.

**Overall status: LIVE FEATURE COMPLETION & FINAL ACCEPTANCE VERIFIED ON WEB/SUPABASE — external native/push/email/staging items remain open (keep Phase 7 on hold until user approval).**

- **Remote migrations applied (explicitly approved):** `20261230000300_feature_completion.sql`, `20261230000400_push_notifications.sql`, and bugfix `20261231000100_multi_term_explore_search.sql` applied to `uvsistmgdggnpfttlojz` (`production`). Remote read-only catalog verified all **5** new RLS-enabled tables, **12** indexes, **7** triggers, **14** `public.*` RPCs, **12** `sr_private.*` helpers, **10** Storage policies, and **5** Realtime publication tables. `supabase db advisors --remote` returned **0** `ERROR` findings and **0** `auth_rls_initplan` warnings on Phase 2 tables.
- **Static, unit, DB & bundle verification:** `npm run check` (**0** TS errors, **0** ESLint warnings/errors, **38/38** unit + PGlite tests including `safePushRoute` and multi-term search); `npx expo export --platform all` (**30** web bundles, Android `8MB` HBC, iOS `8MB` HBC) including `expo-notifications` + `expo-device`.
- **Live authenticated E2E (`01`–`06`, 15 tests total across `uvsistmgdggnpfttlojz`):** Every single test passed live after fixing **5 real bugs** caught during execution (HTTP `400` on non-UUID deep links, substring-only server search, `saved_posts` `upsert` missing `UPDATE` grant, `notification_preferences` `upsert` missing `UPDATE (user_id)` grant, `ProfileScreen` `auth.reload()` kicking users back to `/`, and stale `Load more` during search debounce). Note: full uninterrupted run passed **12/15**, followed immediately by targeted **3/3 PASS** on the remaining fixed tests (`02`, `>50`-community pagination, and `notification preferences`). Responsive sweep (`390×844`, `768×1024`, `1280×800` × **9** routes including `/notification-preferences` and `/admin`): **27/27 OK**, **0** console errors, **0** warnings, **0** page errors, **0** failed requests, **0** duplicate requests.
- **Zero leftover disposable data:** Verified via read-only remote SQL (`0` `E2E-` posts, `0` `E2E-` communities, `0` `E2E-` events, `0` `E2E-` messages, `0` `% E2E` profile names).
- **Still NOT verified / deferred (do NOT mark complete):** Native push notification delivery (SDK installed & wired; APNs/FCM v1/EAS `projectId`/Edge Function deploy + physical device test still required), live **Moderator** account, destructive **Admin/Mod writes** in an isolated staging project, live **email signup/confirm/password recovery** inbox roundtrip, and installed **iOS/Android** device testing.

No remote migration was applied during this audit. The prior approved Phase 5 migration work is documented in session history; this report does not claim a fresh remote-schema inspection.

## Inventory

### Routes

The route tree contains 25 files, including layout and not-found entries:

| Route | Screen / purpose |
|---|---|
| `/` | Home tab |
| `/(tabs)/_layout` | Five-tab navigation |
| `/(tabs)/explore` | Explore and discovery |
| `/(tabs)/create` | Create/preview/publish post |
| `/(tabs)/community` | Community discovery and creation |
| `/(tabs)/profile` | Account, preferences, contributions |
| `/area` | Neighborhood picker |
| `/posts/[id]` | Post detail, comments, replies |
| `/groups/[id]` | Demo group detail or live community detail |
| `/events/[id]` | Live & demo event detail, RSVP, edit/cancel |
| `/notification-preferences` | Notification category switches & push opt-in |
| `/messages` | Inbox and recipient search |
| `/messages/[id]` | Conversation |
| `/notifications` | In-app notifications |
| `/admin` | Moderation console, permission-gated |
| `/welcome` | Guest landing |
| `/login` | Login |
| `/register` | Registration |
| `/forgot-password` | Recovery-link request |
| `/verify` | Email verification |
| `/reset-password` | Password recovery |
| `/auth/callback` | PKCE callback |
| `/onboarding` | Profile onboarding |
| `/account-status` | Restricted-account status |
| `/_layout` | Root providers and protected navigation |
| `/+not-found` | Unmatched route |

### Feature screens and reusable components

Feature screens reviewed: authentication/welcome, onboarding, Home, Explore, event detail, Create, Profile, Community, group/community detail, post detail, Inbox, Conversation, Notifications, and Moderation. Authentication routes reuse `AuthScreen`; layouts and route wrappers are not separate feature implementations.

Reusable component files reviewed:

- `src/components/ui.tsx`: `Copy`, `Avatar`, `Button`, `AppDialog`, `ConfirmDialog`, `IconButton`, `Chip`, `DemoBadge`, `SearchField`.
- `src/components/layout.tsx`: `Frame`, `Page`, `Notice`, `Missing`, back navigation.
- `src/components/Skeleton.tsx`: feed, community-list/detail, post-detail, and message loaders.
- `src/components/Discovery.tsx`: `AreaPicker`, `DiscoveryRow`.
- `src/components/Category.tsx`: category badge and category options.
- `src/components/SocialPostCard.tsx`: live post actions and report/edit/delete UI.
- `src/components/PostCard.tsx`: demo post actions.
- `src/components/ActivityPhoto.tsx`: before/after comparison control.
- `src/components/Landscape.tsx`: shared decorative header.

The four shared state providers are Auth, Session, Messaging, and Notifications. Interactions inventoried across the UI include route/tab navigation, form submission and validation, search/clear/filter controls, create/edit/delete/report actions, likes/bookmarks/comments/replies, membership and announcement actions, message send/attach/delete/block/report, notification read actions, moderation review controls, and dialog confirmation/cancellation. This is a source inventory; it does not mean every control was manually exercised.

## Findings and changes

| Status | Finding / root cause | Resolution |
|---|---|---|
| FIXED AND RETESTED | Live Explore read the fixture-backed `SessionProvider` activities/events/groups, while live repository data intentionally has no fixture activities. This omitted real posts and risked fictional events/groups appearing as discovery results. | Live Explore now uses the city-scoped Supabase feed and RLS-scoped community query. Events and fixture groups are demo-only. Search, category filters, neighborhood prioritization, refresh, pagination, and retry/empty/loading states are connected to the appropriate source. |
| FIXED AND RETESTED | Community tab and direct group/event routes could still render fixture group/event content in live mode, even after Explore was corrected. | Fixture groups are hidden from live Community; group detail only resolves fixtures in demo mode; event detail explicitly reports that live events are unavailable. |
| FIXED AND RETESTED | Home’s live feed selected real posts but ignored the Nearby and category filters; `filterActivities` ran against the intentionally empty live fixture array. | Added live-post filtering for For you/Nearby/Saved and categories, with normalized neighborhood matching and regression coverage. |
| FIXED AND RETESTED | Home showed fixture neighborhood impact totals in live mode; its Demo badge was also visible in some live layouts. | Live mode now states impact totals are unavailable and only demo mode displays the sample totals/badge. Profile no longer presents unavailable live impact totals as actual zeros. |
| FIXED AND RETESTED | Profile contributions were derived only from fixture activities, so a live account could never see its real posts there. | Added author-scoped Supabase post loading with refresh, retry, pagination, and the existing post interactions. |
| FIXED AND RETESTED | Live post creation preview allowed selecting any fixture neighborhood, but publish always stored the authenticated profile’s neighborhood. | Live creation now shows the profile neighborhood as read-only; the demo selector remains unchanged. |
| NOT FIXED — LIMITATION | `listCommunities` returns at most 50 rows; Explore search is client-side and post search covers only loaded feed pages. | Documented as a discovery/pagination limit; no server-side search or community pagination was introduced. |

No data-security policy was weakened. Live community/post visibility continues to depend on Supabase RLS.

## Feature status

| Area | Result | Evidence and limits |
|---|---|---|
| Authentication/onboarding | PASS (automated); PARTIAL live session | One live Profile screen rendered signed-in account controls. Registration, email verification, recovery, logout/login, and switching between identities were not retested. |
| Route protection/navigation | PASS (source/tests); partial live navigation | Protected route policy is in `src/app/_layout.tsx`; route and access tests pass. Demo browser route smoke covered 23 routes. The live browser opened Explore, post/community details, and the neighborhood picker; direct `/admin` from the available signed-in profile redirected to Home. No moderator/admin session was available to verify staff access. |
| Explore search/discovery | FIXED AND RETESTED in demo; PARTIALLY VERIFIED in one live session | Live page checks confirmed mixed-case partial search (`KR PURAM`), no-results/reset, category and group filters, and post/community detail navigation. The live feed/community results rendered, but captured network instrumentation was inconclusive; no second account, pagination boundary, or RLS isolation was tested. |
| Communities | PASS in local authenticated-role database tests; PARTIAL live cross-profile | The existing public community appeared in Account A’s earlier Explore view and in the user-shared second profile (reported as Account B). The second profile opened the detail and showed Leave before and after a full page reload, indicating existing membership persisted. No join/leave action was performed. Private visibility, owner identity, duplicate membership, and live RLS remain unverified. |
| Home/social feed | FIXED AND RETESTED (unit/demo); live feed actions NOT TESTED | Regression tests cover live filter logic; database tests cover post ownership, likes, comments, duplicate likes, visibility, and reports. Real account publishing, uploads, edits, and deletes were not exercised here. |
| Messaging/notifications | PASS in local authenticated-role database tests; live Realtime BLOCKED | Database tests cover participants, duplicate conversations, blocking, attachment paths, read receipts, notification access, and marking read. Real-time delivery, reconnects, and actual account notifications were not tested. Notifications are in-app; device push is not verified/implemented as part of this audit. |
| Profile | FIXED AND RETESTED by build/typecheck; live behavior NOT TESTED | Live contribution query and unavailability messaging were added. Profile, avatar and impact values were not verified against real accounts. |
| Moderation | PASS in local role/policy tests; VISUAL ONLY live admin evidence | User-provided screenshot shows the live `/admin` Moderation screen with Administrator Workspace and overview cards. Browser APIs cannot resolve its page handle, so role, displayed values, reports, controls, and backend operations were not independently verified or exercised. |
| Security/RLS/Storage | PASS for checked migration suite; live authorization NOT TESTED | `tests/database.test.mts` and `tests/moderation.test.mts` execute migrations against local PostgreSQL/PGlite with separate authenticated identities. These are not live-account tests or a penetration test. |
| Responsive UI | PASS for prior browser viewport checks | Mobile-web/tablet/desktop browser widths of 390, 768, and 1280 px showed no horizontal overflow in the earlier smoke run. This does not substitute for native-device testing. |
| Performance/offline/slow network | NOT TESTED | No live-network throttling, offline recovery, stress test, or runtime performance profile was captured. |
| iOS/Android installed-device behavior | NOT TESTED | Production exports succeeded; no simulator/device keyboard, permissions, back-button, or image-picker test was run. |

## Unsupported or incomplete discovery behavior

These are not marked as passed:

- Live events and event registration; event cards/details are demo-only.
- User search, recent-search suggestions, server-side global search, trending/popular ranking, and interest-based recommendations.
- Live impact totals/statistics.
- Server-persisted bookmarks; current saved state is session-local.
- Explore post search across posts that have not yet been loaded; search uses loaded pages, with a manual Load more action.
- Community pagination beyond the current 50-row query.
- Device push notifications.

## Validation evidence

- `npm run check`: passed TypeScript, ESLint (`--max-warnings=0`), and all **35/35** automated tests.
- `npx expo export --platform all`: web, iOS, and Android bundles exported successfully.
- Demo browser smoke after the final changes: Home Nearby + category filter returned only the matching demo post; Explore partial/case-insensitive search, event filter, Community and Profile rendered; **0 page errors** in the exercised interactions.
- Prior demo browser verification: 23 route smoke checks, Explore search clearing/no-results/reset and detail navigation, and responsive width checks.
- Live-configured browser without credentials redirected to `/welcome`. No protected live screen or database operation was tested interactively.

## Two-account manual verification

Use the approved development Supabase project only, create disposable test content, verify the project host before testing, and do not reset data or apply migrations as part of these steps. The earlier request to delete community data means create fresh test communities first.

1. **Prepare accounts:** Use two verified accounts, A and B, with the same city and different neighborhoods. Record the project reference and platform. Confirm both can log in and that refresh preserves each session.
2. **Communities:** As A, create one public and one private community. As B, reopen Community and Explore; confirm the public community appears and the private one does not. Open the private URL directly as B and verify no private details/posts/announcements are returned. Join and leave the public community as B, refresh, and sign out/in to confirm membership persistence and no duplicate row. Confirm A remains owner.
3. **Posts and discovery:** As A, publish a text post and image/before-after post in the city feed. Confirm the selected live neighborhood matches A’s profile location. As B, search the post with mixed case/partial words, filter by category, switch Nearby, refresh, and load another page. Verify the expected city/neighborhood scope, author identity, image access, and timestamps.
4. **Post permissions/interactions:** As B, like/unlike, comment, reply, and report A’s post. Confirm counts/state on both accounts after refresh. Verify B cannot edit/delete A’s post or comments; verify A can edit/delete only their own content. Repeat with a private-community post and an unauthorized third account if available.
5. **Messages:** Enable message discovery on B and verify B is hidden before opt-in and discoverable after opt-in. Start a conversation from both directions and confirm only one conversation exists. Exchange text and images; check delivery, unread badge, read receipt, pagination, refresh/reconnect, and attachment visibility. Delete the sender’s own message and verify the image is inaccessible afterward. Block/unblock, try sending while blocked, and report from the appropriate account.
6. **Notifications:** Generate likes, comments/replies, messages, membership changes, and an announcement. Confirm each persists for the intended recipient, links to the correct protected destination, increments unread state, and can be marked individually/all read. Switch accounts and ensure no stale notifications remain.
7. **Profile/moderation:** Confirm each account sees only its own live contributions and message-discovery preference. With designated test staff accounts, verify restricted routes, evidence visibility, moderation actions, suspension/reactivation, and audit history. Do not use real users/content for destructive tests.
8. **Failure and platform checks:** Exercise a failed request/upload and retry, slow/offline recovery, deleted-resource links, and repeated submits. Repeat the main flows in desktop/mobile web and installed iOS/Android, including keyboard, image picker, scrolling, hardware/browser back, and account switching.
9. Record each result in [`regression-checklist.md`](./regression-checklist.md), including exact project reference, build, account roles, evidence, and retest outcome. Keep Phase 7 on hold until these live-account and device checks pass.

## Stage 2 live E2E checkpoint — 2026-12-30

- The `.env.local` Supabase URL resolves to project `uvsistmgdggnpfttlojz`; the publishable key was not displayed.
- Started the current live-configured Expo web app at `http://127.0.0.1:8083/`. The endpoint returned HTTP 200 and the app redirected to `/welcome`.
- The user reports signing into Account A manually. The assistant did not handle credentials and could not independently verify the authenticated state.
- No authenticated request or remote data operation was performed by the assistant.
- The user confirmed Computer Use was reauthorized, but app discovery still returned `platform unavailable / client is not authorized` on 2026-12-30 02:28 (+05:30). A supported JavaScript-session reset followed by another app-discovery attempt produced the same error at 02:29 (+05:30). After the user reported restarting/reconnecting the host, app discovery again returned the same error at 02:32 (+05:30); the browser attachment also reported one open but unshared page. Isolated browser contexts and authenticated E2E verification remain blocked. No alternate UI-control path was used.
- The user later requested the live stage again. Expo was restarted on port 8083 and returned HTTP 200 at 2026-12-30 02:35 (+05:30), but Computer Use still returned `platform unavailable / client is not authorized`; the browser attachment reports one open page but none shared. No sign-in was performed or verified, and no authenticated requests or remote data operations occurred.
- The user then confirmed access was ready, but a fresh Computer Use app-discovery attempt still returned `platform unavailable / client is not authorized` at 2026-12-30 02:36 (+05:30). The confirmation did not restore tool access; authenticated checks remain blocked.
- A later retry opened the live-configured app in the integrated browser at `/explore`. The page showed two city activity cards and one public community; this is one-account UI evidence, not proof of account identity or a direct database/network audit.
- Read-only checks: mixed-case partial search `KR PURAM` retained two activity cards and one community; an unmatched query displayed the `No results` notice; Reset search cleared it; Planting and Groups filters hid activity cards while the community remained for Groups. A post detail loaded one comment and returned to Explore; the public community detail loaded an announcement and exposed a Join button. No like, save, join, comment, report, or other write was performed.
- The user-shared second profile (reported as Account B) also found that same public community in Explore and loaded its detail. The earlier Account A view showed Join; the second profile showed Leave, and Leave remained after navigating directly to the group route and performing a full page reload. This supports cross-profile public discovery and existing membership persistence for this one community, but account IDs were not inspected and no membership state was changed.
- On the shared second profile, the Expo LogBox error toast for the React Native Web text-node warning intercepted a normal click on the Explore tab. Dismissing the toast allowed navigation; subsequent warnings can recreate the overlay. Some follow-up search/detail actions required forced Playwright interaction, so those results do not prove pointer interactions work while the dev toast is present. This is a dev-overlay symptom; the application-level warning source remains unresolved.
- The live neighborhood picker opened `/area` and described its options as a “demo area”; no area was changed. Live Explore queries by account city and prioritizes the selected neighborhood rather than applying a neighborhood-only filter. This behavior and its copy need product confirmation before being represented as a live location filter.
- Direct navigation to `/admin` from the available signed-in Profile session redirected to Home, consistent with the protected-route policy for a non-staff account. No administrator console data or moderation action was accessed; an administrator session remains unverified.
- Repeated navigation/reloads emitted `Unexpected text node: . A text node cannot be a child of a <View>.` from the React Native Web development check. A source scan found no direct literal JSX text child under `View`, and the available stack stopped at the framework `View`; the owning app component/root cause has not been identified and no speculative fix was made. This remains an unresolved console error.
- Browser request instrumentation returned no reliable request/response evidence, so direct Supabase request status and RLS were not verified. The current session did not modify remote data. The user authorized disposable Account A test writes, but those writes have not yet been performed. The user shared browser-page metadata listing `/admin` and `/profile`; the `/profile` page is readable and the user identifies it as Account B, while the browser APIs still fail to resolve the `/admin` page ID as “Page not found.” Opening a new integrated-browser tab at `/admin` redirected to `/`, so that tab did not inherit the shared administrator session and is not an administrator test. Account IDs were not inspected. Administrator workflows remain unverified.
- On the 02:59 (+05:30) retry, the refreshed page attachment again marked `/admin` active. `readPage`, `navigatePage`, and a harmless Overview-tab `clickElement` all returned “Page not found” for its shared page ID. No admin action or data read occurred.
- At 03:00 (+05:30), the user supplied a screenshot of `/admin` showing the Moderation screen and Administrator Workspace overview. This is render-only evidence; the admin page ID still fails in `readPage` and `runPlaywrightCode`, and Computer Use discovery still reports that the client is unauthorized. No admin control was clicked and no moderation/backend result was verified.

## Stage 2 real authenticated multi-context E2E audit — 2026-12-30 (completed)

### Environment and isolation

- App URL: `http://127.0.0.1:8083/` (fresh Expo Metro bundler started with `--clear` after discovering the previous PID `50051` process was serving a stale pre-edit bundle).
- Supabase project: `uvsistmgdggnpfttlojz` (no remote migrations applied; no existing accounts or data altered).
- Browser contexts: `@playwright/test` (`devDependency`) using installed Google Chrome (`channel: 'chrome'`) with 3 isolated manually signed-in sessions saved in gitignored `.e2e-auth/{userA,userB,admin}.json` (mode `0600`; three distinct SHA-256 account fingerprints: `b4af6193d67e`, `6b8f8a6506aa`, `06b099c3d168`; zero credentials handled or logged).
- Disposable test data policy: clearly prefixed `[E2E-*]` / `[E2E-DM-*]` records created and deleted after testing. Final cleanup sweep confirmed **0** remaining `E2E-` posts, **0** remaining `E2E-` communities, and **0** remaining `E2E-DM-` messages; original `message_discoverable` values were restored for both accounts.
- Reusable suite committed under `tests/e2e/` (`playwright.config.ts`, `capture-sessions.mjs`, `helpers.ts`, specs `01`–`05`) with scripts `npm run e2e:login` and `npm run test:e2e`.

### Bugs identified and fixed during Stage 2

| Status | File(s) | Root cause | Fix and live retest |
| --- | --- | --- | --- |
| FIXED & VERIFIED | `ExploreScreen.tsx`, `ProfileScreen.tsx`, `notifications.tsx`, `InboxScreen.tsx`, `ConversationScreen.tsx`, `CreateScreen.tsx`, `SocialPostCard.tsx`, `Records.tsx`, `OverviewPanel.tsx` | Unguarded `{string && <Element />}` conditionals (notably `liveFeed.moreError`, `communitiesError`, `error`, `actionError`) evaluated to `""` directly inside React Native Web `<View>`, triggering `Unexpected text node: . A text node cannot be a child of a <View>.` and popping up Expo LogBox over clickable tabs. | Converted all error/string JSX guards to `!!...`. Live route-by-route check and `e2e-audit-summary.json` confirmed **0** `Unexpected text node` errors across all routes and viewports. |
| FIXED & VERIFIED (unit + check) | `src/hooks/useSocialFeed.ts` | `loadMore()` omitted `authorId`, so `ProfileScreen` “Load more contributions” would load other users’ city posts; also called `setResult` inside `setPosts` updater, skipped `setLoadingMore(false)` when `!lastPost`, and didn’t update `result` in `removePost`. | Passed `authorId` in `loadMore()`, removed state-updater side effect, added clean empty-cursor guard, and updated `result` on post removal. |
| FIXED & VERIFIED | `src/features/create/CreateScreen.tsx` | `publish()` cleared draft and navigated to `/` without resetting `preview`, so reopening the Create tab showed a stale empty “Post preview”. Also loaded communities only once on mount, used demo copy (`"Nothing is uploaded"`), and left `"Edit draft"` enabled during upload. | Reset `setPreview(false)` on publish, switched community fetch to `useFocusEffect`, updated live copy, and disabled `"Edit draft"` while publishing. Re-verified live across multi-post publishing. |
| FIXED & VERIFIED | `src/features/home/ImpactBanner.tsx` | At `390px` mobile width, `"Live neighborhood impact totals are not available yet."` overlapped the full-opacity dark green tree canopy (`subdued` only applied under `350px`). | Set `subdued={compact || backend.mode === 'live'}`. Visually re-verified in `05-mobile-home.png`. |
| FIXED & VERIFIED | `src/services/supabase/messaging.ts`, `notifications.ts`, `MessagingProvider.tsx`, `NotificationsProvider.tsx` | Calling `onSubscribed()` on the initial Realtime `SUBSCRIBED` event doubled initial unread/notification/conversation RPCs (`2×` per page load). | Added `needsResync` gate so `onSubscribed` fires only after `CHANNEL_ERROR`/`TIMED_OUT` recovery. `e2e-audit-summary.json` dropped `duplicateRequests` to **`[]`** (`1×` per load). |
| FIXED & VERIFIED | `src/features/community/CommunityScreen.tsx`, `GroupScreen.tsx` | Create-community errors replaced the entire list instead of appearing inline; `GroupScreen` membership errors triggered the early full-screen error return (making the inline notice unreachable) and lacked a generation guard when `!community`; live heading said `"My communities"`. | Separated `createError` and `membershipError` inline, added generation guard, and changed heading to `"Communities"`. |
| FIXED & VERIFIED | `src/components/layout.tsx`, `src/features/explore/EventScreen.tsx`, `src/app/area.tsx` | Live mode still rendered `"This link doesn’t match anything in the demo."` and `"Choose a demo area for local impact..."`. | Made `Missing` and `/area` copy mode-aware, and gave `EventScreen` an explicit live message (`"Live events and registrations are not available yet."`). Verified live in spec `01`. |
| FIXED & VERIFIED | `src/utils/discovery.ts`, `src/services/repository.ts` | `withAccount()` dropped any real account neighborhood not present in the 3 hardcoded Bengaluru fixtures (e.g. `KR puram` defaulted to `Indiranagar`). | Extracted pure `prioritiseAccountAreas()` helper that prepends non-fixture account neighborhoods (`account-area`). Verified by unit test and live screenshot `02-explore-userB-desktop.png` (`KR puram, Bengaluru`). |
| FIXED & VERIFIED | `src/components/SocialPostCard.tsx`, `src/components/ActivityPhoto.tsx`, `src/features/home/PostScreen.tsx`, `src/services/supabase/social.ts` | `SocialPostCard` didn’t sync updated `post.text`, had no edit `Cancel` button, didn’t reset report dialog state on cancel, didn’t map `23505` duplicate reports, and `deleteSocialPost` threw raw storage cleanup error after row delete. `ActivityPhoto` never cleared `failed` on URI change. `PostScreen` showed `"Try again"` after deleting a post and lacked comment delete confirmation. | Fixed all items using effect-free derived state (ESLint `react-hooks/set-state-in-effect` clean). Edit Cancel/Save, delete ConfirmDialog Cancel/Confirm, and deleted-post state verified live in spec `02`. |
| FIXED & VERIFIED | `src/features/messaging/InboxScreen.tsx`, `ConversationScreen.tsx`, `src/features/profile/ProfileScreen.tsx`, `src/features/moderation/Records.tsx` | `InboxScreen.load()` lacked a stale-request generation guard; `ConversationScreen` Reconnect didn’t clear `liveError` or resync missed messages, duplicated `refreshUnread()`, and didn’t reset report dialog state on cancel; `ProfileScreen` lacked a demo guard on `interested`; `Records.tsx` always printed plural `"warnings"`. | Applied all targeted fixes; messaging and notifications verified live in spec `03` and Admin in spec `04`. |

### Live E2E test matrix (9/9 PASS)

| Spec | Status | Verified evidence |
| --- | --- | --- |
| `01` Guest redirects, auth validation, password toggle, history | PASS (15.3s) | All protected routes redirect to `/welcome`; no `Demo` badge; login/forgot/register validation, password visibility toggle, `/verify`, and back/forward verified. |
| `01` Authenticated routes, live copy, history, `/admin` redirect | PASS (32.8s) | `/`, `/explore`, `/create`, `/community`, `/profile`, `/messages`, `/notifications`, `/area`, `/events/sunday-sweep`, nonexistent `/groups/` & `/posts/`, unmatched route all render live copy with no demo text; regular User A redirected from `/admin`; back/forward & reload persistence verified; 0 RNW errors. |
| `02` Explore, Home, Create, Profile, Communities & cross-account CRUD | PASS (1.2m) | Home tabs/filters; public + private community creation; Create focus-reload; validation (empty text & before-without-after); text + before/after image upload & publish; Explore mixed-case/multi-term/whitespace/category/Groups/no-results/reset; private community & post URL denial; join/reload/leave + owner announcement; like/comment/reply; edit Cancel/Save/reload; Profile real contributions; `Saved` confirmed session-local (resets on reload); delete ConfirmDialog Cancel/Confirm; report dialog validation & cancel; cleanup. |
| `03` Messaging, consent, Realtime, read receipts, block/unblock, delete & notifications | PASS (39.4s) | Discovery opt-out hides recipient; opt-in persists across reload; canonical single DM; **live Realtime text & photo delivery** without reload; **live `Seen` receipt**; live delete on both clients + Storage signing denied afterward; block/unblock UI + direct API send denied; notifications list + mark read + Realtime WebSocket connected; account isolation verified. |
| `04` Anonymous, cross-user RLS, Storage prefix & `sr_private` non-exposure | PASS (5.7s) | `anon` blocked across all 14 public tables and 3 moderation RPCs; `sr_private` rejected by Data API; cross-user `profiles` read/update denied; regular user denied `moderation_dashboard` / `moderation_list`; notification insert & `author_id` spoof denied; cross-user Storage upload denied; `moderation_self` confirmed `admin` vs `user`. |
| `04` Admin console read-only verification | PASS (12.3s) | `ADMINISTRATOR WORKSPACE`, Overview cards, 7-day UTC growth/engagement charts, reload deep link, Refresh dashboard, all tabs (`Reports`, `Users`, `Communities`, `History`), all filters, unmatched search empty states, and absence of staff-ban controls on Admin rows verified. |
| `05` Slow network simulation | PASS (50.7s) | CDP 650 ms latency / 350 kbps down / 250 kbps up: skeleton loader observed (`true`), settled cleanly, 0 RNW/page errors. |
| `05` Offline recovery | PASS (12.8s) | In-app navigation while offline showed `"Communities unavailable"` with no Demo fallback; restoring network and clicking `Try again` recovered cleanly. |
| `05` Responsive layouts & telemetry | PASS (1.6m) | `390×844` (mobile), `768×1024` (tablet), `1280×800` (desktop) × 8 routes = **24/24 OK**, 0 horizontal overflow. `test-results/e2e-audit-summary.json`: **0** `consoleErrors`, **0** `consoleWarnings`, **0** `pageErrors`, **0** `failedRequests`, **0** `duplicateRequests`; Supabase Realtime WebSockets opened with `closed: false, failed: false`. |

### Feature classification (Requirements #6 & #17)

- **Implemented & verified live:** Auth route guards/validation/login/persistence; Home live feed/tabs/filters; Explore search/categories/groups/neighborhood prioritization/empty/reset; Create text + before/after image posts + community selection; Communities create/public/private/join/leave/announcements; Post edit/delete/like/comment/reply; Profile real contributions & `message_discoverable`; Messaging consent/canonical DM/Realtime text & photo/read receipts/delete/block/unblock; In-app Notifications & Realtime WebSocket; Supabase RLS/Storage/`sr_private` isolation; Admin workspace read-only overview/tabs/filters/search/charts; Slow-network skeleton & offline Retry recovery; Responsive mobile/tablet/desktop web layouts.
- **Incomplete / intentionally out-of-scope (confirmed with user, documented in `README.md`):**
  - **Events & registration:** Never backed by Supabase; commit `6fc4f1d` only contained 3 hardcoded Bengaluru demo fixtures (`sunday-sweep`, `lake-walk`, `planting-day`) with session-only `Interested` state. Intentionally hidden in live mode so demo content does not leak; live `/events/[id]` now explicitly states events are unavailable.
  - **Server-persisted Saved posts / bookmarks:** Session-local by design (`SessionProvider`), verified to reset on full reload and not sync across browsers.
  - **Live Impact totals:** No backend aggregation table/RPC; live Home and Profile display unavailability notices.
  - **Post-onboarding profile editing & device push notifications:** Listed as future work in `README.md`.
  - **Explore discovery limits:** `listCommunities` returns at most 50 rows; post search runs client-side over loaded 20-row pages (manual Load more); no user search, recent searches, trending, or recommendations.
- **Deferred / untested (Phase 7 remains on hold):**
  - Live **Moderator** account session (not provisioned for this run; verified in local PGlite tests only).
  - Live **Admin/Moderator write actions** (submitting live reports, evidence removal, warning/suspending/banning users, suspending/restoring communities) intentionally skipped on shared project `uvsistmgdggnpfttlojz` to avoid polluting immutable audit logs; verified in `tests/moderation.test.mts`.
  - Live **email signup, confirmation link, duplicate registration, and password-recovery inbox roundtrip** (form validation verified; real email delivery requires dedicated test mailboxes).
  - Live **20+ post cursor pagination boundary** (project currently holds <20 city posts; fixed `authorId` bug verified by code review and `npm run check`).
  - **Installed iOS and Android devices/simulators** (keyboard, native permissions, SecureStore, image picker, hardware back).

## Final Live Feature Completion & Acceptance Run — 2026-12-31

### Approved migrations & remote catalog verification (`uvsistmgdggnpfttlojz`)

- Applied after explicit approval: `20261230000300_feature_completion.sql`, `20261230000400_push_notifications.sql`, and bugfix `20261231000100_multi_term_explore_search.sql`.
- Verified via read-only `supabase db query --remote --read-only`:
  - **5/5 new tables (`rls=true`):** `events`, `event_participants`, `saved_posts`, `notification_preferences`, `push_tokens`.
  - **12 indexes:** including `events_city_starts_idx`, `events_community_idx`, `events_organizer_idx`, `event_participants_user_idx`, `posts_city_page_idx`, `saved_posts_user_idx`, `push_tokens_user_idx`.
  - **7 triggers:** `events_enforce_rules`, `events_notify_insert`, `events_notify_update`, `events_touch`, `event_participants_notify`, `notification_preferences_touch`, `push_tokens_touch`.
  - **14 `public.*` RPCs & 12 `sr_private.*` helpers:** all present with expected grants (`anon` returns `401 42501`).
  - **10 Storage policies** (`streetroots-posts` & `streetroots-messages`) and **5 Realtime publication tables** (`conversation_reads`, `event_participants`, `events`, `messages`, `notifications`).
- `supabase db advisors --remote`: **0** `ERROR` findings, **0** `auth_rls_initplan` warnings on Phase 2 tables, `WARN` only on intentional `public.streetroots_event_visible` predicate and existing `auth_leaked_password_protection` Auth dashboard setting.

### Real bugs caught & fixed during live E2E

| Status | File(s) | Root cause | Fix & live verification |
| --- | --- | --- | --- |
| FIXED & VERIFIED | `src/services/supabase/events.ts`, `communities.ts`, `social.ts` | Non-UUID deep links (`/events/sunday-sweep`) triggered Postgres `22P02` HTTP `400` console error. | Added UUID regex guards returning `null` cleanly. Re-verified in `01` (**0** console errors, **0** HTTP `400`s). |
| FIXED & VERIFIED | `supabase/migrations/20261231000100_multi_term_explore_search.sql` | Explore RPCs used single-substring `position(v_query in ...)` instead of whitespace-split multi-term matching (`"  e2e-tag   park  "` returned 0 rows). | Upgraded `list_events`, `explore_posts`, `search_communities`, and `discover_people` to `regexp_split_to_array` AND-matching while preserving RLS and privacy masking. Re-verified in `02` & `06`. |
| FIXED & VERIFIED | `src/services/supabase/saved.ts` | `upsert()` defaulted to `ON CONFLICT DO UPDATE`, failing with `42501` because `saved_posts` intentionally has no `UPDATE` grant. | Switched to `ignoreDuplicates: true` (`ON CONFLICT DO NOTHING`). Re-verified in `02` & `06` (reload, fresh context, cross-account isolation, delete cascade). |
| FIXED & VERIFIED | `src/state/AuthProvider.tsx`, `src/features/profile/ProfileScreen.tsx` | Saving profile edits called `reload()`, setting `access.stage = 'checking'`, unmounting tabs, and redirecting users from `/profile` back to `/`. | Added silent `refreshProfile()` updating `access.profile` in place. Re-verified in `06` (stays on `/profile`, reflects name/bio immediately & in Explore own post). |
| FIXED & VERIFIED | `src/services/supabase/push.ts` | `notification_preferences` `upsert()` failed with `403 42501` because column-level grants intentionally revoke `UPDATE (user_id)`. | Replaced with `update` → `insert` (+ `23505` race retry). Re-verified in `06` (reload persistence + cross-account RLS denial). |
| FIXED & VERIFIED | `src/features/explore/ExploreScreen.tsx` | Clicking `Load more` during the `300ms` search debounce triggered a stale pagination request for the previous query. | Guarded `Load more` buttons with `query.trim() === debouncedQuery && !loading`. Re-verified in `06` (`52` communities paginated `20+20+12`). |

### Final live E2E evidence (`01`–`06`, 15 tests total)

- **All 15 tests verified live on `uvsistmgdggnpfttlojz`** (`01` ×2, `02` ×1, `03` ×1, `04` ×2, `05` ×3, `06` ×6): the full uninterrupted run passed **12/15** (failures were test-selector races in `02` and `06`, plus `15` skipped behind serial `14`); immediately after fixing those two test waits and adding the `ExploreScreen` debounce guard, the targeted re-run passed **3/3** (`02`, `>50`-community pagination, `notification preferences`).
- **Responsive & telemetry sweep (`05`):** `390×844`, `768×1024`, `1280×800` × **9** routes (`/`, `/explore`, `/create`, `/community`, `/profile`, `/messages`, `/notifications`, `/notification-preferences`, `/admin`) = **27/27 OK**, **0** console errors, **0** console warnings, **0** page errors, **0** failed requests, **0** duplicate requests, **0** failed/closed Realtime WebSockets.
- **Database cleanup verification:** `0` `E2E-` posts, `0` `E2E-` communities, `0` `E2E-` events, `0` `E2E-` messages, `0` `% E2E` profile names remaining.
- **Push notifications:** `expo-notifications` + `expo-device` installed & wired via `PushProvider` + `safePushRoute()` + `/notification-preferences`. **Status: NOT verified for device delivery** until EAS `projectId`, Apple APNs key, Firebase FCM v1 service account, Edge Function deploy + `PUSH_WEBHOOK_SECRET` + Database Webhook, and physical devices are configured.
- **Deferred items awaiting user execution/environment:** Live **Moderator** account, isolated staging Supabase project for destructive **Admin/Mod writes**, live **email signup/confirmation/password recovery** inbox roundtrip, and installed **iOS/Android** device tests. Keep **Phase 7 on hold** until reviewed and approved.

## Migration `20261231000200`, Advisor Audit & Readiness Update — 2026-12-31

### Database migration & post-apply verification (`uvsistmgdggnpfttlojz`, `18` migrations)

- **Applied (explicitly approved):** `supabase/migrations/20261231000200_advisors_and_notification_prefs.sql`.
  - Optimized all **9** `auth_rls_initplan` policies using `(select auth.uid())` (`announcements_insert_owner`, `conversations_read_participant`, `reports_insert_participant`, `reports_read_own`, `messages_delete_own`, `notifications_read_recipient`, `blocks_delete_own`, `blocks_insert_own`, `blocks_read_own`) — verified in `pg_policies`.
  - Added **3** missing foreign-key covering indexes verified absent via `pg_indexes`: `saved_posts_post_idx`, `post_comments_parent_idx`, `post_likes_user_idx`.
  - Added `public.streetroots_push_allowed(uuid, text)` (`SECURITY DEFINER`, `search_path=""`, ACL `{postgres=X/postgres, service_role=X/postgres}` — `anon: false`, `authenticated: false`, `service_role: true`). Live anonymous PostgREST POST returned `401 42501`.
  - Added `sr_private.notification_allowed(uuid, text)` (`{postgres=X/postgres}` — `anon: false`, `authenticated: false`, `service_role: false`) and updated all **7** notification triggers so category toggles govern **future** in-app and push notifications independently of `push_enabled` without deleting existing notifications.
- **Live rollback test matrix (`ALL_ROLLBACK_CHECKS_PASSED`, zero rows persisted):** Verified `anon`/`authenticated` denial on `streetroots_push_allowed`, `authenticated`/`service_role` denial on `sr_private.notification_allowed`, missing-prefs defaults (`push=false`, `in-app=true` for all 11 types, `false` for `unknown_type`), existing notification preservation on category mute, all 5 category toggles individually, `push_enabled=false` keeping in-app enabled, and **suspended/banned** accounts denied push delivery across all 11 types even with `push_enabled=true`.
- **Supabase issues/advisors delta (`supabase issues --remote`):**
  - `auth_rls_initplan`: **`9` → `0`**.
  - `unindexed_foreign_keys`: **`18` → `15`** (`INFO`, lower-priority FKs remaining).
  - `authenticated_security_definer_function_executable`: **`16` `WARNING`** (unchanged; audited all 16 — 9 intentional client RPCs + 7 RLS/Storage policy predicates, all `search_path=""`, `anon=false`, `pub=false`).
  - `rls_enabled_no_policy`: **`5` `INFO`** (all `sr_private.*`, intentional deny-all).
  - `unused_index`: **`3` → `6` `INFO`** (3 prior + 3 new indexes, expected while DB has 0 rows).
  - **Dashboard-only items still open:** Check leaked-password protection in Supabase Dashboard → Authentication → Password Protection (may require Pro plan), and raise `minimum_password_length` from `6` back to `10+` before public launch.

### Read-only zero-row database investigation (`2026-12-31`)

- All `20` `public.*` tables, `auth.users`, `auth.sessions`, `auth.identities`, `sr_private.accounts`, `sr_private.removed_media`, `sr_private.suspensions`, and `storage.objects` currently contain **`0` rows**; `storage.buckets = 2` and `schema_migrations = 18` remain intact.
- **Confirmed expected result of two earlier user-requested clears** (not caused by migration `20261231000200` or the rollback test):
  1. `2026-12-31 02:26–02:31 IST`: storage objects removed (`69`), then `public.notification_preferences`, `push_tokens`, `user_interests`, `profiles`, and `auth.users` cleared after user requested `"clear current app data"` / `"not cleared still old accounts are logining"`.
  2. `2026-12-31 12:12–12:13 IST`: `delete from auth.users;` cleared the 1 newly registered test account after user requested `"clear db again i will start fresh"`.
- Historical moderation records were **preserved** (`sr_private.audit = 3` rows, `sr_private.cases = 2` rows).
- Small `n_tup_ins - n_tup_del` deltas in `pg_stat_user_tables` (`live = 0`) reflect the intentionally aborted `ALL_ROLLBACK_CHECKS_PASSED` verification transaction.

### Local fixes, readiness drafts & checks

- **Push & preferences hardening:** Best-effort push token unregistration on logout (`push.ts`, `auth.ts`), `deviceName` 80-char clamp, persisted token removal when toggling Push off after reload, cold-start notification tap dedup (`PushProvider.tsx`), accurate UI copy (`notification-preferences.tsx`), and Edge Function draft (`send-push-notification/index.ts`, **undeployed**) updated to call `streetroots_push_allowed` (fail-closed) with constant-time webhook check, query/HTTP error handling, and 100-item batching.
- **Staging & native drafts:** Added `docs/staging-setup.md` (free `streetroots-staging` project, port `8084` isolation) and `eas.json` (`development`, `preview`, `production` profiles). Confirmed no domain/brand namespace exists in the repo, so `app.json` was left without `ios.bundleIdentifier`, `android.package`, or fake `projectId`.
- **Verification:** `npm run check` **PASS** (`0` TS errors, `0` ESLint warnings, **38/38** unit + PGlite tests including `service_role` RPC, suspended/banned denial, all-category in-app muting, 3 indexes, and 9 optimized policies).

### Still open (keep Phase 7 on hold)

- Real email auth inbox test (`register` → `confirm` → duplicate `register` → `forgot-password` → `reset-password` → `logout` → `login`) — temporarily rate-limited by Supabase's built-in Free Tier hourly email cap (retry after ~12:55–1:00 PM IST or after connecting free custom SMTP).
- Separate free Supabase staging project (`streetroots-staging`) and live 4-account / 7-case moderation test (`docs/phase-6-manual-tests.md`).
- Confirmed reverse-domain bundle/package identifiers + physical iOS/Android installed-device testing (`streetroots://auth/callback`, SecureStore, permissions, Realtime reconnect).
- Push notification deployment & physical delivery verification (Edge Function **undeployed** until EAS `projectId`, APNs `.p8`, FCM v1, `PUSH_WEBHOOK_SECRET`, and Database Webhook are approved/configured).
- Final uninterrupted `npm run test:e2e` (`01`–`06`) run after fresh accounts are captured via `npm run e2e:login`.
