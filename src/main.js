import { createBgm } from './audio/bgm.js';
import { sharedAudio } from './audio/context.js';
import { shouldAskOnOpen } from './notes/notebook.js';
import { SaveStore } from './save/save.js';
import { needsBackupReminder, notices } from './ui/notices.js';
import { freshTown, showProfiles } from './ui/profiles.js';
import { showNewTown } from './ui/newtown.js';
import { startTown } from './ui/toolbar.js';
import { bindTownMenu } from './ui/town-menu.js';

class SessionStore extends SaveStore {
  #unsaved = new Map();
  #unkept = new Map();

  loadTown(id) {
    if (this.#unsaved.has(id)) return { ok: true, town: this.#unsaved.get(id), unsaved: true };
    return super.loadTown(id);
  }

  saveTown(id, town) {
    const old = this.#unkept.get(id);
    if (old && !super.keepOldTown(id, old)) {
      this.#unsaved.set(id, town);
      return { ok: false };
    }
    this.#unkept.delete(id);
    const result = super.saveTown(id, town);
    if (result.ok) this.#unsaved.delete(id);
    else this.#unsaved.set(id, town);
    return result;
  }

  saveNewTown(id, town, unkeptOldTown) {
    if (unkeptOldTown) this.#unkept.set(id, unkeptOldTown);
    else this.#unkept.delete(id);
    return this.saveTown(id, town);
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
const bgm = createBgm({
  url: new URL('./audio/bgm.mp3', import.meta.url),
  getAudio: sharedAudio,
  fetch: window.fetch.bind(window),
  storage,
  document,
});

function choosePlayer() {
  showProfiles(app, store, playSelected, openOldTown);
}

function playSelected(profile, town) {
  profile.lastPlayedAt = Date.now();
  profile.playCount = (profile.playCount ?? 0) + 1;
  store.updateProfile(profile);
  play(profile, town, needsBackupReminder(profile));
  if (!store.available() || store.loadTown(profile.id).unsaved) warnUnsaved();
}

function openOldTown(profile, old) {
  const kept = store.keepOldTown(profile.id, old);
  showNewTown(app, {
    profile, old, kept, onBack: choosePlayer,
    onStart() {
      const town = freshTown();
      store.saveNewTown(profile.id, town, kept ? undefined : old);
      playSelected(profile, town);
    },
  });
}

function warnUnsaved() {
  notices.show('ほぞんできません。バックアップをとってね', { kind: 'warn' });
}

function play(profile, town, remind = false) {
  bgm.start();
  const game = startTown(app, { profile, town, store });
  const menu = bindTownMenu(app, {
    profile,
    getTown: game.getTown,
    addNote: game.addNote,
    markAsked: game.markAsked,
    remind,
    bgm,
    onExit() {
      bgm.stop();
      game.stop({ saveTime: true });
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
    onOldTown() {
      // 遊んでいる版3の街を消さないように、まえの版のファイルは読みこまない
      notices.show('これは まえの ゲームの ファイルだよ。今の まちは そのままに するね', { kind: 'warn' });
    },
  });
  if (shouldAskOnOpen(game.previousSession, profile.playCount)) menu.askOnOpen();
  else void game.openNews();
}

choosePlayer();
