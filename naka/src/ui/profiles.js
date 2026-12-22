import { markExported, notebookText } from '../notes/notebook.js';
import { importText } from '../save/backup.js';
import { PROFILE_LIMIT, recommendedDifficulty, toTownSave } from '../save/save.js';
import { createStartTown } from '../world/terrain.js';
import { showHomeScreenHint } from './notices.js';

const dateFormat = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'long' });

export function freshTown(seed = Date.now()) {
  const { world, buildings, town } = createStartTown(seed);
  return toTownSave(world, buildings, 0, town);
}

export function confirmChange(panel, message, actionLabel, onConfirm, onBack) {
  panel.innerHTML = `
    <h2></h2>
    <button type="button" class="primary"></button>
    <button type="button">もどる</button>`;
  panel.querySelector('h2').textContent = message;
  const [confirm, back] = panel.querySelectorAll('button');
  confirm.textContent = actionLabel;
  confirm.addEventListener('click', onConfirm, { once: true });
  back.addEventListener('click', onBack);
  back.focus();
}

export function showRestore(panel, profile, onRestore, onBack, onOldTown) {
  panel.innerHTML = `
    <h2>バックアップからもどす</h2>
    <form>
      <label>ファイルをえらぶ<input name="file" type="file" accept=".json,application/json"></label>
      <label>または、もじをはりつける<textarea name="backup" rows="4" spellcheck="false"></textarea></label>
      <p class="form-message" role="status"></p>
      <button type="submit" class="primary">このデータを読む</button>
      <button type="button">もどる</button>
    </form>`;
  const form = panel.querySelector('form');
  const fileInput = form.elements.file;
  const backup = form.elements.backup;
  const message = form.querySelector('.form-message');
  const submit = form.querySelector('[type="submit"]');
  form.querySelector('[type="button"]').addEventListener('click', onBack);
  fileInput.addEventListener('change', () => { backup.value = ''; });
  backup.addEventListener('input', () => { fileInput.value = ''; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    submit.disabled = true;
    const file = fileInput.files[0];
    let result;
    try {
      result = importText(file ? await file.text() : backup.value);
    } catch {
      result = { ok: false };
    }
    if (!panel.isConnected || !panel.contains(form) || (panel.tagName === 'DIALOG' && !panel.open)) return;
    if (result.reason === 'old') {
      onOldTown(result.old);
      return;
    }
    if (!result.ok) {
      message.textContent = 'バックアップをよめませんでした。';
      submit.disabled = false;
      return;
    }
    confirmChange(panel, `${profile.name}のまちを、このデータでおきかえます`, 'おきかえる',
      () => onRestore(result.town), () => showRestore(panel, profile, onRestore, onBack, onOldTown));
  });
}

function showCreate(panel, onCreate, onBack) {
  panel.innerHTML = `
    <h2>あたらしくつくる</h2>
    <form>
      <label>名前（10文字まで）<input name="playerName" type="text" required autocomplete="off"></label>
      <fieldset>
        <legend>何さい？</legend>
        <div class="age-options">
          ${Array.from({ length: 12 }, (_, index) => {
            const age = index + 4;
            return `<label><input type="radio" name="age" value="${age}" required><span>${age}</span></label>`;
          }).join('')}
        </div>
      </fieldset>
      <fieldset>
        <legend>むずかしさ</legend>
        <div class="difficulty-options">
          <label><input type="radio" name="difficulty" value="easy" required><span>かんたん</span></label>
          <label><input type="radio" name="difficulty" value="normal" required><span>ふつう</span></label>
          <label><input type="radio" name="difficulty" value="hard" required><span>むずかしい</span></label>
        </div>
      </fieldset>
      <p class="form-message" role="status"></p>
      <button type="submit" class="primary">つくって遊ぶ</button>
      <button type="button">もどる</button>
    </form>`;
  const form = panel.querySelector('form');
  const message = form.querySelector('.form-message');
  form.addEventListener('change', event => {
    if (event.target.name === 'age') {
      form.elements.difficulty.value = recommendedDifficulty(Number(event.target.value));
    }
  });
  form.querySelector('[type="button"]').addEventListener('click', onBack);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const name = form.elements.playerName.value.trim();
    if (!name || [...name].length > 10) {
      message.textContent = '名前を1〜10文字で入れてね。';
      form.elements.playerName.focus();
      return;
    }
    onCreate({ name, age: Number(form.elements.age.value), difficulty: form.elements.difficulty.value });
  });
}

function profileCard(profile, label) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'profile-card';
  const name = document.createElement('strong');
  name.textContent = profile.name;
  const lastPlayed = document.createElement('span');
  const playedAt = new Date(profile.lastPlayedAt);
  if (Number.isFinite(playedAt.getTime())) lastPlayed.textContent = `さいごに遊んだ日 ${dateFormat.format(playedAt)}`;
  const action = document.createElement('span');
  action.textContent = label;
  card.append(name, lastPlayed, action);
  return card;
}

