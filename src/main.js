import { SaveStore } from './save/save.js';
import { needsBackupReminder, notices } from './ui/notices.js';
import { showProfiles } from './ui/profiles.js';
import { startTown } from './ui/toolbar.js';
import { bindTownMenu } from './ui/town-menu.js';

class SessionStore extends SaveStore {
  #unsaved = new Map();

  loadTown(id) {
    if (this.#unsaved.has(id)) return { ok: true, town: this.#unsaved.get(id), unsaved: true };
    return super.loadTown(id);
  }

  saveTown(id, town) {
    const result = super.saveTown(id, town);
    if (result.ok) this.#unsaved.delete(id);
    else this.#unsaved.set(id, town);
    return result;
  }
}

let storage;
try {
  storage = window.localStorage;
} catch {
  // SaveStore can run with storage disabled.
}

const app = document.querySelector('#app');
const store = new SessionStore(storage);

function choosePlayer() {
  showProfiles(app, store, (profile, town) => {
    profile.lastPlayedAt = Date.now();
    profile.playCount = (profile.playCount ?? 0) + 1;
    store.updateProfile(profile);
    play(profile, town, needsBackupReminder(profile));
    if (!store.available() || store.loadTown(profile.id).unsaved) warnUnsaved();
  });
}

function warnUnsaved() {
  notices.show('ほぞんできません。バックアップをとってね', { kind: 'warn' });
}

function play(profile, town, remind = false) {
  const game = startTown(app, { profile, town, store });
  bindTownMenu(app, {
    profile,
    getTown: game.getTown,
    remind,
    onExit() {
      game.stop();
      choosePlayer();
    },
    onBackup() {
      profile.lastBackupAt = Date.now();
      store.updateProfile(profile);
    },
    onDifficulty(difficulty) {
      profile.difficulty = difficulty;
      store.updateProfile(profile);
    },
    onReplace(replacement) {
      const result = store.saveTown(profile.id, replacement);
      game.stop();
      play(profile, replacement);
      if (!result.ok) warnUnsaved();
    },
  });
}

choosePlayer();
