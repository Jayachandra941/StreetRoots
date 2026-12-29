import type { Account } from '../types/database';

export type Access =
  | { stage: 'initial' | 'checking' | 'error' | 'invalid' | 'demo' | 'guest' }
  | { stage: 'verify' | 'recovery' | 'onboarding'; id: string; email: string }
  | { stage: 'ready'; id: string; email: string; profile: Account };

export function accountAccess(id: string, email: string, profile: Account | null): Access {
  if (profile && profile.id !== id) return { stage: 'error' };
  if (!profile?.onboarded_at || !profile.user_interests.length)
    return { stage: 'onboarding', id, email };
  return { stage: 'ready', id, email, profile };
}

export function routesFor(stage: Access['stage']) {
  const demo = stage === 'demo';
  return {
    main: demo || stage === 'ready',
    guest: demo || stage === 'guest',
    verify: demo || stage === 'guest' || stage === 'verify',
    recovery: stage === 'recovery',
    onboarding: demo || stage === 'onboarding',
    status: ['checking', 'error', 'invalid', 'initial'].includes(stage),
  };
}

export function landingFor(stage: Access['stage']) {
  switch (stage) {
    case 'demo':
    case 'ready':
      return '/';
    case 'guest':
      return '/welcome';
    case 'verify':
      return '/verify';
    case 'onboarding':
      return '/onboarding';
    case 'recovery':
      return '/reset-password';
    default:
      return '/account-status';
  }
}
