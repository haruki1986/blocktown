import { markExported, notebookText } from '../notes/notebook.js';
import { downloadBackup, downloadJson, importText } from '../save/backup.js';
import { exportAll, hasMainData, readAll } from '../save/keep-all.js';
import { PROFILE_LIMIT, recommendedDifficulty, SaveStore, TOWN_KEY_PREFIX, toTownSave } from '../save/save.js';
import { createStartTown } from '../world/terrain.js';
import { openOldGame, profileCard, showCopyFailure, showTownChoice } from './copy-town.js';
import { showHomeScreenHint } from './notices.js';

export function freshTown(seed = Date.now()) {
  const { world, buildings, town } = createStartTown(seed);
  return toTownSave(world, buildings, 0, town);
}

export function confirmChange(panel, message, actionLabel, onConfirm, onBack, backLabel = 'もどる') {
  panel.innerHTML = `
    <h2></h2>
    <button type="button" class="primary"></button>
    <button type="button"></button>`;
  panel.querySelector('h2').textContent = message;
  const [confirm, back] = panel.querySelectorAll('button');
  confirm.textContent = actionLabel;
  back.textContent = backLabel;
  confirm.addEventListener('click', onConfirm, { once: true });
  back.addEventListener('click', onBack);
  back.focus();
}

