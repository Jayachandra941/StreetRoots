# StreetRoots

StreetRoots is a neighbourhood environmental activity app for iOS, Android and web. Phase 2 adds Supabase accounts and private profiles to the existing five-tab app. Social activity is still a clearly marked demo.

[Welcome screen](docs/welcome.png) · [Home screen](docs/home.png) · [Sample image credits and prompts](docs/imagery.md)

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

Create a new Supabase project for StreetRoots or use a dedicated development project. Keep the Data API enabled for the `public` schema. In **Authentication**, enable email/password signup and **Confirm email**, disable anonymous sign-ins and set the minimum password length to 10 or higher. Set up a mail provider for delivery beyond the project’s test recipients.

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

Use a new numbered migration for future changes. Keep migrations in source control. The [Supabase migration guide](https://supabase.com/docs/guides/deployment/database-migrations) explains how the CLI tracks applied versions.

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
2. **Sign up or log in** — Registration, password login, email verification, resend and forgot-password forms include validation, progress states and safe error text. New passwords are confirmed twice and the app checks for 10–128 characters.
3. **Follow an email link** — The callback exchanges a one-time authorization code using [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow). Open the latest email in the same browser profile or app installation that requested it. The code depends on a locally held verifier. A pasted session token or a URL claiming to be a recovery link does not grant access.
4. **Recover a password** — A recovery event from the SDK permits the reset screen. The app remembers the recovery state across reloads until password update or logout. An expired or invalid link offers a way back to request a fresh one.
5. **Onboard** — Enter a full name and a unique, lowercase username, optionally add a picture and bio, type a state, city and neighbourhood, then choose one or more interests. Username conflicts return to the first step with the other inputs retained. A successful database reload confirms completion before showing the tabs.
6. **Log out** — Use **Profile → Log out**. Logout targets the current Supabase session. Changing accounts resets local reactions, follows, saved posts and drafts.

## Privacy and access controls

- Native sessions and PKCE verifiers use [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/) with small entries and a manifest switch for larger values. Platform keychain behaviour varies. Explicitly log out on shared devices. Browser sessions use origin-scoped local storage, which is accessible to scripts on that origin. Use trusted scripts, HTTPS and a restrictive content security policy for deployment.
- [Expo Router guards](https://docs.expo.dev/router/advanced/protected/) control screens. Database grants and [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) enforce data access independently. Anonymous clients receive no table or onboarding function access.
- Profiles and interests are owner-only. The onboarding function runs as the caller, checks the expected account ID and writes both sets of records atomically. PostgreSQL enforces canonical username uniqueness and limits field sizes. Completion requires the profile timestamp and at least one interest.
- Signed-in users can discover community metadata. Only the owner can edit or delete a community. Ownership cannot be reassigned by the client. Members can join open groups as themselves, see their own membership and leave. Owners may see and remove memberships for their groups. Membership never grants management rights.
- Location is manual. The app requests no location permission and stores no coordinates or street address fields. Enter area names only. Profile fields and pictures are private and never copied into the social fixtures. The optional profile photo is re-encoded as a small JPEG thumbnail, capped at 180,000 Base64 characters and saved with the owner’s row. No public bucket is required.

## What stays local

| Tab | Available functionality |
| --- | --- |
| Home | Compare before and after photos, filter by neighbourhood and category, like, bookmark and read sample comments |
| Explore | Search activities, groups and events, mark event interest and visit a host group |
| Create | Choose a category and local photos, validate a description, preview and discard a private draft |
| Community | Browse groups, follow locally, view fictional conversations and draft private replies |
| Profile | See your account or the demo persona, interests, session choices, drafts and the impact layout |

The social repository still uses Bengaluru sample records, including times, groups and neighbourhood totals. A matching area is prioritised when available. A real profile starts with zero impact and no contributions. There are no real activity uploads, messages, push notifications, event registrations or membership changes from the UI. Drafts and social choices end with the app session. Profile editing after onboarding is outside this phase.

## Project structure

Expo SDK 58, React Native 0.88, React 19, strict TypeScript, Expo Router, NativeWind 4, Tailwind CSS 3 and Supabase JS 2 power the app.

| Path | Responsibility |
| --- | --- |
| `src/app/` | Root guards, auth callback, account routes, original tabs and detail routes |
| `src/features/auth/`, `src/features/onboarding/` | Shared account form controls, validation, account flows, wizard and photo preparation |
| `src/features/{home,explore,create,community,profile}/` | Existing social and profile features |
| `src/components/`, `src/theme/tokens.json` | Reusable controls, layouts, imagery, spacing and brand tokens |
| `src/state/`, `src/hooks/` | Account state, route decisions, account-scoped temporary state and data loading |
| `src/services/supabase/` | Typed client, auth, storage, profiles and community operations |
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

The first command runs strict TypeScript, ESLint and Node tests. Tests cover validation, route decisions, callback parsing, secure storage chunking, onboarding and Phase 1 behaviour. The migration test uses embedded PostgreSQL through PGlite with temporary roles, a minimal auth schema and two test identities. It exercises the actual migration SQL, including ownership boundaries, duplicate usernames and rollback.

Browser verification used isolated test responses for the configured account flow. A real Supabase project and native device runtimes were unavailable during implementation. Before release, verify the following on a dedicated staging project.

- Register two separate accounts with real confirmation emails. Open each link in its originating client. Check expiry, resend, password reset, app restart and logout.
- Confirm a duplicate username fails without partially saving the second profile. Verify each account sees only its own profile and interests. Check owner-only changes and open versus closed memberships through the authenticated Data API.
- Exercise installed Android and iOS deep links on cold and warm starts, native secure storage, keyboard and screen reader behaviour, photo permission denial and sign-out. Expo export checks bundling and produces no signed installer.

Future work includes verified impact totals, paginated social data, media moderation, event creation, real memberships and live messaging with their own access policies.
