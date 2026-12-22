import { downloadBackup, exportText } from '../save/backup.js';
import { confirmChange, freshTown, showRestore } from './profiles.js';
import { showNotebook, showReflection } from './reflection.js';

const difficultyLabels = { easy: 'かんたん', normal: 'ふつう', hard: 'むずかしい' };

export function bindTownMenu(container, {
  profile, getTown, addNote, markAsked, onExit, onBackup, onReplace, onOldTown, onDifficulty, onHero, onEasyMove, remind, bgm,
}) {
  const menu = container.querySelector('#menu');
  const dialog = document.createElement('dialog');
  dialog.className = 'profile-panel';
  dialog.setAttribute('aria-label', 'メニュー');
  const reminder = document.createElement('aside');
  reminder.className = 'backup-reminder screen-notice';
  container.querySelector('#view').parentElement.append(dialog, reminder);

  function markBackup() {
    onBackup();
    reminder.remove();
  }

  function showBackup() {
    dialog.innerHTML = `
      <h2>バックアップをとる</h2>
      <button type="button" class="primary">ファイルにする</button>
      <button type="button">もじでコピー</button>
      <label hidden>バックアップのもじ<textarea rows="4" readonly></textarea></label>
      <p class="form-message" role="status"></p>
      <button type="button">もどる</button>`;
    const [download, copy, back] = dialog.querySelectorAll('button');
    const text = dialog.querySelector('textarea');
    const status = dialog.querySelector('[role="status"]');
    download.addEventListener('click', () => {
      try {
        downloadBackup(profile, getTown());
        markBackup();
        status.textContent = 'ファイルを作りました。';
      } catch {
        status.textContent = 'ファイルを作れませんでした。もじでコピーしてね。';
      }
    });
    text.addEventListener('copy', event => {
      if (!event.clipboardData) return;
      event.clipboardData.setData('text/plain', text.value);
      event.preventDefault();
      markBackup();
      status.textContent = 'コピーしました。';
    });
    copy.addEventListener('click', async () => {
      text.value = exportText(profile, getTown());
      text.parentElement.hidden = false;
      try {
        await navigator.clipboard.writeText(text.value);
        markBackup();
        status.textContent = 'コピーしました。';
      } catch {
        if (!dialog.open || !dialog.contains(text)) return;
        text.focus();
        text.select();
        status.textContent = 'このもじをコピーしてね。';
      }
    });
    back.addEventListener('click', showMenu);
    download.focus();
  }

  function showDifficulty() {
    dialog.innerHTML = `
      <h2>もんだいの むずかしさ</h2>
      <p>ビルを たてる ときの もんだいが かわるよ。まちは そのままだよ。</p>
      ${Object.entries(difficultyLabels).map(([value, label]) =>
        `<button type="button" data-difficulty="${value}" aria-pressed="${profile.difficulty === value}">${label}${profile.difficulty === value ? '（今）' : ''}</button>`).join('')}
      <button type="button">もどる</button>`;
    for (const button of dialog.querySelectorAll('[data-difficulty]')) {
      button.addEventListener('click', () => {
        onDifficulty(button.dataset.difficulty);
        showMenu();
      });
    }
    dialog.querySelector('button:last-child').addEventListener('click', showMenu);
    dialog.querySelector('[aria-pressed="true"]')?.focus();
  }

  function reflect(title, onDone, asked = true) {
    showReflection(dialog, {
      difficulty: profile.difficulty,
      title,
      onDone(answers) {
        if (answers) addNote(answers);
        onDone();
      },
    });
    if (asked) markAsked();
  }

  function viewNotebook() {
    showNotebook(dialog, getTown().notebook, {
      onWrite: () => reflect('きょうは どうだった？', viewNotebook, false),
      onBack: showMenu,
    });
  }

  function askOnOpen() {
    reflect('この前 あそんだとき、どうだった？', () => dialog.close());
  }

  async function showMusicToggle(difficulty) {
    if (!await bgm.available() || !dialog.open || !dialog.contains(difficulty)) return;
    const button = document.createElement('button');
    button.type = 'button';
    const update = () => { button.textContent = `♪ おんがく：${bgm.enabled ? 'あり' : 'なし'}`; };
    button.addEventListener('click', () => {
      bgm.setEnabled(!bgm.enabled);
      update();
    });
    update();
    difficulty.after(button);
  }

  function showMenu() {
    dialog.innerHTML = `
      <h2>メニュー</h2>
      <button type="button">きょうは おしまい</button>
      <button type="button">📝 アイデアノート</button>
      <button type="button">むずかしさ：${difficultyLabels[profile.difficulty]}</button>
      <button type="button" aria-haspopup="dialog">キャラ</button>
      <button type="button"></button>
      <button type="button">だれが遊ぶ？にもどる</button>
      <button type="button">バックアップをとる</button>
      <button type="button">バックアップからもどす</button>
      <button type="button">さいしょから</button>
      <button type="button">とじる</button>`;
    const [finish, notes, difficulty, hero, easyMove, exit, backup, restore, reset, close] = dialog.querySelectorAll('button');
    finish.addEventListener('click', () => reflect('きょうは どうだった？', onExit));
    notes.addEventListener('click', viewNotebook);
    difficulty.addEventListener('click', showDifficulty);
    void showMusicToggle(difficulty);
    hero.disabled = !onHero;
    hero.addEventListener('click', () => {
      dialog.close();
      onHero();
    });
    const easy = () => profile.easyMove ?? (profile.difficulty === 'easy');
    const updateEasy = () => { easyMove.textContent = `らくらく そうさ：${easy() ? 'あり' : 'なし'}`; };
    easyMove.addEventListener('click', () => {
      onEasyMove(!easy());
      updateEasy();
    });
    updateEasy();
    exit.addEventListener('click', onExit);
    backup.addEventListener('click', showBackup);
    restore.addEventListener('click', () => showRestore(dialog, profile, onReplace, showMenu, old => { dialog.close(); onOldTown(old); }));
    reset.addEventListener('click', () => confirmChange(dialog, '今のまちをけして、さいしょから遊びます',
      'さいしょからはじめる', () => onReplace(freshTown()), showMenu));
    close.addEventListener('click', () => dialog.close());
    close.focus();
  }

  menu.addEventListener('click', () => {
    showMenu();
    dialog.showModal();
    dialog.querySelector('button:last-child').focus();
  });
  menu.disabled = false;
  if (!remind) {
    reminder.remove();
    return { askOnOpen };
  }
  reminder.innerHTML = `
    <p>バックアップをとろう</p>
    <button type="button" class="primary">バックアップをとる</button>
    <button type="button">あとで</button>`;
  const [backup, later] = reminder.querySelectorAll('button');
  backup.addEventListener('click', () => {
    dialog.showModal();
    showBackup();
  });
  later.addEventListener('click', () => reminder.remove());
  return { askOnOpen };
}
