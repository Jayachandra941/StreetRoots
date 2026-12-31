# StreetRoots

StreetRoots is a neighbourhood environmental activity app for iOS, Android and web. The five-tab app now supports Supabase accounts, city feeds, community interactions, private one-to-one messaging and persisted in-app notifications. Demo mode continues to use clearly marked sample content.

[Welcome screen](docs/welcome.png) · [Home screen](docs/home.png) · [Sample image credits and prompts](docs/imagery.md)

Phase 6 adds **Profile → Moderation** for authorized staff and item-specific reporting for signed-in users. See the [moderation guide and security review](docs/moderation.md) for role provisioning, analytics definitions, limitations and the three-role acceptance checklist.

## Start the app

Use Node 24.3 or later in the 24.x line and npm. The development checks used Node 24.18.0. From the repository root, run

```sh
npm ci
npm start
```

| Command | What it opens |
| --- | --- |
| `npm run web` | The browser preview |
| `npm run ios` | An iOS simulator with Xcode and a simulator runtime installed |
| `npm run android` | An available emulator or connected Android device with Android SDK tooling |
| `npm start -- --clear` | Metro with a clean cache, useful after changing environment variables or bundler settings |

With both environment variables absent or blank, StreetRoots opens Home in **Demo** mode. Go to **Profile → Account setup** to preview the welcome, login, registration, verification and recovery request forms. Choose **Preview onboarding** to try the full profile wizard. Use sample details. Demo mode never calls Supabase, saves a profile or claims to send email. The actual password-change screen requires a recovery session.

A compatible Expo Go client can preview the app. Use the web preview or a native build that registers the `streetroots` scheme for email callbacks. Expo Go does not register this app’s custom scheme.

## Configure Supabase

### 1. Set up a project

Create a new Supabase project for StreetRoots or use a dedicated development project. Keep the Data API enabled for the `public` schema. In **Authentication**, enable email/password signup and **Confirm email**, disable anonymous sign-ins and set the minimum password length to 6 for local testing (Supabase enforces a floor of 6; raise back to 10+ before public launch). Set up a mail provider for delivery beyond the project’s test recipients.

Under **Authentication → URL Configuration**, set the Site URL to your web app’s origin. Add the exact redirect URLs for the environments you use.

| Environment | Allowed redirect |
| --- | --- |
| Local web with Metro on port 8081 | `http://localhost:8081/auth/callback` |
| Deployed web | `https://YOUR-WEB-HOST/auth/callback` |
| Installed iOS / Android build | `streetroots://auth/callback` |

