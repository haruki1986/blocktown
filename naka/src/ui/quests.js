import { appendRuby, plainRuby } from '../quiz/ruby.js';
import { NEW_BUILDING_KINDS } from '../world/structures.js';
import { metricNames, workText } from './economy.js';

export const toolNames = {
  grass: '草', road: '道', water: '水', house: '家', tree: '木',
  wall: 'かべ', window: 'まど', roof: 'やね', kilnBrick: 'れんが',
  tower: 'ビル', shop: 'お店', park: '公園',
  sawmill: 'せいざいじょ', quarry: '石切り場', claypit: 'ねん土ほり場',
  kiln: 'かまど', sandpit: 'すなほり場', workbench: '作業台', school: '学校',
  farm: '畑', fishport: 'ぎょこう', ranch: 'ぼくじょう', orchard: 'かじゅえん', apiary: 'ようほうじょう', flower: '花',
  dig: 'ほる どうぐ', mine: 'こう山', brickworks: 'れんが工場', glassworks: 'ガラス工場',
  bakery: 'パン工場', saltpan: 'えんでん',
  gomibako: 'ゴミばこ', collection: 'ゴミ{収集所|しゅうしゅうじょ}', recycle: 'リサイクルセンター',
  busstop: 'バスてい', signal: 'しんごう',
  levee: '{堤防|ていぼう}', pond: '遊水地',
  hospital: '病院', purifier: '{浄水場|じょうすいじょう}', thermal: '火力発電所', solar: '太陽光パネル', windmill: '風車',
};
const buildingTools = new Set(['house', 'tree', 'tower', 'shop', 'park', ...NEW_BUILDING_KINDS]);
const buildingConditions = new Set(['working', 'count', 'near', 'connected']);

export function questTool({ type, target }) {
  return buildingConditions.has(type) && buildingTools.has(target) ? target : null;
}

export function questMetric({ type, name }) {
  if (type === 'metric') return name;
  return type === 'flooded' ? 'flood' : null;
}

const noResident = '家を たてると まちに 人が ひっこして くるよ';

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function floodedProgressText(current, target) {
  return current === null ? 'まだ 大雨が ふって いないよ'
    : `この前の 大雨で つかった たてもの ${current}こ（めあて ${target}こ いか）${current > target ? '。つぎに まちを ひらくと、また 大雨が くるよ' : ''}`;
}

function progressText({ quest, current, target }, itemName) {
  const { type, name, item, target: kind } = quest.condition;
  if (type === 'flooded') return floodedProgressText(current, target);
  if (type === 'metric') return `いまの ${metricNames[name]} ${current ?? '－'}（めあて ${target}より 下）`;
  const label = item ? itemName(item) : {
    connected: '道', bridge: 'はし', population: '人口', harvest: '★', dug: 'ほった 数', found: '見つけた 数',
  }[type]
    ?? plainRuby(toolNames[kind] ?? '');
  return `${label} ${Math.min(current, target)}/${target}`;
}

function progress(entry, itemName) {
  const detail = element('span', progressText(entry, itemName), 'quest-progress');
  if (entry.done) detail.append(element('strong', 'できた！', 'quest-done'));
  return detail;
}

function questBadge(quest) {
  if (quest.recur) return [element('strong', 'また', 'quest-recur')];
  if (quest.required) return [element('strong', 'かならず', 'quest-required')];
  return [];
}

