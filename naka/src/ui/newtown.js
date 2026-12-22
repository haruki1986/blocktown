import { downloadBackup } from '../save/backup.js';

export function showNewTown(container, { profile, old, kept = true, onStart, onBack }) {
  const screen = document.createElement('div');
  screen.className = 'profile-screen';
  screen.innerHTML = `
    <section class="profile-panel new-town-panel">
      <h1>あたらしい まちづくりが はじまるよ！</h1>
      <p>まえの まちは とっておくね</p>
      <p class="form-message" role="status"></p>
      <button type="button">まえの まちを ファイルに する</button>
      <button type="button" class="primary">あたらしい まちで はじめる</button>
      <button type="button">もどる</button>
    </section>`;
  const status = screen.querySelector('[role="status"]');
  if (!kept) status.textContent = 'まえの まちを ほぞんできません。ファイルに してね。';
  const [download, start, back] = screen.querySelectorAll('button');
  download.addEventListener('click', () => {
    try {
      downloadBackup(profile, old);
    } catch {
      status.textContent = 'ファイルを 作れませんでした。';
    }
  });
  start.addEventListener('click', onStart, { once: true });
  back.hidden = !onBack;
  if (onBack) back.addEventListener('click', onBack);
  container.replaceChildren(screen);
  download.focus();
}