function confirmTownReplacement(panel, profile, town, replacement, sourceLabel, onConfirm, onBack) {
  confirmChange(panel, `${profile.name}の 中に入る まち（レベル${town?.level ?? '？'}）は おわって、${sourceLabel}（レベル${replacement}）の つづきに なるよ`,
    `${sourceLabel}に する`, onConfirm, onBack);
  const backup = document.createElement('button');
  backup.type = 'button';
  backup.textContent = '中に入る まちの バックアップをとる';
  backup.disabled = !town;
  if (town) backup.addEventListener('click', () => downloadBackup(profile, town));
  const [, back] = panel.querySelectorAll('button');
  back.before(backup);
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
      message.textContent = result.reason === 'all'
        ? 'みんなの まちの ファイルだよ。『だれが遊ぶ？』の『おうちの人へ』で よんでね'
        : 'バックアップをよめませんでした。';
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

export function showProfiles(container, store, onPlay, onOldTown, { base, mainTowns, onMainTown, onSmallTown, message } = {}) {
  const screen = document.createElement('div');
  screen.className = 'profile-screen';
  screen.innerHTML = '<section class="profile-panel"></section>';
  const panel = screen.firstElementChild;
  container.replaceChildren(screen);

  function copyTown(id, onCopied, onBack, source) {
    const result = onMainTown(id, source);
    if (result.ok) onCopied(result.profile);
    else showCopyFailure(panel, { reason: result.reason, onSmallTown, onBack });
  }

  function playCopy(profile) {
    const loaded = store.loadTown(profile.id);
    if (loaded.ok) onPlay(profile, loaded.town);
    else showCopyFailure(panel, { reason: loaded.reason, onSmallTown, onBack: renderPanel });
  }

  function replaceTown(entry, profile, town, onCopied, onBack) {
    confirmTownReplacement(panel, profile, town, entry.level ?? '？', 'まえの まち',
      () => copyTown(entry.id, onCopied, onBack), onBack);
  }

  function openCopyTown() {
    panel.innerHTML = `
      <h1>まえの まちから やりなおす</h1>
      <div class="profile-cards"></div>
      <button type="button">もどる</button>`;
    const cards = panel.querySelector('.profile-cards');
    const back = panel.querySelector('button');
    const profiles = store.listProfiles();
    for (const entry of mainTowns()) {
      const profile = profiles.find(profile => profile.id === entry.id);
      if (!profile) continue;
      const card = profileCard(entry, `レベル${entry.level ?? '？'}`);
      card.addEventListener('click', () => {
        const latest = mainTowns().find(player => player.id === entry.id);
        if (!latest) {
          openCopyTown();
          return;
        }
        replaceTown(latest, profile, store.loadTown(profile.id).town, () => showDone('うつしたよ'), openCopyTown);
      });
      cards.append(card);
    }
    back.addEventListener('click', showParentMenu);
    (cards.firstElementChild ?? back).focus();
  }

  function keptProfiles() {
    return store.listProfiles().filter(profile => store.loadKept(profile.id).reason !== 'missing');
  }

  function showKeptTowns(message = '') {
    panel.innerHTML = `
      <h1>おきかえる まえの まちに もどす</h1>
      <div class="profile-cards"></div>
      <p class="form-message" role="status"></p>
      <button type="button">もどる</button>`;
    const cards = panel.querySelector('.profile-cards');
    const back = panel.querySelector('button');
    panel.querySelector('.form-message').textContent = message;
    for (const profile of keptProfiles()) {
      const kept = store.loadKept(profile.id);
      const card = profileCard(kept.kept?.profile ?? profile, `レベル${kept.town?.level ?? '？'}`);
      card.addEventListener('click', () => {
        const saved = store.loadKept(profile.id);
        const town = store.loadTown(profile.id).town;
        if (!saved.ok || !town) {
          showKeptTowns('まちを よめなかったよ');
          return;
        }
        confirmChange(panel, `${profile.name}の いまの まち（レベル${town.level}）と、おきかえる まえの まち（レベル${saved.town.level}）を いれかえるよ`,
          'いれかえる', () => {
            const result = store.swapKept(base, profile.id);
            showKeptTowns(result.ok ? 'まちを いれかえたよ' : 'まちを いれかえられなかったよ');
          }, () => showKeptTowns());
      });
      cards.append(card);
    }
    back.addEventListener('click', showParentMenu);
    (cards.firstElementChild ?? back).focus();
  }

  function showDone(message) {
    renderPanel();
    const status = document.createElement('p');
    status.className = 'form-message';
    status.setAttribute('role', 'status');
    status.textContent = message;
    panel.querySelector('h1').after(status);
  }

  function showFileTowns(source) {
    const file = new SaveStore(source);
    panel.innerHTML = `
      <h1>もどす まちを えらぶ</h1>
      <div class="profile-cards"></div>
      <button type="button">もどる</button>`;
    const cards = panel.querySelector('.profile-cards');
    const back = panel.querySelector('button');
    const showAgain = () => showFileTowns(source);
    for (const profile of file.listProfiles()) {
      const town = file.loadTown(profile.id).town;
      const card = profileCard(profile, `レベル${town?.level ?? '？'}`);
      const restore = () => copyTown(profile.id, () => showDone('もどしたよ'), showAgain, source);
      card.addEventListener('click', () => {
        const own = store.listProfiles().find(player => player.id === profile.id);
        const loaded = store.loadTown(profile.id);
        const main = mainTowns?.().find(entry => entry.id === profile.id);
        if (town && loaded.reason !== 'missing') {
          confirmTownReplacement(panel, own ?? profile, loaded.town, town.level, 'ファイルの まち', restore, showAgain);
        } else if (town && main?.level != null && main.lastPlayedAt > profile.lastPlayedAt) {
          confirmChange(panel, `この たんまつの まえの まち（レベル${main.level}）の ほうが 新しいよ。ファイルの まち（レベル${town.level}）に する？`,
            'ファイルの まちに する', restore, showAgain);
        } else restore();
      });
      cards.append(card);
    }
    if (!cards.firstElementChild) cards.textContent = 'ファイルに まちが 見つからなかったよ';
    back.addEventListener('click', showParentMenu);
    (cards.firstElementChild ?? back).focus();
  }

  function pickerPeople(entries = mainTowns?.() ?? []) {
    const people = [
      ...store.listProfiles().map(profile => ({ profile, oldOnly: false })),
      ...entries.filter(entry => !entry.copied).map(profile => ({ profile, oldOnly: true })),
    ];
    return people.map(person => ({
      ...person,
      fromMain: (person.oldOnly || person.profile.mainSeen !== undefined)
        && people.some(other => other !== person && other.profile.name === person.profile.name),
    }));
  }

  function showDeleteTowns(message = '') {
    const people = pickerPeople();
    if (!people.length) {
      if (message) showDone(message);
      else showParentMenu();
      return;
    }
    panel.innerHTML = `
      <h1>どの まちを けす？</h1>
      <p class="form-message" role="status"></p>
      <div class="profile-cards"></div>
      <button type="button">もどる</button>`;
    const cards = panel.querySelector('.profile-cards');
    const back = panel.querySelector('button');
    panel.querySelector('.form-message').textContent = message;
    const main = base ? new SaveStore(base) : undefined;
    for (const { profile, oldOnly, fromMain } of people) {
      const saved = oldOnly ? main?.loadTown(profile.id) : store.loadTown(profile.id);
      const level = (saved?.town ?? saved?.old)?.level;
      const card = profileCard(profile, `レベル${level ?? '？'}`, fromMain);
      card.addEventListener('click', () => confirmDeleteTown(profile, oldOnly));
      cards.append(card);
    }
    back.addEventListener('click', showParentMenu);
    cards.firstElementChild.focus();
  }

  function confirmDeleteTown(profile, oldOnly) {
    const { id, name } = profile;
    const main = base ? new SaveStore(base) : undefined;
    const old = main?.loadTown(id);
    const own = store.loadTown(id);
    const towns = [];
    if (own.reason !== 'missing') {
      towns.push({ label: '中に入る まち', backupLabel: '中に入る まち', town: own.town ?? own.old, player: profile });
    }
    if (old && old.reason !== 'missing') {
      const oldProfile = main.listProfiles().find(player => player.id === id);
      towns.push({ label: 'まえの ゲームの まち', backupLabel: 'まえの まち', town: old.town ?? old.old, player: oldProfile ?? profile });
    }
    const labels = towns.map(({ label, town }) => `${label}（レベル${town?.level ?? '？'}）`);
    if (!labels.length) labels.push(oldOnly ? 'まえの ゲームの まち（レベル？）' : '中に入る まち（レベル？）');
    const back = () => showDeleteTowns();
    confirmChange(panel, `${name}の まちを ぜんぶ けすよ`, 'つぎへ', () => {
      confirmChange(panel, `ほんとうに ${name}の まちを けす？`, 'けす', () => {
        const result = store.deletePerson(base, id);
        showDeleteTowns(result.ok ? `${name}の まちを けしたよ` : 'けせなかったよ。まちは のこっているか、たしかめてね');
      }, back, 'けさない');
      const [remove, stay] = panel.querySelectorAll('button');
      remove.className = '';
      stay.className = 'primary';
    }, back);
    const next = panel.querySelector('button');
    const warning = document.createElement('p');
    warning.textContent = `${labels.join('と、')}が なくなるよ。けすと、もとに もどせないよ`;
    next.before(warning);
    for (const { backupLabel, town, player } of towns) {
      if (!town) continue;
      const backup = document.createElement('button');
      backup.type = 'button';
      backup.textContent = `${backupLabel}の バックアップをとる`;
      backup.addEventListener('click', () => downloadBackup(player, town));
      next.before(backup);
    }
  }

  function showParentMenu() {
    const canExport = hasMainData(base);
    const hasTowns = hasMainData(base, TOWN_KEY_PREFIX);
    const entries = mainTowns?.() ?? [];
    const canCopy = entries.some(entry => entry.copied);
    const canSwap = base && keptProfiles().length > 0;
    const canDelete = pickerPeople(entries).length > 0;
    panel.innerHTML = `
      <h1>おうちの人へ</h1>
      <p>${hasTowns ? 'まえの ゲームの まちは、この たんまつに そのまま のこっています。'
        : 'この たんまつには、まえの ゲームの まちが 見つかりません。'}</p>
      <p>いまの まちは、遊んでいる ときの メニューの『バックアップをとる』で のこせます。</p>
      ${canExport ? '<button type="button">まえの まちを ぜんぶ ファイルに のこす</button>' : ''}
      <button type="button">ファイルから もどす</button>
      ${canCopy ? '<button type="button" id="copy-main">まえの まちから やりなおす</button>' : ''}
      ${canSwap ? '<button type="button" id="swap-kept">おきかえる まえの まちに もどす</button>' : ''}
      <button type="button" id="open-old-game">まえの ゲームを ひらく</button>
      ${canDelete ? '<button type="button" id="delete-town">まちを けす</button>' : ''}
      <p class="form-message" role="status"></p>
      <button type="button">もどる</button>`;
    const buttons = [...panel.querySelectorAll('button')];
    const keep = canExport ? buttons.shift() : undefined;
    const [restore] = buttons;
    const back = buttons.at(-1);
    panel.querySelector('#copy-main')?.addEventListener('click', openCopyTown);
    panel.querySelector('#swap-kept')?.addEventListener('click', () => showKeptTowns());
    panel.querySelector('#delete-town')?.addEventListener('click', () => showDeleteTowns());
    const message = panel.querySelector('.form-message');
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.hidden = true;
    panel.append(input);
    keep?.addEventListener('click', () => {
      try {
        downloadJson(exportAll(base), 'blocktown-all');
        message.textContent = 'ファイルを つくったよ';
      } catch {
        message.textContent = 'ファイルを つくれなかったよ';
      }
    });
    restore.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (!file) return;
      input.value = '';
      restore.disabled = true;
      message.textContent = '';
      let result;
      try {
        result = readAll(await file.text());
      } catch {
        result = { ok: false };
      }
      if (!panel.isConnected || !panel.contains(input)) return;
      if (result.ok) {
        showFileTowns(result.source);
        return;
      }
      restore.disabled = false;
      message.textContent = result.reason === 'single'
        ? '1人分の ファイルだよ。その人で 遊んで、メニューの『バックアップからもどす』で よんでね。名前が ない ときは、先に『あたらしくつくる』を してね'
        : 'ファイルを よめなかったよ';
    });
    panel.querySelector('#open-old-game').addEventListener('click', openOldGame);
    back.addEventListener('click', renderPanel);
    (keep ?? restore).focus();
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
    const people = pickerPeople();
    const cards = document.createElement('div');
    cards.className = 'profile-cards';
    let hasNotes = false;
    for (const { profile, oldOnly, fromMain } of people) {
      if (oldOnly) {
        const card = profileCard(profile, profile.level === null ? '遊ぶ' : `レベル${profile.level}　遊ぶ`, fromMain);
        card.addEventListener('click', () => {
          // 別の画面で先に写していたら、その街を消さない
          if (store.listProfiles().some(player => player.id === profile.id)) renderPanel();
          else copyTown(profile.id, playCopy, renderPanel);
        });
        cards.append(card);
        continue;
      }
      const saved = store.loadTown(profile.id);
      if (saved.ok && saved.town.notebook.length) hasNotes = true;
      const unreadable = !saved.ok && !['missing', 'old'].includes(saved.reason);
      const label = saved.ok ? `レベル${saved.town.level}　遊ぶ` : '遊ぶ';
      const card = profileCard(profile, unreadable ? 'よめませんでした。バックアップからもどす' : label,
        fromMain);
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
        const entry = mainTowns?.().find(entry => entry.id === profile.id);
        if (!loaded.ok && entry && entry.level !== null) {
          copyTown(entry.id, playCopy, renderPanel);
          return;
        }
        const town = loaded.town ?? freshTown(profile.createdAt);
        if (!loaded.ok) store.saveTown(profile.id, town);
        if (loaded.ok && entry?.changed && entry.level !== null) {
          const choose = () => showTownChoice(panel, {
            main: entry,
            own: { ...profile, level: town.level },
            onMain: () => replaceTown(entry, profile, town, playCopy, choose),
            onOwn() {
              const updated = { ...profile, mainSeen: entry.mainSeen };
              store.updateProfile(updated);
              onPlay(updated, town);
            },
            onBack: renderPanel,
          });
          choose();
        } else onPlay(profile, town);
      });
      cards.append(card);
    }
    if (cards.firstElementChild) panel.append(cards);
    if (people.length < PROFILE_LIMIT) {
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
    } else {
      const full = document.createElement('p');
      full.textContent = 'いまは 6人 いっぱいだよ。『おうちの人へ』の『まちを けす』で へらせるよ';
      panel.append(full);
    }
    if (hasNotes) {
      const exportNotes = document.createElement('button');
      exportNotes.type = 'button';
      exportNotes.textContent = '📝 アイデアノートを書き出す';
      exportNotes.addEventListener('click', showNotebookExport);
      panel.append(exportNotes);
    }
    const parentMenu = document.createElement('button');
    parentMenu.type = 'button';
    parentMenu.className = 'parent-menu';
    parentMenu.textContent = 'おうちの人へ';
    parentMenu.addEventListener('click', showParentMenu);
    panel.append(parentMenu);
  }

  if (message) showDone(message);
  else renderPanel();
}
