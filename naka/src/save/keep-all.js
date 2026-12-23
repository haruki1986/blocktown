import { MAIN } from './storage.js';

function* mainEntries(base) {
  if (!base) return;
  for (let i = 0; i < base.length; i++) {
    const key = base.key(i);
    if (!key?.startsWith(MAIN) || key === 'blocktown:probe') continue;
    const value = base.getItem(key);
    if (typeof value === 'string') yield [key, value];
  }
}

export function hasMainData(base, prefix = MAIN) {
  for (const [key] of mainEntries(base)) {
    if (key.startsWith(prefix)) return true;
  }
  return false;
}

export function exportAll(base) {
  return JSON.stringify({ app: 'blocktown-all', exportedAt: Date.now(), keys: Object.fromEntries(mainEntries(base)) });
}

export function readAll(text) {
  try {
    const data = JSON.parse(text);
    if (data?.app === 'blocktown') return { ok: false, reason: 'single' };
    if (data?.app !== 'blocktown-all' || !Number.isFinite(data.exportedAt)) return { ok: false };
    const { keys } = data;
    if (!keys || typeof keys !== 'object' || Array.isArray(keys)
      || Object.entries(keys).some(([key, value]) => !key.startsWith(MAIN) || typeof value !== 'string')) {
      return { ok: false };
    }
    return { ok: true, source: { getItem: key => Object.hasOwn(keys, key) ? keys[key] : null } };
  } catch {
    return { ok: false };
  }
}
