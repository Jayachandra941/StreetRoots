# StreetRoots staging Supabase setup (free tier)

Use this dedicated staging project for **destructive moderation/admin testing** (`docs/phase-6-manual-tests.md`) so the primary project (`uvsistmgdggnpfttlojz`) stays clean and untouched.

Never paste service-role keys, database passwords, SMTP credentials, webhook secrets, or user passwords into chat or source control.

## 1. Create the free staging project

1. Open the Supabase Dashboard and create a new **Free** project named `streetroots-staging` in the same region as your primary project.
2. Save the database password securely in your password manager.
3. Wait until provisioning completes and copy the new **Project Ref** (`STAGING_PROJECT_REF`), **Project URL** (`https://STAGING_PROJECT_REF.supabase.co`), and **Publishable key** (`sb_publishable_...`).
4. Verify `STAGING_PROJECT_REF` is **different** from `uvsistmgdggnpfttlojz`.

## 2. Configure Auth on staging

In **Supabase Dashboard (`streetroots-staging`) → Authentication**:

- Enable **Email** signup and **Confirm email**; disable anonymous sign-ins.
- Under **URL Configuration**, add redirect URLs:
  - `http://localhost:8084/auth/callback` (use port `8084` for staging so it stays separate from primary web previews on `8081`/`8083`)
  - `http://127.0.0.1:8084/auth/callback`
  - `streetroots://auth/callback`
- Set Site URL to `http://127.0.0.1:8084`.
- *(Optional)* Configure a free custom SMTP sender (Resend / Brevo / Mailtrap) under **SMTP Settings** so creating 4 test accounts does not hit Supabase's built-in hourly email limit.

## 3. Apply migrations to staging WITHOUT overwriting your primary link

Do **not** replace `supabase/.temp/` unless you intentionally want to switch your default CLI link. Use a temporary CLI workdir or link explicitly, verify the target ref, dry-run first, and only then push:

```sh
# Confirm you are targeting STAGING_PROJECT_REF (NOT uvsistmgdggnpfttlojz)
STAGING_REF="REPLACE_WITH_STAGING_PROJECT_REF"
mkdir -p /tmp/sr-staging/supabase
cp -R supabase/migrations /tmp/sr-staging/supabase/migrations
cp supabase/config.jsonc /tmp/sr-staging/supabase/config.jsonc

npx --yes supabase@3.8.0 link --workdir /tmp/sr-staging --project-ref "$STAGING_REF"
npx --yes supabase@3.8.0 db push --workdir /tmp/sr-staging --remote --dry-run --skip-vault
# Check that the printed target ref equals $STAGING_REF before continuing!
npx --yes supabase@3.8.0 db push --workdir /tmp/sr-staging --remote --skip-vault
rm -rf /tmp/sr-staging
```

## 4. Point a separate Expo web server at staging (keep `.env.local` untouched)

Pass the staging public values as shell environment variables for that terminal only (`.env.local` remains pointed at `uvsistmgdggnpfttlojz`):

```sh
EXPO_PUBLIC_SUPABASE_URL="https://REPLACE_WITH_STAGING_PROJECT_REF.supabase.co" \
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY="sb_publishable_REPLACE_WITH_STAGING_PUBLIC_KEY" \
npx expo start --web --port 8084 --clear
```

Because exported process environment variables take precedence over `.env.local`, **always verify the host in Chrome DevTools → Network** before creating accounts or running any destructive test. Stop immediately if any request goes to `uvsistmgdggnpfttlojz.supabase.co`.

## 5. Run the 4-account moderation acceptance sheet

Follow [`phase-6-manual-tests.md`](./phase-6-manual-tests.md) using four separate browser profiles (or isolated Playwright sessions) on `http://127.0.0.1:8084`:

1. Register, confirm, and onboard `p6_admin`, `p6_mod`, `p6_reader`, and `p6_writer` in the same city.
2. Assign **only** `p6_admin` (`admin`) and `p6_mod` (`moderator`) in the **staging** SQL Editor using [`moderation.md`](./moderation.md#assign-an-administrator-and-a-moderator-together).
3. Run Sections 2–7 of [`phase-6-manual-tests.md`](./phase-6-manual-tests.md) (evidence review, stale-edit conflict, post/comment/message removal, warnings, suspension, ban/reactivation, private community suspension/restore, totals table, and role revocation).
4. Record results in [`regression-checklist.md`](./regression-checklist.md) with `streetroots-staging` as the target ref.