Use a separate development project for localhost. Match the exact hostname and port you open in the browser. Serve the deployed web app over HTTPS and rewrite incoming app routes, including `/auth/callback`, to `index.html`. Leave the confirmation and recovery email templates using Supabase’s `{{ .ConfirmationURL }}` link. The app supplies the redirect for each request. See [Supabase redirect settings](https://supabase.com/docs/guides/auth/redirect-urls) and [email templates](https://supabase.com/docs/guides/auth/auth-email-templates).

### 2. Apply the database migrations

The repository includes `supabase/config.jsonc` for CLI 3.8.0. It is a local development configuration. Hosted Auth settings must be configured in the dashboard. There is no need to run `supabase init` again.

From the project root, replace `YOUR_PROJECT_REF` with the hosted project reference. Log in to the CLI interactively and use its prompts for database credentials.

```sh
npx --yes supabase@3.8.0 login
npx --yes supabase@3.8.0 link YOUR_PROJECT_REF
npx --yes supabase@3.8.0 db push --remote --dry-run --skip-vault
```

Check that the target and pending migrations are correct. Then apply them in order.

```sh
npx --yes supabase@3.8.0 db push --remote --skip-vault
```

- [20261229000100_accounts.sql](supabase/migrations/20261229000100_accounts.sql) creates the four tables, constraints, timestamps, indexes, grants and row-level policies.
- [20261229000200_complete_onboarding.sql](supabase/migrations/20261229000200_complete_onboarding.sql) creates the transactional profile and interest save operation.
- [20261229000300_secure_communities.sql](supabase/migrations/20261229000300_secure_communities.sql) restricts private community discovery to owners and members and removes mutually recursive RLS policy paths.
- [20261229000400_normalise_community_cities.sql](supabase/migrations/20261229000400_normalise_community_cities.sql) canonicalizes `Bangalore` and `Bengaluru` city variants for profiles and communities and applies the same rule to future inserts and updates.
- [20261229000500_social_feed.sql](supabase/migrations/20261229000500_social_feed.sql) adds owner-controlled posts, likes, comments, replies, reports, private community visibility and private post image storage policies.
- [20261229000600_allow_post_ids.sql](supabase/migrations/20261229000600_allow_post_ids.sql) grants authenticated users insert permission for client-generated post IDs; the post ownership trigger continues to bind inserted posts to the authenticated user.
- [20261229000700_post_insert_privilege.sql](supabase/migrations/20261229000700_post_insert_privilege.sql) grants the table-level INSERT privilege required by PostgREST and enforces the authenticated author in the INSERT RLS policy.
- [20261229000800_post_before_after_images.sql](supabase/migrations/20261229000800_post_before_after_images.sql) stores secure before/after image paths for posts and extends the private Storage read policy to both images.
- [20261229000900_enforce_community_post_membership.sql](supabase/migrations/20261229000900_enforce_community_post_membership.sql) restricts private-community post creation and reassignment to community owners and members.
- [20261229001000_messaging_notifications.sql](supabase/migrations/20261229001000_messaging_notifications.sql) adds participant-only direct conversations, block-aware message policies, private message attachments, read receipts, reports, owner-authored community announcements, trigger-generated notifications and Realtime publication.
- [20261229001100_message_discovery_consent.sql](supabase/migrations/20261229001100_message_discovery_consent.sql) adds an opt-in message-discovery preference and limits recipient search to users who have enabled it; existing conversations remain available when a user opts out.
- [20261229001200_validate_comment_replies.sql](supabase/migrations/20261229001200_validate_comment_replies.sql) requires reply comments to reference a parent on the same post and prevents mismatched reply notifications.
- [20261230000100_moderation_controls.sql](supabase/migrations/20261230000100_moderation_controls.sql) adds private moderation state, report capture, account and community restrictions and guarded messaging operations.
- [20261230000200_moderation_console.sql](supabase/migrations/20261230000200_moderation_console.sql) adds the staff dashboard, directories, evidence review, audited decisions and media restrictions.
- [20261230000300_feature_completion.sql](supabase/migrations/20261230000300_feature_completion.sql) *(pending remote push approval)* adds real events and participation with atomic capacity checks and notifications, persisted `saved_posts`, `update_profile`, DB-derived `streetroots_impact_stats`/`streetroots_community_stats`, server-backed Explore RPCs (`streetroots_get_event`, `streetroots_list_events`, `streetroots_explore_posts` with privacy-safe author masking, `streetroots_search_communities`, `streetroots_discover_people`), and Realtime publication for events.
- [20261230000400_push_notifications.sql](supabase/migrations/20261230000400_push_notifications.sql) adds `notification_preferences`, format-validated owner-only `push_tokens`, and token registration RPCs. Native delivery also requires `supabase/functions/send-push-notification/index.ts`, EAS `projectId`, APNs (iOS), FCM v1 (Android), `PUSH_WEBHOOK_SECRET`, and a Database Webhook on `public.notifications` INSERT.
- [20261231000100_multi_term_explore_search.sql](supabase/migrations/20261231000100_multi_term_explore_search.sql) upgrades Explore RPCs to whitespace-split multi-term matching while preserving RLS and author privacy masking.

Use a new numbered migration for future changes. Keep migrations in source control. Review the target and pending changes before any hosted push, and obtain explicit approval before applying new remote migrations. Verify the selected environment with a second dry run. The [Supabase migration guide](https://supabase.com/docs/guides/deployment/database-migrations) explains how the CLI tracks applied versions.

For a local Supabase stack instead, start Docker, run `npx --yes supabase@3.8.0 start` and use the local API URL and **publishable** key printed by the CLI. Startup applies the migrations. The local configuration expects Metro at `http://localhost:8081`. Open the local mail viewer reported by the CLI for development emails. Loopback URLs refer to the current device. Use the hosted HTTPS project for a physical phone.

### 3. Configure the app

Copy the example file once. Keep any existing local settings.

```sh
cp -n .env.example .env.local
```

Set these values in the ignored `.env.local` using the project’s Connect dialog or API settings.

```dotenv
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_WITH_PUBLIC_KEY
```

Use a modern publishable key. Public Expo settings are included in the app bundle. Never put a service-role key, database password, access token, signing secret or other privileged value in the client or its environment. Partial configuration, non-publishable keys and insecure remote URLs show a setup error. A connection failure never opens the demo automatically.

Restart with `npm start -- --clear`. Web exports and installed release builds must be rebuilt after changing build-time values. For native callbacks, configure your own Android package and iOS bundle identifier, then build with the appropriate native toolchain using `npx expo run:android` or `npx expo run:ios`. Rebuild after changing native plugins or the app scheme.

## How authentication works

1. **Restore** — The auth provider subscribes to Supabase Auth, checks a restored identity with `getUser()` and fetches only that user’s profile and interests. A failed request offers retry and logout. Route guards keep the tabs and detail pages closed during checks.
2. **Sign up or log in** — Registration, password login, email verification, resend and forgot-password forms include validation, progress states and safe error text. New passwords are confirmed twice and the app checks for 6–128 characters (10+ recommended before public launch).
3. **Follow an email link** — The callback exchanges a one-time authorization code using [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow). Open the latest email in the same browser profile or app installation that requested it. The code depends on a locally held verifier. A pasted session token or a URL claiming to be a recovery link does not grant access.
4. **Recover a password** — A recovery event from the SDK permits the reset screen. The app remembers the recovery state across reloads until password update or logout. An expired or invalid link offers a way back to request a fresh one.
5. **Onboard** — Enter a full name and a unique, lowercase username, optionally add a picture and bio, type a state, city and neighbourhood, then choose one or more interests. Username conflicts return to the first step with the other inputs retained. A successful database reload confirms completion before showing the tabs.
6. **Log out** — Use **Profile → Log out**. Logout targets the current Supabase session. Changing accounts resets local reactions, follows, saved posts and drafts.

## Privacy and access controls

- Native sessions and PKCE verifiers use [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/) with small entries and a manifest switch for larger values. Platform keychain behaviour varies. Explicitly log out on shared devices. Browser sessions use origin-scoped local storage, which is accessible to scripts on that origin. Use trusted scripts, HTTPS and a restrictive content security policy for deployment.
- [Expo Router guards](https://docs.expo.dev/router/advanced/protected/) control screens. Database grants and [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) enforce data access independently. Anonymous clients receive no table or onboarding function access.
- Profiles and interests are owner-only. The onboarding function runs as the caller, checks the expected account ID and writes both sets of records atomically. PostgreSQL enforces canonical username uniqueness and limits field sizes. Completion requires the profile timestamp and at least one interest.
- Signed-in users can discover and create communities in their account city, and can join open communities as themselves. Only the owner can edit or delete a community. Ownership cannot be reassigned by the client. Members can leave; owners may see and remove memberships for their groups. Membership never grants management rights.
- Direct conversations use a canonical unique user pair. Only participants can browse a conversation. Reporting a person shares the reason alone. Flagging an individual incoming message allows authorized reviewers to open that message and attached image through a logged evidence request while the case is pending. Blocking either way prevents sending.
- Recipient search returns only users who explicitly enabled **Profile → Message discovery**. The preference is off by default, can be changed only by the profile owner, and exposes only the display fields needed to start a conversation. Opting out does not remove existing conversations.
- Message photos are stored in a private bucket under a conversation-and-sender path. Storage policies require conversation participation and block-aware write permission. Signed URLs are short-lived. Database triggers—not client inserts—create likes, comments, reply, message and community notifications.
- Notification rows are recipient-only, cannot be created or edited by clients, and include only the display fields needed by the recipient UI. Private community announcements remain visible only to owners and authorized members.
- Location is manual. The app requests no location permission and stores no coordinates or street address fields. Enter area names only. Profile fields and pictures are private and never copied into the social fixtures. The optional profile photo is re-encoded as a small JPEG thumbnail, capped at 180,000 Base64 characters and saved with the owner’s row. No public bucket is required.

## Demo mode and live accounts

| Surface | Demo mode | Signed-in account |
| --- | --- |
| Home | Sample city feed, local reactions and bookmarks | City-based Supabase feed, likes, persisted bookmarks, factual area activity counts and post navigation |
| Explore | Search sample activities, groups and events | Server-backed search, sorting (`Recent`/`Relevant`/`Trending`), `My interests`, privacy-safe people discovery, pagination, and real events *(pending migration push)* |
| Create | Preview a local draft | Publish city or community posts with private image uploads |
| Community | Sample groups and conversation | Real community stats, membership, community events, posts and owner announcements |
| Messages | No sending; demo sample content remains elsewhere in the app | Private one-to-one text/image messages, receipts, search, pagination, blocking and reporting |
| Notifications | Sample event reminders | Persisted activity, messaging, community and event notifications, unread state, deep links and `/notification-preferences` |
| Profile | Demo persona and session state | Private account profile, profile editing, factual personal impact metrics, joined/organized events and interests |
| Moderation | Unavailable | Live analytics and review tools for active staff only |

Demo mode continues to use Bengaluru sample records, including groups and neighbourhood totals. In live mode, demo fixtures and fabricated environmental measurements never appear; drafts remain local to the session while posts, bookmarks, events, profiles, messages, memberships, preferences and notifications persist in Supabase once migrations `20261230000300` and `20261230000400` are applied. Native remote push delivery still requires Expo/APNs/FCM credentials and deploying `supabase/functions/send-push-notification`.

## Project structure

Expo SDK 58, React Native 0.88, React 19, strict TypeScript, Expo Router, NativeWind 4, Tailwind CSS 3 and Supabase JS 2 power the app.

| Path | Responsibility |
| --- | --- |
| `src/app/` | Root guards, auth callback, account routes, original tabs and detail routes |
| `src/features/auth/`, `src/features/onboarding/` | Shared account form controls, validation, account flows, wizard and photo preparation |
| `src/features/{home,explore,create,community,profile}/` | Existing social and profile features |
| `src/components/`, `src/theme/tokens.json` | Reusable controls, layouts, imagery, spacing and brand tokens |
| `src/state/`, `src/hooks/` | Account state, route decisions, account-scoped temporary state and data loading |
| `src/features/messaging/` | Authenticated inbox and direct conversation screens |
| `src/features/moderation/`, `src/services/supabase/moderation.ts`, `src/types/moderation.ts` | Staff screens, reporting, database operations and typed responses |
| `src/services/supabase/` | Typed client, auth, storage, profiles, communities, messaging and notification operations |
| `src/state/NotificationsProvider.tsx`, `src/state/MessagingProvider.tsx` | Account-scoped unread state and cleaned-up Realtime subscriptions |
| `src/services/repository.ts`, `src/services/mock/` | Social data boundary, profile mapping and fixtures |
| `src/config/`, `src/types/`, `src/utils/` | Public settings, database and app models, search and comparison helpers |
| `supabase/`, `tests/` | Local backend settings, SQL migrations and repeatable tests |
| `assets/`, `docs/` | Brand assets, demo imagery and previews |

## Verification and release checklist

Start Expo once after installing to generate route types under `.expo/types`. Run the following commands from the project root.

```sh
npm run check
npx expo install --check
npx --yes expo-doctor
npx expo export --platform all
```

The first command runs strict TypeScript, ESLint and Node tests. Tests cover validation, route decisions, callback parsing, secure storage chunking, onboarding, notification routing and database policies. The migration test uses embedded PostgreSQL through PGlite with temporary authenticated identities and a local Storage-policy stand-in. It exercises the actual migrations for community/post boundaries, duplicate membership/conversation prevention, message privacy, blocks, reports, read state, private attachments, announcement access and notification spoofing.

Phase 6 tests use PostgreSQL roles with separate local identities. Hosted schema checks and device-level acceptance testing are separate steps. Before release, run the [moderation checklist](docs/moderation.md#manual-acceptance-tests) and verify the following on a dedicated staging project.

- Register two separate accounts with real confirmation emails. Open each link in its originating client. Check expiry, resend, password reset, app restart and logout.
- Confirm a duplicate username fails without partially saving the second profile. Verify each account sees only its own profile and interests. Check owner-only changes and open versus closed memberships through the authenticated Data API.
- After reviewing and approving the pending migrations on a dedicated staging project, sign in as two separate onboarded users. Start a conversation from Account A, send text and a photo, and verify Account B receives it without refreshing. Check unread count, read receipt, older-message pagination, conversation search, logout/login persistence and live updates after reopening the inbox.
- Have Account B opt in to **Profile → Message discovery** and verify Account A can find them. Turn it off again and verify new searches no longer return Account B while their existing conversation remains available. Check that Account A cannot change Account B’s setting.
- From Account A, report and block Account B. Confirm Account B cannot send new messages. Unblock, then verify both accounts can resume messaging. Delete a sent message and confirm it disappears on both clients and its private image is no longer available.
- Optional isolation check with a third account: create an Account A–C conversation and verify Account B cannot list or open it or download its private attachment.
- Create a private community announcement as its owner. Confirm a member receives a notification and can open the community, while a non-member cannot read the announcement or receive its notification. Check notification read-one/read-all, post likes/comments, direct-message notifications and community join/leave notifications.
- Exercise installed Android and iOS deep links on cold and warm starts, native secure storage, keyboard and screen reader behaviour, photo permission denial and sign-out. Expo export checks bundling and produces no signed installer.

Remaining external setup includes native push credentials/deployment (APNs, FCM v1, EAS `projectId`, `supabase/functions/send-push-notification`), media moderation, dedicated staging testing for destructive moderation actions, and installed iOS/Android device verification.
