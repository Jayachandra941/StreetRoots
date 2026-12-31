import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveBackend } from '../src/config/env.ts';
import { callbackCode, validateAuth, errorMessage } from '../src/features/auth/rules.ts';
import {
  accountAccess,
  canModerate,
  routesFor,
  landingFor,
  type Access,
} from '../src/state/access.ts';
import { chunkedStore, type Store } from '../src/services/supabase/secureChunks.ts';
import type { Account } from '../src/types/database.ts';

test('only a completely empty environment enables demo mode', () => {
  const url = 'https://example.supabase.co';
  const key = 'sb_publishable_example';
  assert.equal(resolveBackend().mode, 'demo');
  assert.equal(resolveBackend(url).mode, 'invalid');
  assert.equal(resolveBackend('', key).mode, 'invalid');
  assert.equal(resolveBackend(url, 'unsupported').mode, 'invalid');
  assert.equal(resolveBackend('http://example.com', key).mode, 'invalid');
  assert.equal(resolveBackend('https://example.com/path', key).mode, 'invalid');
  assert.equal(resolveBackend('http://127.0.0.1:54321', key).mode, 'live');
  assert.equal(resolveBackend(url, key).mode, 'live');
});

test('validation preserves existing login passwords and checks new passwords', () => {
  for (const mode of ['login', 'register', 'forgot', 'verify'] as const) {
    assert.ok(validateAuth(mode, 'bad@email'));
  }
  const email = '  user@example.org ';
  assert.ok(validateAuth('login', email, ''));
  assert.equal(validateAuth('login', email, 'legacy'), undefined);
  assert.equal(validateAuth('forgot', email), undefined);
  for (const mode of ['register', 'reset'] as const) {
    assert.ok(validateAuth(mode, email, 'five5', 'five5'));
    assert.ok(validateAuth(mode, email, '      ', '      '));
    assert.equal(validateAuth(mode, email, 'six666', 'six666'), undefined);
    assert.ok(validateAuth(mode, email, 'new example password', 'different'));
    assert.equal(
      validateAuth(mode, email, 'new example password', 'new example password'),
      undefined,
    );
  }
  assert.doesNotMatch(errorMessage(new Error('private details')), /private details/);
});

test('auth callbacks accept a single PKCE code, never URL tokens or a claimed recovery type', () => {
  const code = '12345678-test';
  assert.deepEqual(callbackCode({ code, type: 'recovery', next: 'https://example.org' }), {
    code,
    flowId: undefined,
  });
  assert.equal(callbackCode({ code: [code, code] }), null);
  assert.equal(callbackCode({ code, error: 'expired' }), null);
  assert.equal(callbackCode({ code, sb_flow_id: 'bad' }), null);
  assert.equal(callbackCode({ code, access_token: 'example' }), null);
  assert.equal(callbackCode({ refresh_token: 'example' }), null);
  assert.equal(callbackCode({ code, sb_flow_id: 'testflow' })?.flowId, 'testflow');
});

test('only complete accounts and deliberate demo mode open the tab and detail routes', () => {
  const states: Access['stage'][] = [
    'guest',
    'checking',
    'restricted',
    'error',
    'invalid',
    'initial',
    'demo',
    'verify',
    'onboarding',
    'recovery',
    'ready',
  ];
  for (const stage of states) {
    const routes = routesFor(stage);
    assert.equal(routes.main, stage === 'ready' || stage === 'demo');
    assert.equal(routes.recovery, stage === 'recovery');
    assert.equal(routes.guest, stage === 'guest' || stage === 'demo');
    assert.equal(routes.onboarding, stage === 'onboarding' || stage === 'demo');
  }
  assert.equal(landingFor('guest'), '/welcome');
  assert.equal(landingFor('recovery'), '/reset-password');
  assert.equal(landingFor('restricted'), '/account-status');
  assert.ok(routesFor('restricted').status);
  assert.equal(landingFor('onboarding'), '/onboarding');
});

test('an absent, incomplete or mismatched profile cannot grant access', () => {
  const profile: Account = {
    id: '1',
    full_name: 'Demo Member',
    username: 'demo',
    avatar_base64: null,
    bio: '',
    state: 'State',
    city: 'City',
    neighbourhood: 'Area',
    created_at: 'now',
    updated_at: 'now',
    onboarded_at: 'now',
    message_discoverable: false,
    user_interests: [{ interest: 'Cleanup' }],
  };
  assert.equal(accountAccess('1', '', null).stage, 'onboarding');
  assert.equal(accountAccess('1', '', { ...profile, user_interests: [] }).stage, 'onboarding');
  assert.equal(accountAccess('1', '', { ...profile, onboarded_at: '' }).stage, 'onboarding');
  assert.equal(accountAccess('2', '', profile).stage, 'error');
  assert.equal(accountAccess('1', '', profile).stage, 'ready');
  const ready = accountAccess('1', '', profile);
  if (ready.stage !== 'ready') assert.fail('Expected a complete account');
  const staff = { id: '1', role: 'moderator', status: 'active', notice: null } as const;
  assert.ok(canModerate({ ...ready, moderation: staff }));
  assert.ok(canModerate({ ...ready, moderation: { ...staff, role: 'admin' } }));
  assert.equal(canModerate({ ...ready, moderation: { ...staff, id: '2' } }), false);
  assert.equal(canModerate({ ...ready, moderation: { ...staff, status: 'banned' } }), false);
  assert.equal(canModerate({ ...ready, moderation: { ...staff, role: 'user' } }), false);
  assert.equal(canModerate(ready), false);
  assert.equal(canModerate({ stage: 'demo' }), false);
});

test('native session storage keeps UTF-8 parts small and survives interrupted replacements', async () => {
  const data = new Map<string, string>();
  let fail = false;
  const store: Store = {
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => {
      assert.ok(Buffer.byteLength(value) < 2048);
      if (fail && key.endsWith('.1')) throw new Error('Storage busy');
      data.set(key, value);
    },
    removeItem: async (key) => {
      data.delete(key);
    },
  };
  const adapter = chunkedStore(store);
  const value = '🌱'.repeat(1000);
  await adapter.setItem('session', value);
  assert.equal(await adapter.getItem('session'), value);
  fail = true;
  await assert.rejects(adapter.setItem('session', 'x'.repeat(1000)));
  assert.equal(await adapter.getItem('session'), value);
  assert.ok(![...data.keys()].some((key) => key.startsWith('session.b.')));
  fail = false;
  await adapter.setItem('session', 'new');
  assert.equal(await adapter.getItem('session'), 'new');
  await adapter.removeItem('session');
  assert.equal(await adapter.getItem('session'), null);
  assert.equal(data.size, 0);
});
