import { createBgm, TRACKS } from './audio/bgm.js';
import { sharedAudio } from './audio/context.js';
import { listMain } from './save/copy-main.js';
import { SessionStore } from './save/session.js';
import { deviceStorage, gameStorage } from './save/storage.js';
import { showCopyTown } from './ui/copy-town.js';
import { needsBackupReminder, notices } from './ui/notices.js';
import { freshTown, showProfiles } from './ui/profiles.js';
import { showNewTown } from './ui/newtown.js';
import { startTown } from './ui/toolbar.js';
import { bindTownMenu } from './ui/town-menu.js';

const app = document.querySelector('#app');
const base = deviceStorage();
const storage = gameStorage();
const store = new SessionStore(storage);
const bgm = createBgm({
  tracks: TRACKS.map(({ file, ...loop }) => ({ url: new URL(`./audio/${file}`, import.meta.url), ...loop })),
  getAudio: sharedAudio,
  fetch: window.fetch.bind(window),
  storage,
  document,
});

function choosePlayer() {
  return showProfiles(app, store, playSelected, openOldTown, {
    onCopyTown: base ? (panel, renderPanel) => showCopyTown(panel, {
      entries: listMain(base),
      onCopy: id => store.copyMain(base, id),
      onSmallTown() {
        const session = new SessionStore(undefined);
        const profile = session.createProfile({ name: '小さな まち', age: 8, difficulty: 'easy' });
        const town = freshTown();
        session.saveTown(profile.id, town);
        play(session, profile, town);
      },
      onBack: renderPanel,
    }) : undefined,
  });
}

function playSelected(profile, town) {
  profile.lastPlayedAt = Date.now();
  profile.playCount = (profile.playCount ?? 0) + 1;
  store.updateProfile(profile);
  play(store, profile, town, needsBackupReminder(profile));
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

function play(activeStore, profile, town, remind = false) {
  bgm.start();
  const smallTown = activeStore !== store;
  const game = startTown(app, { profile, town, store: activeStore, smallTown });
  bindTownMenu(app, {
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
      activeStore.updateProfile(profile);
    },
    onDifficulty(difficulty) {
      profile.difficulty = difficulty;
      activeStore.updateProfile(profile);
    },
    onHero: game.openCharacters,
    onEasyMove(easyMove) {
      profile.easyMove = easyMove;
      activeStore.updateProfile(profile);
    },
    onReplace(replacement) {
      game.stop();
      const result = activeStore.saveTown(profile.id, replacement);
      delete profile.spot;
      play(activeStore, profile, replacement);
      if (!result.ok && !smallTown) warnUnsaved();
    },
    onOldTown() {
      // 遊んでいる版3の街を消さないように、まえの版のファイルは読みこまない
      notices.show('これは まえの ゲームの ファイルだよ。今の まちは そのままに するね', { kind: 'warn' });
    },
  });
  if (smallTown) notices.show('この まちは ほぞんされないよ', { kind: 'warn' });
}

const openCopyTown = choosePlayer();
if (base && !store.listProfiles().length && listMain(base).length) openCopyTown();