export function bindQuests(screen, {
  getState, getItemName, getWorkplace, onLetter, onClaim, onBuild, onWhy, hasMetric, onDig,
  getEasy, getUnlocked, getFace, signal,
}) {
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

  function portrait(resident) {
    const face = element('span', '', 'quest-face');
    face.setAttribute('aria-hidden', 'true');
    getFace?.(resident.id).then(url => { if (url) face.style.backgroundImage = `url(${url})`; });
    return face;
  }

  function update() {
    const state = getState();
    level.textContent = `レベル${state.level}${state.remaining === null ? (state.loading ? '' : '　ぜんぶ クリア！') : `　あと${state.remaining}つ`}`;
    population.textContent = `人口 ${state.population}人`;
    count.textContent = state.entries.length;
    if (dialog.open) updateList(state);
    if (active) {
      const entry = state.entries.find(item => item.questId === active.questId);
      if (!entry || entry.residentId !== active.residentId || (active.residentId != null && !entry.resident)) closeLetter();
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
    if (!resident && quest.condition.type !== 'metric') {
      onLetter(undefined, focus);
      showLetter(element('p', noResident));
      return;
    }
    onLetter(resident ? entry : undefined, focus);
    const sender = element('div', '', 'quest-sender');
    const work = element('span');
    if (resident) {
      const name = element('span');
      name.append(element('strong', `${resident.name}さん`), element('br'), work);
      sender.append(portrait(resident), name);
      appendRuby(work, workText(getWorkplace(resident.id)));
    } else sender.append(element('strong', 'まちの 人から'));
    const events = done ? onClaim(questId) : [];
    if (events.length) {
      const nodes = [sender, ...questBadge(quest), element('p', 'ありがとう！')];
      const levelUp = events.find(event => event.type === 'levelUp');
      if (levelUp && getState().remaining === null) {
        nodes.push(element('strong', 'ぜんぶ クリア！', 'quest-level-up'));
      } else if (levelUp) {
        nodes.push(element('strong', `まちが レベル${levelUp.level}に なった！`, 'quest-level-up'));
        for (const tool of levelUp.unlock) {
          const unlocked = element('p');
          appendRuby(unlocked, `${toolNames[tool]}が つかえるように なったよ`);
          nodes.push(unlocked);
        }
        if (levelUp.expand) nodes.push(element('p', '土地が 広がったよ'));
      }
      showLetter(...nodes);
    } else {
      const detail = element('div');
      const complete = element('button', 'できたよ');
      complete.type = 'button';
      complete.addEventListener('click', () => choose(questId, false));
      const kind = questTool(quest.condition);
      const build = kind && onBuild && getEasy && getUnlocked ? element('button') : null;
      if (build) {
        build.type = 'button';
        appendRuby(build, `${toolNames[kind]}を たてる`);
        build.addEventListener('click', () => {
          closeLetter();
          onBuild(kind);
        });
      }
      const metric = questMetric(quest.condition);
      const why = metric && onWhy && hasMetric ? element('button', 'なぜ？') : null;
      if (why) {
        why.type = 'button';
        why.setAttribute('aria-haspopup', 'dialog');
        why.addEventListener('click', () => {
          why.focus({ preventScroll: true });
          onWhy(metric);
        });
      }
      const digging = quest.condition.type === 'dug' || quest.condition.type === 'found';
      const dig = digging && onDig && getEasy && getUnlocked ? element('button', 'ほりに 行く') : null;
      if (dig) {
        dig.type = 'button';
        dig.addEventListener('click', onDig);
      }
      const digNote = digging ? element('p', '岩山は 🗺️で さがせるよ') : null;
      active = { questId, residentId: entry.residentId, detail, complete, work, kind, build,
        metric, why, dig, digNote, version: '' };
      showLetter(sender, ...questBadge(quest), element('p', plainRuby(quest.text)),
        element('strong', plainRuby(quest.goal)), ...(digNote ? [digNote] : []), detail,
        ...[complete, build, why, dig].filter(Boolean));
      updateLetterProgress(entry);
    }
  }

  function updateLetterProgress(entry) {
    const name = entry.quest.condition.item && getItemName(entry.quest.condition.item);
    const workplace = entry.resident && getWorkplace(entry.residentId);
    const showBuild = Boolean(active.build && !entry.done && getEasy() && getUnlocked().has(active.kind));
    const showWhy = Boolean(active.why && !entry.done && hasMetric(active.metric));
    const showDig = Boolean(active.dig && !entry.done && getEasy() && getUnlocked().has('dig'));
    const version = JSON.stringify([entry.current, entry.target, entry.done, name, workplace, showBuild, showWhy, showDig]);
    if (version === active.version) return;
    active.version = version;
    if (entry.resident) {
      active.work.replaceChildren();
      appendRuby(active.work, workText(workplace));
    }
    active.detail.replaceChildren(progress(entry, getItemName));
    active.complete.hidden = !entry.done;
    if (active.build) active.build.hidden = !showBuild;
    if (active.why) active.why.hidden = !showWhy;
    if (active.dig) active.dig.hidden = !showDig;
    if (active.digNote) active.digNote.hidden = showDig || entry.done;
  }

  function showResident(id) {
    const entry = getState().entries.find(item => item.residentId === id);
    if (!entry) return false;
    choose(entry.questId, true);
    return true;
  }

  function updateList({ entries, population, loading, remaining }) {
    const version = JSON.stringify([loading, population === 0, remaining === null,
      entries.map(({ questId, residentId, resident, done, current, quest }) =>
        [questId, residentId, Boolean(resident), done, current, quest.condition.item && getItemName(quest.condition.item)])]);
    if (version === listVersion) return;
    listVersion = version;
    const focused = document.activeElement?.dataset;
    if (!entries.length) {
      list.replaceChildren(element('p', loading ? 'いらいを よんでいるよ'
        : remaining === null ? 'すごい！ いまの いらいを ぜんぶ かいけつしたよ。つぎの いらいを まっててね'
        : population === 0 ? noResident : '今は いらいが ないよ'));
    } else {
      const ordered = [...entries].sort((a, b) => Number(Boolean(b.quest.required)) - Number(Boolean(a.quest.required)));
      list.replaceChildren(...ordered.map(entry => {
        const group = element('div', '', 'quest-panel-top');
        const row = element('button', '', 'quest-entry');
        row.style.flex = '1';
        row.style.minWidth = '0';
        row.type = 'button';
        row.dataset.questId = entry.questId;
        const { resident, quest } = entry;
        if (resident) row.append(portrait(resident));
        const copy = element('span', '', 'quest-copy');
        const isMetric = quest.condition.type === 'metric';
        copy.append(...questBadge(quest));
        copy.append(element('strong', resident ? `${resident.name}さん` : isMetric ? 'まちの 人から' : noResident),
          element('span', plainRuby(quest.goal)));
        if (resident || isMetric) copy.append(progress(entry, getItemName));
        row.append(copy);
        function open(focus) {
          dialog.close();
          choose(entry.questId, focus);
        }
        row.addEventListener('click', () => open(true));
        group.append(row);
        if (entry.done && (resident || isMetric)) {
          const report = element('button', 'できたよ');
          report.type = 'button';
          report.dataset.questId = entry.questId;
          report.dataset.questReport = '';
          report.addEventListener('click', () => open(false));
          group.append(report);
        }
        return group;
      }));
    }
    if (focused?.questId) {
      const group = [...list.children].find(item => item.firstElementChild?.dataset.questId === focused.questId);
      const row = group?.firstElementChild;
      const report = focused.questReport !== undefined ? row?.nextElementSibling : null;
      (report ?? row ?? screen.querySelector('#quest-list-close')).focus();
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
