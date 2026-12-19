import { downloadBackup, exportText } from '../save/backup.js';
import { confirmChange, freshTown, showRestore } from './profiles.js';

export function bindTownMenu(container, { profile, getTown, onExit, onBackup, onReplace, remind }) {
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

  function showMenu() {
    dialog.innerHTML = `
      <h2>メニュー</h2>
      <button type="button">だれが遊ぶ？にもどる</button>
      <button type="button">バックアップをとる</button>
      <button type="button">バックアップからもどす</button>
      <button type="button">さいしょから</button>
      <button type="button">とじる</button>`;
    const [exit, backup, restore, reset, close] = dialog.querySelectorAll('button');
    exit.addEventListener('click', onExit);
    backup.addEventListener('click', showBackup);
    restore.addEventListener('click', () => showRestore(dialog, profile, onReplace, showMenu));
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
    return;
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
}
