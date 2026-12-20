import { plainRuby } from '../quiz/ruby.js';
import { hairColors, shirtColors } from '../render/people.js';

export const toolNames = {
  grass: '草', road: '道', water: '水', house: '家', tree: '木',
  tower: 'ビル', shop: 'お店', park: '公園',
  sawmill: 'せいざいじょ', quarry: '石切り場', claypit: 'ねん土ほり場',
  kiln: 'かまど', sandpit: 'すなほり場', workbench: '作業台', school: '学校',
  farm: '畑', fishport: 'ぎょこう', ranch: 'ぼくじょう', orchard: 'かじゅえん', apiary: 'ようほうじょう', flower: '花',
  dig: 'ほる どうぐ', mine: 'こう山', brickworks: 'れんが工場', glassworks: 'ガラス工場',
  bakery: 'パン工場', saltpan: 'えんでん',
};
const noResident = '家を たてると まちに 人が ひっこして くるよ';

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function portrait(resident) {
  const face = element('span', '', 'quest-face');
  face.setAttribute('aria-hidden', 'true');
  face.style.setProperty('--shirt', shirtColors[resident.look.shirt]);
  face.style.setProperty('--hair', hairColors[resident.look.hair]);
  return face;
}

function progress({ quest, current, target, done }, itemName) {
  const { type, item, target: kind } = quest.condition;
  const label = item ? itemName(item) : {
    connected: '道', bridge: 'はし', population: '人口', harvest: '★', dug: 'ほった 数', found: '見つけた 数',
  }[type]
    ?? toolNames[kind];
  const detail = element('span', `${label} ${Math.min(current, target)}/${target}`, 'quest-progress');
  if (done) detail.append(element('strong', 'できた！', 'quest-done'));
  return detail;
}

export function bindQuests(screen, { getState, getItemName, onLetter, onClaim, signal }) {
  const button = screen.querySelector('#quests-open');
  const count = screen.querySelector('#quest-count');
  const level = screen.querySelector('#town-level');
  const population = screen.querySelector('#town-population');
  const dialog = screen.querySelector('#quest-list');
  const list = screen.querySelector('#quest-entries');
  const letter = screen.querySelector('#quest-letter');
  const contents = screen.querySelector('#quest-letter-body');
  let listVersion;
  let active;

  function update() {
    const state = getState();
    level.textContent = `レベル${state.level}${state.remaining === null ? (state.loading ? '' : '　ぜんぶ クリア！') : `　あと${state.remaining}つ`}`;
    population.textContent = `人口 ${state.population}人`;
    count.textContent = state.entries.length;
    if (dialog.open) updateList(state);
    if (active) {
      const entry = state.entries.find(item => item.questId === active.questId);
      if (!entry || entry.residentId !== active.residentId) closeLetter();
      else updateLetterProgress(entry);
    }
  }

  function closeLetter() {
    active = undefined;
    letter.hidden = true;
    onLetter();
  }

  function showLetter(...nodes) {
    contents.replaceChildren(...nodes);
    letter.hidden = false;
  }

  function choose(questId, focus) {
    const entry = getState().entries.find(item => item.questId === questId);
    if (!entry) return;
    const { resident, quest, done } = entry;
    active = undefined;
    if (!resident) {
      onLetter();
      showLetter(element('p', noResident));
      return;
    }
    onLetter(entry, focus);
    const sender = element('div', '', 'quest-sender');
    sender.append(portrait(resident), element('strong', `${resident.name}さん`));
    const events = done ? onClaim(questId) : [];
    if (events.length) {
      const nodes = [sender, element('p', 'ありがとう！')];
      const levelUp = events.find(event => event.type === 'levelUp');
      if (levelUp && getState().remaining === null) {
        nodes.push(element('strong', 'ぜんぶ クリア！', 'quest-level-up'));
      } else if (levelUp) {
        nodes.push(element('strong', `まちが レベル${levelUp.level}に なった！`, 'quest-level-up'));
        for (const tool of levelUp.unlock) {
          nodes.push(element('p', `${toolNames[tool]}が つかえるように なったよ`));
        }
        if (levelUp.expand) nodes.push(element('p', '土地が 広がったよ'));
      }
      showLetter(...nodes);
    } else {
      const detail = element('div');
      const complete = element('button', 'できたよ');
      complete.type = 'button';
      complete.addEventListener('click', () => choose(questId, false));
      active = { questId, residentId: entry.residentId, detail, complete, version: '' };
      const required = quest.required ? [element('strong', 'かならず', 'quest-required')] : [];
      showLetter(sender, ...required, element('p', plainRuby(quest.text)),
        element('strong', plainRuby(quest.goal)), detail, complete);
      updateLetterProgress(entry);
    }
  }

  function updateLetterProgress(entry) {
    const name = entry.quest.condition.item && getItemName(entry.quest.condition.item);
    const version = JSON.stringify([entry.current, entry.target, entry.done, name]);
    if (version === active.version) return;
    active.version = version;
    active.detail.replaceChildren(progress(entry, getItemName));
    active.complete.hidden = !entry.done;
  }

  function showResident(id) {
    const entry = getState().entries.find(item => item.residentId === id);
    if (!entry) return false;
    choose(entry.questId, true);
    return true;
  }

  function updateList({ entries, population, loading, remaining }) {
    const version = JSON.stringify([loading, population === 0, remaining === null,
      entries.map(({ questId, residentId, done, current, quest }) =>
        [questId, residentId, done, current, quest.condition.item && getItemName(quest.condition.item)])]);
    if (version === listVersion) return;
    listVersion = version;
    const focusedId = document.activeElement?.dataset.questId;
    if (!entries.length) {
      list.replaceChildren(element('p', loading ? 'いらいを よんでいるよ'
        : remaining === null ? 'すごい！ いまの いらいを ぜんぶ かいけつしたよ。つぎの いらいを まっててね'
        : population === 0 ? noResident : '今は いらいが ないよ'));
    } else {
      const ordered = [...entries].sort((a, b) => Number(Boolean(b.quest.required)) - Number(Boolean(a.quest.required)));
      list.replaceChildren(...ordered.map(entry => {
        const row = element('button', '', 'quest-entry');
        row.type = 'button';
        row.dataset.questId = entry.questId;
        const { resident, quest } = entry;
        if (resident) row.append(portrait(resident));
        const copy = element('span', '', 'quest-copy');
        if (quest.required) copy.append(element('strong', 'かならず', 'quest-required'));
        copy.append(element('strong', resident ? `${resident.name}さん` : noResident),
          element('span', plainRuby(quest.goal)));
        if (resident) copy.append(progress(entry, getItemName));
        row.append(copy);
        row.addEventListener('click', () => {
          dialog.close();
          choose(entry.questId, true);
        });
        return row;
      }));
    }
    if (focusedId) {
      const focused = [...list.children].find(row => row.dataset.questId === focusedId);
      (focused ?? screen.querySelector('#quest-list-close')).focus();
    }
  }

  button.addEventListener('click', () => {
    closeLetter();
    updateList(getState());
    dialog.showModal();
  }, { signal });

  screen.querySelector('#quest-list-close').addEventListener('click', () => dialog.close(), { signal });
  screen.querySelector('#quest-letter-close').addEventListener('click', closeLetter, { signal });

  return {
    update, showResident, closeLetter,
    showGuide: () => showLetter(element('p', 'まちの 人の こまりごとを かいけつしよう！『いらい』を おしてね')),
  };
}
