export const MAIN = 'blocktown:';
export const OWN = 'blocktown-naka:';

export function mapStorage(base) {
  function ownKey(key) {
    if (typeof key !== 'string' || !key.startsWith(MAIN)) throw new RangeError('Unknown storage key');
    return OWN + key.slice(MAIN.length);
  }

  return {
    getItem: key => base.getItem(ownKey(key)),
    setItem: (key, value) => base.setItem(ownKey(key), value),
    removeItem: key => base.removeItem(ownKey(key)),
  };
}

export function deviceStorage() {
  try {
    return window.localStorage ?? undefined;
  } catch {
    return undefined;
  }
}

export function gameStorage() {
  const base = deviceStorage();
  return base ? mapStorage(base) : undefined;
}
