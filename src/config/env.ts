type Backend = { mode: 'demo' | 'invalid' } | { mode: 'live'; url: string; key: string };

export function resolveBackend(url = '', key = ''): Backend {
  url = url.trim();
  key = key.trim();
  if (!url && !key) return { mode: 'demo' };
  try {
    const endpoint = new URL(url);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
    const secure = endpoint.protocol === 'https:' || (loopback && endpoint.protocol === 'http:');
    if (
      secure &&
      !endpoint.username &&
      !endpoint.password &&
      endpoint.pathname === '/' &&
      !endpoint.search &&
      !endpoint.hash &&
      /^sb_publishable_[A-Za-z0-9_-]+$/.test(key)
    ) {
      return { mode: 'live', url: endpoint.origin, key };
    }
  } catch {
    // Treat partial and invalid configuration differently from a deliberate demo.
  }
  return { mode: 'invalid' };
}

export const backend = resolveBackend(
  process.env.EXPO_PUBLIC_SUPABASE_URL,
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);
