import { QUIZ_KEY_PREFIX } from '../quiz/history.js';
import { isProfile, KEPT_KEY_PREFIX, OLD_TOWN_KEY_PREFIX, PROFILE_LIMIT, PROFILES_KEY, readKept, readTown, SaveStore, TOWN_KEY_PREFIX } from './save.js';
import { mapStorage } from './storage.js';

function seen(lastPlayedAt, townText) {
  const text = `${lastPlayedAt}:${townText ?? ''}`;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0) + 2 ** 32;
}

export function listMain(base) {
  const main = new SaveStore(base);
  const own = new Map(new SaveStore(mapStorage(base)).listProfiles().map(profile => [profile.id, profile]));
  return main.listProfiles().map(({ id, name, lastPlayedAt }) => {
    let townText = null;
    let level = null;
    try {
      townText = base.getItem(TOWN_KEY_PREFIX + id);
      const result = readTown(JSON.parse(townText));
      if (result.ok) level = result.town.level;
    } catch {
      // 読めない街も一覧に出す。
    }
    const mainSeen = seen(lastPlayedAt, townText);
    const profile = own.get(id);
    const copied = profile !== undefined;
    const changed = copied && profile.mainSeen !== mainSeen;
    return { id, name, lastPlayedAt, level, copied, changed, mainSeen };
  });
}

export function deletePerson(storage, id) {
  const keys = [TOWN_KEY_PREFIX, QUIZ_KEY_PREFIX, OLD_TOWN_KEY_PREFIX, KEPT_KEY_PREFIX].map(prefix => prefix + id);
  try {
    const profiles = JSON.parse(storage.getItem(PROFILES_KEY) ?? '[]');
    if (!Array.isArray(profiles)) return { ok: false };
    const remaining = profiles.filter(profile => profile?.id !== id);
    if (remaining.length !== profiles.length) {
      const text = JSON.stringify(remaining);
      storage.setItem(PROFILES_KEY, text);
      if (storage.getItem(PROFILES_KEY) !== text) return { ok: false };
    }
    for (const key of keys) storage.removeItem(key);
    const saved = JSON.parse(storage.getItem(PROFILES_KEY) ?? '[]');
    return { ok: Array.isArray(saved) && saved.every(profile => profile?.id !== id)
      && keys.every(key => storage.getItem(key) === null) };
  } catch {
    return { ok: false };
  }
}

function writeCopy(own, changes, profile) {
  let written = 0;
  try {
    for (const [key, , text] of changes) {
      if (text === null) own.removeItem(key);
      else own.setItem(key, text);
      written++;
      if (own.getItem(key) !== text) throw new Error('Could not verify town copy');
    }
    return { ok: true, profile };
  } catch {
    for (const [key, text] of changes.slice(0, written).reverse()) {
      try {
        if (text === null) own.removeItem(key);
        else own.setItem(key, text);
      } catch {
        // 保存先が使えなくなっても、ほかの鍵は戻せるか試す。
      }
    }
    return { ok: false, reason: 'full' };
  }
}

export function copyMain(base, id, source = base, current = {}) {
  const profile = new SaveStore(source).listProfiles().find(player => player.id === id);
  if (!profile) return { ok: false, reason: 'missing' };
  const townKey = TOWN_KEY_PREFIX + id;
  const quizKey = QUIZ_KEY_PREFIX + id;
  const own = mapStorage(base);

  try {
    const townText = source.getItem(townKey);
    if (townText === null) return { ok: false, reason: 'missing' };
    const result = readTown(JSON.parse(townText));
    if (!result.ok) return { ok: false, reason: result.reason === 'old' ? 'old' : 'broken' };
    const quizText = source.getItem(quizKey);
    const previousProfiles = own.getItem(PROFILES_KEY);
    const entries = JSON.parse(previousProfiles ?? '[]');
    if (!Array.isArray(entries)) return { ok: false, reason: 'broken' };
    const profiles = entries.filter(isProfile);
    const index = profiles.findIndex(player => player.id === id);
    const previous = current.profile ?? profiles[index];
    if (index < 0 && profiles.length >= PROFILE_LIMIT) return { ok: false, reason: 'limit' };
    if (previous?.hero !== undefined) profile.hero = previous.hero;
    if (previous?.easyMove !== undefined) profile.easyMove = previous.easyMove;
    const mainProfile = source === base ? profile : new SaveStore(base).listProfiles().find(player => player.id === id);
    profile.mainSeen = seen(mainProfile?.lastPlayedAt ?? profile.lastPlayedAt,
      mainProfile && source !== base ? base.getItem(townKey) : townText);
    delete profile.spot;
    if (index >= 0) profiles[index] = profile;
    else profiles.push(profile);
    const previousTown = own.getItem(townKey);
    const previousQuiz = own.getItem(quizKey);
    const changes = [
      [townKey, previousTown, townText],
      [quizKey, previousQuiz, quizText],
      [PROFILES_KEY, previousProfiles, JSON.stringify(profiles)],
    ];
    if (current.town || previousTown !== null) {
      const key = KEPT_KEY_PREFIX + id;
      changes.unshift([key, own.getItem(key), JSON.stringify({
        town: current.town ? JSON.stringify(current.town) : previousTown,
        quiz: previousQuiz,
        profile: previous ?? profile,
      })]);
    }
    return writeCopy(own, changes, profile);
  } catch {
    return { ok: false, reason: 'broken' };
  }
}

export function swapKept(own, id, current = {}) {
  const keptKey = KEPT_KEY_PREFIX + id;
  const townKey = TOWN_KEY_PREFIX + id;
  const quizKey = QUIZ_KEY_PREFIX + id;
  try {
    const keptText = own.getItem(keptKey);
    const result = readKept(keptText, id);
    if (!result.ok) return result;
    const { kept } = result;
    const profilesText = own.getItem(PROFILES_KEY);
    const profiles = JSON.parse(profilesText ?? '[]');
    if (!Array.isArray(profiles)) return { ok: false, reason: 'broken' };
    const index = profiles.findIndex(profile => isProfile(profile) && profile.id === id);
    const townText = own.getItem(townKey);
    const quizText = own.getItem(quizKey);
    if (index < 0 || (townText === null && !current.town)) return { ok: false, reason: 'missing' };
    const profile = current.profile ?? profiles[index];
    profiles[index] = kept.profile;
    return writeCopy(own, [
      [keptKey, keptText, JSON.stringify({
        town: current.town ? JSON.stringify(current.town) : townText, quiz: quizText, profile,
      })],
      [townKey, townText, kept.town],
      [quizKey, quizText, kept.quiz],
      [PROFILES_KEY, profilesText, JSON.stringify(profiles)],
    ], kept.profile);
  } catch {
    return { ok: false, reason: 'broken' };
  }
}
