import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Role = 'userA' | 'userB' | 'admin';

export interface PublicEnv {
  url: string;
  key: string;
}

export interface SessionInfo {
  role: Role;
  userId: string;
  accessToken: string;
  storagePath: string;
}

export interface Telemetry {
  label: string;
  consoleErrors: string[];
  consoleWarnings: string[];
  pageErrors: string[];
  failedRequests: { method: string; path: string; status: number | string }[];
  duplicateRequests: { key: string; count: number }[];
  realtimeSockets: { host: string; closed: boolean; failed: boolean }[];
  apiCounts: Record<string, number>;
  ignoreFailures: boolean;
}

const authDir = join(process.cwd(), '.e2e-auth');
export const screenshotDir = join(process.cwd(), 'tests', 'e2e', 'screenshots');

export function ensureScreenshotDir() {
  if (!existsSync(screenshotDir)) mkdirSync(screenshotDir, { recursive: true });
}

export function readPublicEnv(): PublicEnv {
  const envPath = join(process.cwd(), '.env.local');
  const raw = readFileSync(envPath, 'utf8');
  let url = '';
  let key = '';
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('EXPO_PUBLIC_SUPABASE_URL=')) {
      url = trimmed.slice('EXPO_PUBLIC_SUPABASE_URL='.length).trim().replace(/\/$/, '');
    } else if (trimmed.startsWith('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=')) {
      key = trimmed.slice('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY='.length).trim();
    }
  }
  if (!url || !key) throw new Error('Missing public Supabase env vars in .env.local');
  return { url, key };
}

export function sanitizeUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return `${u.origin}${u.pathname}`;
  } catch {
    return rawUrl.split('?')[0] ?? rawUrl;
  }
}

export function loadSession(role: Role): SessionInfo {
  const storagePath = join(authDir, `${role}.json`);
  if (!existsSync(storagePath)) {
    throw new Error(`Missing .e2e-auth/${role}.json — run "npm run e2e:login" first.`);
  }
  const parsed = JSON.parse(readFileSync(storagePath, 'utf8')) as {
    origins?: { localStorage?: { name: string; value: string }[] }[];
  };
  for (const origin of parsed.origins ?? []) {
    for (const entry of origin.localStorage ?? []) {
      if (!/^sb-.*-auth-token$/.test(entry.name)) continue;
      const tokenObj = JSON.parse(entry.value) as {
        access_token?: string;
        user?: { id?: string };
      };
      if (tokenObj.access_token && tokenObj.user?.id) {
        return {
          role,
          userId: tokenObj.user.id,
          accessToken: tokenObj.access_token,
          storagePath,
        };
      }
    }
  }
  throw new Error(`Could not parse auth session from .e2e-auth/${role}.json`);
}

export async function openRoleContext(
  browser: Browser,
  role: Role,
  viewport = { width: 1280, height: 800 },
): Promise<{ context: BrowserContext; page: Page; telemetry: Telemetry; session: SessionInfo }> {
  const session = loadSession(role);
  const context = await browser.newContext({
    storageState: session.storagePath,
    viewport,
  });
  const page = await context.newPage();
  const telemetry = attachTelemetry(page, role);
  return { context, page, telemetry, session };
}

