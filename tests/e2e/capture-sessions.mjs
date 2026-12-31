import { chromium } from '@playwright/test';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const baseURL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:8083';
const authDir = join(process.cwd(), '.e2e-auth');
const requestedRoles = process.argv.slice(2);
const roles = requestedRoles.length ? requestedRoles : ['userA', 'userB', 'admin'];

const labels = {
  userA: 'STEP 1/3 — Sign in as REGULAR USER A (not staff)',
  userB: 'STEP 2/3 — Sign in as REGULAR USER B (second regular account, not staff)',
  admin: 'STEP 3/3 — Sign in as ADMINISTRATOR',
  moderator: 'Sign in as MODERATOR',
};

function ensureAuthDir() {
  if (!existsSync(authDir)) mkdirSync(authDir, { recursive: true, mode: 0o700 });
  chmodSync(authDir, 0o700);
}

function userFingerprintFromStorage(storageState) {
  for (const origin of storageState.origins ?? []) {
    for (const entry of origin.localStorage ?? []) {
      if (!/^sb-.*-auth-token$/.test(entry.name)) continue;
      try {
        const parsed = JSON.parse(entry.value);
        const userId = parsed?.user?.id;
        if (typeof userId === 'string' && userId.length > 0) {
          return createHash('sha256').update(userId).digest('hex').slice(0, 12);
        }
      } catch {
        // Ignore non-JSON or chunked values.
      }
    }
  }
  return null;
}

async function waitForAuthenticatedSession(page, role, seen) {
  const label = labels[role] ?? `Sign in as ${role}`;
  const injectBanner = async () => {
    try {
      await page.evaluate((text) => {
        document.title = `[${text}] StreetRoots`;
        let el = document.getElementById('sr-e2e-login-banner');
        if (!el) {
          el = document.createElement('div');
          el.id = 'sr-e2e-login-banner';
          el.style.cssText =
            'position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#174D38;color:#fff;' +
            'font-family:system-ui,sans-serif;font-size:13px;font-weight:700;padding:8px 14px;' +
            'text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.25);pointer-events:none;';
          document.body.appendChild(el);
        }
        el.textContent = text;
      }, label);
    } catch {
      // Page may be mid-navigation.
    }
  };

  console.log(`\n[E2E] Opening isolated Chrome window for "${role}": ${label}`);
  await page.goto(`${baseURL}/login`, { waitUntil: 'domcontentloaded' });
  await injectBanner();

  const deadline = Date.now() + 10 * 60_000;
  let lastLoggedPath = '';
  while (Date.now() < deadline) {
    if (page.isClosed()) {
      throw new Error(`Browser window for "${role}" was closed before sign-in completed.`);
    }
    const url = new URL(page.url());
    if (url.pathname !== lastLoggedPath) {
      lastLoggedPath = url.pathname;
      console.log(`[E2E] "${role}" window route: ${url.pathname}`);
    }
    const onAuthRoute = [
      '/welcome',
      '/login',
      '/register',
      '/forgot-password',
      '/verify',
      '/reset-password',
      '/account-status',
      '/auth/callback',
    ].includes(url.pathname);
    if (onAuthRoute) {
      await injectBanner();
      await page.waitForTimeout(1000);
      continue;
    }
    const state = await page.context().storageState();
    const fp = userFingerprintFromStorage(state);
    if (fp && (url.pathname === '/' || url.pathname === '/explore' || url.pathname === '/profile')) {
      if (seen.has(fp) && seen.get(fp) !== role) {
        await page.evaluate((prev) => {
          const el = document.getElementById('sr-e2e-login-banner');
          if (el) {
            el.style.background = '#9A2B2B';
            el.textContent = `Same account as "${prev}" detected — please sign out and sign in with a DIFFERENT account.`;
          }
        }, seen.get(fp));
        await page.waitForTimeout(2000);
        continue;
      }
      // Wait briefly so profile/moderation checks settle cleanly.
      await page.waitForTimeout(2000);
      const settled = await page.context().storageState();
      const target = join(authDir, `${role}.json`);
      writeFileSync(target, JSON.stringify(settled), { mode: 0o600 });
      chmodSync(target, 0o600);
      seen.set(fp, role);
      console.log(`[E2E] Saved isolated session for "${role}" (fingerprint ${fp}).`);
      return fp;
    }
    await page.waitForTimeout(1000);
  }
  throw new Error(`Timed out waiting for manual sign-in for "${role}".`);
}

async function main() {
  ensureAuthDir();
  const seen = new Map();
  // Preload fingerprints for any existing roles not being recaptured.
  for (const existing of ['userA', 'userB', 'admin', 'moderator']) {
    if (roles.includes(existing)) continue;
    const p = join(authDir, `${existing}.json`);
    if (!existsSync(p)) continue;
    try {
      const fp = userFingerprintFromStorage(JSON.parse(readFileSync(p, 'utf8')));
      if (fp) seen.set(fp, existing);
    } catch {
      // Ignore unreadable file.
    }
  }

  for (const role of roles) {
    const browser = await chromium.launch({ channel: 'chrome', headless: false });
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 820 } });
      const page = await context.newPage();
      await waitForAuthenticatedSession(page, role, seen);
    } finally {
      await browser.close();
    }
  }
  console.log('\n[E2E] All requested sessions captured safely inside .e2e-auth/ (gitignored, mode 0600).');
}

main().catch((error) => {
  console.error('[E2E] Session capture failed:', error instanceof Error ? error.message : String(error));
  process.exit(1);
});