export function showProfiles(container, store, onPlay, onOldTown, { onCopyTown } = {}) {
  const screen = document.createElement('div');
  screen.className = 'profile-screen';
  screen.innerHTML = '<section class="profile-panel"></section>';
  const panel = screen.firstElementChild;
  container.replaceChildren(screen);

  function openCopyTown() {
    onCopyTown(panel, renderPanel);
  }

  function showNotebookExport() {
    panel.innerHTML = `
      <h2>📝 アイデアノートを書き出す</h2>
      <button type="button" class="primary">まだ 書き出していない分</button>
      <button type="button">ぜんぶ</button>
      <label hidden>アイデアノートの もじ<textarea rows="8" readonly></textarea></label>
      <p class="form-message" role="status"></p>
      <button type="button">もどる</button>`;
    const [unexported, everything, back] = panel.querySelectorAll('button');
    const box = panel.querySelector('textarea');
    const status = panel.querySelector('[role="status"]');
    let copiedNotes;

    function markCopied(snapshot) {
      if (snapshot.marked) return;
      snapshot.marked = true;
      let saved = true;
      for (const { profile, entries } of snapshot.groups) {
        const current = store.loadTown(profile.id);
        if (!current.ok) continue;
        const town = { ...current.town, notebook: current.town.notebook.map(entry => ({ ...entry })) };
        markExported(town, entries.map(entry => entry.id));
        if (!store.saveTown(profile.id, town).ok) saved = false;
      }
      if (copiedNotes === snapshot) {
        status.textContent = saved ? 'コピーしました。' : 'コピーできたよ。書き出した しるしは ほぞんできなかったよ。';
      }
    }

    async function writeNotes(all) {
      const groups = [];
      for (const profile of store.listProfiles()) {
        const loaded = store.loadTown(profile.id);
        if (!loaded.ok) continue;
        const entries = loaded.town.notebook.filter(entry => all || !entry.exported);
        if (entries.length) groups.push({ profile, entries });
      }
      const content = notebookText(groups, { all, now: Date.now() });
      const snapshot = { groups, content, marked: false };
      copiedNotes = snapshot;
      box.value = content;
      box.parentElement.hidden = !content;
      status.textContent = content ? '' : 'まだ 書き出して いない ものは ないよ';
      if (!content) return;

      try {
        await navigator.clipboard.writeText(content);
        markCopied(snapshot);
      } catch {
        if (copiedNotes !== snapshot || !panel.contains(box)) return;
        box.focus();
        box.select();
        status.textContent = 'このもじをコピーしてね。';
      }
    }

    box.addEventListener('copy', event => {
      if (!event.clipboardData || !copiedNotes?.content) return;
      event.clipboardData.setData('text/plain', copiedNotes.content);
      event.preventDefault();
      markCopied(copiedNotes);
    });
    unexported.addEventListener('click', () => writeNotes(false));
    everything.addEventListener('click', () => writeNotes(true));
    back.addEventListener('click', renderPanel);
    unexported.focus();
  }

  function renderPanel() {
    panel.innerHTML = '<h1>だれが遊ぶ？</h1>';
    if (!store.available()) {
      const warning = document.createElement('p');
      warning.className = 'screen-notice';
      warning.textContent = 'この画面ではほぞんできません';
      panel.append(warning);
    }
    showHomeScreenHint(panel);
    const profiles = store.listProfiles();
    const cards = document.createElement('div');
    cards.className = 'profile-cards';
    let hasNotes = false;
    for (const profile of profiles) {
      const saved = store.loadTown(profile.id);
      if (saved.ok && saved.town.notebook.length) hasNotes = true;
      const unreadable = !saved.ok && !['missing', 'old'].includes(saved.reason);
      const card = profileCard(profile, unreadable ? 'よめませんでした。バックアップからもどす' : '遊ぶ');
      card.addEventListener('click', () => {
        const loaded = store.loadTown(profile.id);
        if (loaded.reason === 'old') {
          onOldTown(profile, loaded.old);
          return;
        }
        if (!loaded.ok && loaded.reason !== 'missing') {
          showRestore(panel, profile, town => {
            store.saveTown(profile.id, town);
            onPlay(profile, town);
          }, renderPanel, old => onOldTown(profile, old));
          return;
        }
        const town = loaded.town ?? freshTown(profile.createdAt);
        if (!loaded.ok) store.saveTown(profile.id, town);
        onPlay(profile, town);
      });
      cards.append(card);
    }
    if (profiles.length) panel.append(cards);
    if (onCopyTown) {
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.textContent = 'ゲームの まちを うつす';
      copy.addEventListener('click', openCopyTown);
      panel.append(copy);
    }
    if (profiles.length < PROFILE_LIMIT) {
      const create = document.createElement('button');
      create.type = 'button';
      create.className = 'primary';
      create.textContent = 'あたらしくつくる';
      create.addEventListener('click', () => showCreate(panel, details => {
        if (store.listProfiles().length >= PROFILE_LIMIT) {
          renderPanel();
          return;
        }
        const profile = store.createProfile(details);
        const town = freshTown(profile.createdAt);
        store.saveTown(profile.id, town);
        onPlay(profile, town);
      }, renderPanel));
      panel.append(create);
    }
    if (hasNotes) {
      const exportNotes = document.createElement('button');
      exportNotes.type = 'button';
      exportNotes.textContent = '📝 アイデアノートを書き出す';
      exportNotes.addEventListener('click', showNotebookExport);
      panel.append(exportNotes);
    }
  }

  renderPanel();
  return openCopyTown;
}
