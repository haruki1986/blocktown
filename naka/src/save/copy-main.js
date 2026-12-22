import { QUIZ_KEY_PREFIX } from '../quiz/history.js';
import { isProfile, PROFILE_LIMIT, PROFILES_KEY, readTown, SaveStore, TOWN_KEY_PREFIX } from './save.js';
import { mapStorage } from './storage.js';

export function listMain(base) {
  const main = new SaveStore(base);
  const copied = new Set(new SaveStore(mapStorage(base)).listProfiles().map(profile => profile.id));
  return main.listProfiles().map(({ id, name, lastPlayedAt }) => {
    const result = main.loadTown(id);
    return { id, name, lastPlayedAt, level: result.ok ? result.town.level : null, copied: copied.has(id) };
  });
}

export function copyMain(base, id) {
  const profile = new SaveStore(base).listProfiles().find(player => player.id === id);
  if (!profile) return { ok: false, reason: 'missing' };
  const townKey = TOWN_KEY_PREFIX + id;
  const quizKey = QUIZ_KEY_PREFIX + id;
  const own = mapStorage(base);

  try {
    const townText = base.getItem(townKey);
    if (townText === null) return { ok: false, reason: 'missing' };
    const result = readTown(JSON.parse(townText));
    if (!result.ok) return { ok: false, reason: result.reason === 'old' ? 'old' : 'broken' };
    const quizText = base.getItem(quizKey);
    const previousProfiles = own.getItem(PROFILES_KEY);
    const entries = JSON.parse(previousProfiles ?? '[]');
    if (!Array.isArray(entries)) return { ok: false, reason: 'broken' };
    const profiles = entries.filter(isProfile);
    const index = profiles.findIndex(player => player.id === id);
    const previous = profiles[index];
    if (!previous && profiles.length >= PROFILE_LIMIT) return { ok: false, reason: 'limit' };
    if (previous?.hero !== undefined) profile.hero = previous.hero;
    if (previous?.easyMove !== undefined) profile.easyMove = previous.easyMove;
    delete profile.spot;
    if (previous) profiles[index] = profile;
    else profiles.push(profile);
    const profilesText = JSON.stringify(profiles);
    const before = [[townKey, own.getItem(townKey)], [quizKey, own.getItem(quizKey)], [PROFILES_KEY, previousProfiles]];

    let written = 0;
    try {
      own.setItem(townKey, townText);
      written++;
      if (quizText === null) own.removeItem(quizKey);
      else own.setItem(quizKey, quizText);
      written++;
      if (own.getItem(townKey) !== townText || own.getItem(quizKey) !== quizText) {
        throw new Error('Could not verify town copy');
      }
      own.setItem(PROFILES_KEY, profilesText);
      written++;
      if (own.getItem(PROFILES_KEY) !== profilesText) throw new Error('Could not verify profile copy');
      return { ok: true, profile };
    } catch {
      for (const [key, text] of before.slice(0, written).reverse()) {
        try {
          if (text === null) own.removeItem(key);
          else own.setItem(key, text);
        } catch {
          // 保存先が使えなくなっても、ほかの鍵は戻せるか試す。
        }
      }
      return { ok: false, reason: 'full' };
    }
  } catch {
    return { ok: false, reason: 'broken' };
  }
}