export function attachTelemetry(page: Page, label: string): Telemetry {
  const telemetry: Telemetry = {
    label,
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    failedRequests: [],
    duplicateRequests: [],
    realtimeSockets: [],
    apiCounts: {},
    ignoreFailures: false,
  };
  const recent = new Map<string, number[]>();

  page.on('console', (msg) => {
    const type = msg.type();
    const text = msg.text().slice(0, 500);
    if (type === 'error') {
      if (!telemetry.ignoreFailures) telemetry.consoleErrors.push(text);
    } else if (type === 'warning') {
      if (!text.includes('Download the React DevTools') && !text.includes('props.pointerEvents')) {
        telemetry.consoleWarnings.push(text);
      }
    }
  });
  page.on('pageerror', (err) => {
    if (!telemetry.ignoreFailures) telemetry.pageErrors.push(err.message.slice(0, 500));
  });
  page.on('websocket', (ws) => {
    let host = 'ws';
    try {
      host = new URL(ws.url()).host;
    } catch {
      // Keep default.
    }
    const entry = { host, closed: false, failed: false };
    telemetry.realtimeSockets.push(entry);
    ws.on('close', () => {
      entry.closed = true;
    });
    ws.on('socketerror', () => {
      entry.failed = true;
    });
  });
  page.on('request', (req) => {
    const method = req.method();
    if (method === 'OPTIONS') return;
    const rawUrl = req.url();
    if (!rawUrl.includes('.supabase.co')) return;
    const path = sanitizeUrl(rawUrl);
    const key = `${method} ${path}`;
    telemetry.apiCounts[key] = (telemetry.apiCounts[key] ?? 0) + 1;
    const fullKey = `${method} ${rawUrl}`;
    const now = Date.now();
    const hits = (recent.get(fullKey) ?? []).filter((t) => now - t < 1500);
    hits.push(now);
    recent.set(fullKey, hits);
    if (hits.length === 2) {
      telemetry.duplicateRequests.push({ key: sanitizeUrl(rawUrl), count: hits.length });
    } else if (hits.length > 2) {
      const existing = telemetry.duplicateRequests.find((d) => d.key === sanitizeUrl(rawUrl));
      if (existing) existing.count = hits.length;
    }
  });
  page.on('response', (res) => {
    if (telemetry.ignoreFailures) return;
    if (res.status() >= 400) {
      const req = res.request();
      telemetry.failedRequests.push({
        method: req.method(),
        path: sanitizeUrl(res.url()),
        status: res.status(),
      });
    }
  });
  page.on('requestfailed', (req) => {
    if (telemetry.ignoreFailures) return;
    const failure = req.failure()?.errorText ?? 'failed';
    if (failure === 'net::ERR_ABORTED') return;
    telemetry.failedRequests.push({
      method: req.method(),
      path: sanitizeUrl(req.url()),
      status: failure,
    });
  });
  return telemetry;
}

export async function apiFetch(
  env: PublicEnv,
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
) {
  const headers: Record<string, string> = {
    apikey: env.key,
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers ?? {}),
  };
  const res = await fetch(`${env.url}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, ok: res.ok, json, text };
}

export async function waitForAppReady(page: Page) {
  await expect(
    page
      .getByRole('tablist')
      .or(page.getByText('ADMINISTRATOR WORKSPACE'))
      .or(page.getByText('Notifications').first())
      .or(page.getByText('Messages').first())
      .or(page.getByText('StreetRoots').first())
      .first(),
  ).toBeVisible({ timeout: 30_000 });
}

export async function assertNoHorizontalOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scrollWidth,
    `${label}: horizontal overflow (${overflow.scrollWidth} > ${overflow.clientWidth})`,
  ).toBeLessThanOrEqual(overflow.clientWidth + 1);
}

export async function takeShot(page: Page, filename: string) {
  ensureScreenshotDir();
  await page.screenshot({ path: join(screenshotDir, filename), fullPage: false });
}

// 1x1 valid PNG bytes for disposable image upload tests (no external asset deps).
export const tinyPngBuffer = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

export const tinyBluePngBuffer = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkWPjfDwAEfQHz9Z9gGwAAAABJRU5ErkJggg==',
  'base64',
);

export async function assertZeroUnexpectedTextNodeErrors(telemetry: Telemetry) {
  const hits = telemetry.consoleErrors.filter((line) => line.includes('Unexpected text node'));
  expect(hits, `${telemetry.label} had RNW Unexpected text node errors: ${hits.join(' | ')}`).toEqual([]);
}

export async function refreshSessionToken(role: Role): Promise<SessionInfo> {
  // Always read the latest token from localStorage file (captured freshly right before run).
  return loadSession(role);
}
