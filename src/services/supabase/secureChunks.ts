export interface Store {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

// Keep each SecureStore entry below historical iOS limits. Write the inactive
// slot first, then swap the manifest so an interrupted save keeps the old session.
export function chunkedStore(store: Store): Store {
  const parts = (key: string, manifest: string | null) => {
    if (!manifest || !/^[ab]:[1-9]\d{0,3}$/.test(manifest)) return [];
    return Array.from(
      { length: Number(manifest.slice(2)) },
      (_, i) => key + '.' + manifest[0] + '.' + i,
    );
  };
  const clean = async (keys: string[]) => {
    for (const key of keys) await store.removeItem(key);
  };
  return {
    async getItem(key) {
      const keys = parts(key, await store.getItem(key));
      if (!keys.length) return null;
      const chunks = await Promise.all(keys.map((item) => store.getItem(item)));
      return chunks.some((value) => value === null) ? null : chunks.join('');
    },
    async setItem(key, value) {
      const previous = await store.getItem(key);
      const chunks = value.match(/[\s\S]{1,440}/gu) ?? [''];
      if (chunks.length > 9999) throw new Error('Session exceeds storage capacity');
      const manifest = (previous?.startsWith('a:') ? 'b:' : 'a:') + chunks.length;
      const keys = parts(key, manifest);
      try {
        for (const [i, part] of keys.entries()) await store.setItem(part, chunks[i]!);
        await store.setItem(key, manifest);
      } catch (error) {
        await clean(keys);
        throw error;
      }
      await clean(parts(key, previous));
    },
    async removeItem(key) {
      const previous = await store.getItem(key);
      await store.removeItem(key);
      await clean(parts(key, previous));
    },
  };
}
