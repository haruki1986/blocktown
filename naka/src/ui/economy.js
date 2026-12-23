import { recipesFor } from '../economy/craft.js';
import { foodCount, foodVisible } from '../economy/food.js';
import { roadNeeded } from '../economy/industry.js';
import { missing } from '../economy/inventory.js';
import { appendRuby, plainRuby } from '../quiz/ruby.js';
import { METRIC_TARGET } from '../town/metrics.js';
import { itemLevel } from '../town/progress.js';

const money = { icon: '💰', name: 'お金' };
export const metricNames = {
  trash: 'ゴミ', traffic: '道の こみぐあい', flood: '大雨の あぶなさ',
  sick: '病気', power: '電気の たりない 分',
};
const metricHelp = {
  trash: {
    icon: '🗑',
    voice: 'ゴミが 道に あふれそう',
    sources: { people: '人の くらし', shops: 'お店', production: 'ものを 作る たてもの', smoke: 'けむり' },
    options: [
      ['gomibako', '少ない お金で おける。', '近くの ゴミだけ へらせる。'],
      ['collection', '広い はんいの ゴミを へらせる。', 'まちと 道で つなぐ ひつようが ある。'],
      ['recycle', 'まちの ゴミを へらし、石や ガラスが 少し とどく。', 'たてるのに お金や ざいりょうが たくさん いる。'],
    ],
  },
  traffic: {
    icon: '🚗',
    voice: '道が こんで こまるよ',
    sources: { people: '人の お出かけ', facilities: 'お店や しごとの たてもの', noRoad: '前に 道が ない 家や たてもの' },
    options: [
      ['road', '道を 2マスずつ よこに ならべると、車が 通りやすく なる。', '道を ならべる 分、土地を 使う。'],
      ['busstop', '人が 多い まちで よく はたらく。', '人が 少ないと こみぐあいは 少ししか 下がらない。'],
      ['signal', '少ない お金で たてられる。', 'こみぐあいは 少しだけ 下がる。'],
    ],
  },
  flood: {
    icon: '🌊',
    voice: '大雨が しんぱいだな',
    sources: { low: '川や 海の 近くの ひくい ところの たてもの' },
    options: [
      ['levee', 'たてやすい。', '川ぞいに 長く いる。'],
      ['pond', '少しの {堤防|ていぼう}で すむ。', '土地を つかう。'],
      [null, '水が こない。', '土を つむ 手間が かかる。', '高い ところに たてる'],
      [null, '{堤防|ていぼう}を おく すきまが できる。', 'たてなおす 手間が かかる。', '川から 1マス はなして たてる'],
      [null, '台風の 風から 守る。', '大雨には きかない。', '木を ならべる'],
    ],
  },
  sick: {
    icon: '🤧',
    voice: 'せきが 出る 人が 多いよ',
    sources: { people: '人の くらし', trash: 'ゴミ', water: 'きれいな 水が たりない' },
    options: [
      ['hospital', 'よく きく。', 'お金が たくさん いる。'],
      ['purifier', 'きれいな 水が とどく。', '水の そばに しか たてられない。'],
      ['park', 'ゴミや 気もちにも いい。', '少しずつしか きかない。'],
    ],
  },
  power: {
    icon: '⚡',
    voice: '夜 あかりが つかないよ',
    sources: { need: '家や お店・しせつが 電気を つかう' },
    options: [
      ['thermal', '天気に かかわらず 作れる。', 'けむりで ゴミが ふえる。'],
      ['solar', 'けむりが 出ない。', '晴れの 日しか たくさん 作れない。'],
      ['windmill', '高い ところや 水の そばで よく 回る。', '1つで 作れる {量|りょう}が 少ない。'],
    ],
  },
};

export function metricFace(name, value) {
  const calm = name === 'power' ? value === 0 : value < METRIC_TARGET;
  return calm ? '😊' : value < 2 * METRIC_TARGET ? '😐' : '😟';
}

export function workText(workplace) {
  return workplace ? `${workplace}で はたらく` : 'まちの しごとを して いる';
}

export function townVoiceText(metric, resident, workplace) {
  return resident ? `${resident.name}さん（${workText(workplace)}）「${metricHelp[metric].voice}」` : '';
}

const seasonNames = { spring: '🌸 春', summer: '🌻 夏', autumn: '🍁 秋', winter: '⛄ 冬' };
const weatherIcons = { sunny: '☀️', cloudy: '☁️', rain: '🌧️', snow: '❄️', heavy: '⛈️', typhoon: '🌀' };

export function weatherLabel(season, today, forecast) {
  const tomorrow = forecast ? `　あした ${weatherIcons[forecast.kind]}` : '';
  return `${seasonNames[season]} ${weatherIcons[today]}${tomorrow}`;
}

export function costText(cost, itemName) {
  return Object.entries(cost).map(([id, n]) => `${plainRuby(itemName(id))}\u00a0${n}`).join('、') || 'ただ';
}

const record = value => value && typeof value === 'object' && !Array.isArray(value);

export async function loadEconomy(fetchJson, paidTools) {
  const [items, buildings, recipes, finds] = await Promise.all(
    ['items', 'buildings', 'recipes', 'finds'].map(name => fetchJson(`src/economy/${name}.json`)),
  );
  if (!Array.isArray(items) || !items.length || !items.every(item =>
    item && [item.id, item.name, item.icon, item.source].every(value => typeof value === 'string'))
    || !record(buildings) || !Array.isArray(recipes) || !recipes.length) {
    throw new TypeError('Invalid economy data');
  }
  const byId = new Map(items.map(item => [item.id, item]));
  const counts = (list, { allowMoney = false, allowEmpty = false } = {}) =>
    record(list) && (allowEmpty || Object.keys(list).length > 0)
    && Object.entries(list).every(([id, n]) => (byId.has(id) || (allowMoney && id === 'money'))
      && Number.isSafeInteger(n) && n > 0);
  const validBuilding = kind => {
    const building = buildings[kind];
    return building && typeof building.name === 'string' && Number.isInteger(building.level)
      && counts(building.cost, { allowMoney: true, allowEmpty: kind === 'flower' })
      && (!building.produce || counts(building.produce));
  };
  if (byId.size !== items.length || ![...paidTools].every(validBuilding)
    || !items.every(item => validBuilding(item.source))
    || !recipes.every(recipe => recipe && typeof recipe.id === 'string'
      && typeof recipe.name === 'string' && typeof recipe.note === 'string'
      && buildings[recipe.station]?.station === true
      && counts(recipe.in) && counts(recipe.out) && Number.isSafeInteger(recipe.seconds) && recipe.seconds > 0)) {
    throw new TypeError('Invalid economy data');
  }
  const recipesById = new Map(recipes.map(recipe => [recipe.id, recipe]));
  if (!Object.values(buildings).every(building => building.auto === undefined || recipesById.has(building.auto))
    || !Array.isArray(finds) || finds.length !== 12 || !finds.every(find =>
      find && (find.kind === 'fossil' || find.kind === 'gem')
      && [find.id, find.name, find.icon, find.text].every(value => typeof value === 'string' && value.length > 0)
      && Array.isArray(find.choices) && find.choices.length >= 2 && find.choices.length <= 3
      && find.choices.every(choice => typeof choice === 'string' && choice.length > 0)
      && Number.isInteger(find.answer) && find.choices[find.answer] === find.name)
    || new Set(finds.map(find => find.id)).size !== finds.length) {
    throw new TypeError('Invalid factory or discovery data');
  }
  return {
    items: byId,
    names: Object.fromEntries(items.map(item => [item.id, plainRuby(item.name)])),
    buildings, recipes, recipesById, finds,
  };
}

function element(tag, text = '', className = '') {
  const node = document.createElement(tag);
  node.className = className;
  appendRuby(node, text);
  return node;
}

function button(text, onClick) {
  const node = element('button', text);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

export function bindEconomy(screen, { town, getData, getTownVoice, isWorking, onCraft, signal }) {
  const balances = screen.querySelector('#economy-balances');
  const metricBar = screen.querySelector('#town-metrics');
  const metricButtons = [...metricBar.querySelectorAll('[data-metric]')];
  const foodShort = screen.querySelector('#food-short');
  const costs = screen.querySelector('#building-cost');
  const inventory = screen.querySelector('#inventory-open');
  const dialog = screen.querySelector('#economy-panel');
  const title = screen.querySelector('#economy-title');
  const content = screen.querySelector('#economy-content');
  const feedback = screen.querySelector('#economy-feedback');
  let craftView;
  let inventoryView;
  let metricView;
  let metricValues;
  let metricSources;
  let summaryVersion;

  function itemInfo(id) {
    return id === 'money' ? money : getData().items.get(id);
  }

  function token(id, count, showName = false) {
    const { icon, name } = itemInfo(id);
    const node = element('span', `${icon}${showName ? ` ${name}` : ''} ${count ?? ''}`.trim());
    if (!showName) node.setAttribute('aria-label', `${plainRuby(name)} ${count}`);
    return node;
  }

  function itemRow(id, onClick) {
    const row = button('', () => onClick(id));
    row.append(token(id, undefined, true));
    return row;
  }

  function page(text, ...children) {
    craftView = undefined;
    inventoryView = undefined;
    metricView = undefined;
    title.replaceChildren();
    appendRuby(title, text);
    feedback.textContent = '';
    content.replaceChildren(...children);
    dialog.scrollTop = 0;
    if (!dialog.open) dialog.showModal();
    title.focus({ preventScroll: true });
  }

  function updateMetricPage() {
    if (!metricView || !dialog.open) return;
    const { name, current, reasons, power } = metricView;
    current.textContent = `いまの 数字 ${metricValues[name]}`;
    const ranked = Object.entries(metricSources[name])
      .filter(([source, weight]) => weight > 0 && Object.hasOwn(metricHelp[name].sources, source))
      .sort((a, b) => b[1] - a[1]).slice(0, 3);
    reasons.replaceChildren(...(ranked.length
      ? ranked.map(([source]) => element('li', metricHelp[name].sources[source]))
      : [element('li', '今は ふえる もとは ないよ')]));
    if (name === 'power') {
      const { made, need } = metricSources.power;
      power.textContent = `いま 作って いる 電気 ${made}／いる 電気 ${need}`;
    }
    updateTownVoice();
  }

  function updateTownVoice() {
    if (!metricView || !dialog.open) return;
    const { name, voice, quote } = metricView;
    const text = getTownVoice(name);
    if (text === metricView.voiceText) return;
    metricView.voiceText = text;
    voice.hidden = !text;
    quote.replaceChildren();
    appendRuby(quote, text);
  }

  function showMetric(name, opener) {
    const current = element('strong');
    const reasons = element('ol', '', 'metric-sources');
    const power = element('p');
    const quote = element('p');
    const voice = element('section');
    voice.append(element('h3', 'まちの 声'), quote);
    const options = metricHelp[name].options.map(([kind, good, weak, title]) => {
      const card = element('section', '', 'economy-card');
      const label = title ?? (kind === 'road' ? '2{列|れつ}の 道' : getData().buildings[kind].name);
      card.append(element('strong', label), element('p', `よい ところ　${good}`),
        element('p', `よわい ところ　${weak}`));
      return card;
    });
    page(metricNames[name], current, element('p', name === 'power' ? 'めあて 0' : `めあて ${METRIC_TARGET}より 下`),
      element('h3', name === 'power' ? 'どうして たりないの？' : 'どうして ふえるの？'), reasons,
      ...(name === 'power' ? [power] : []), element('h3', 'どんな {対策|たいさく}が ある？'), ...options, voice);
    metricView = { name, current, reasons, power, voice, quote, opener };
    updateMetricPage();
  }

  function updateMetrics(visible, values, sources) {
    const changed = metricValues !== values;
    metricValues = values;
    metricSources = sources;
    metricBar.hidden = !values || visible.length === 0;
    for (const node of metricButtons) {
      const name = node.dataset.metric;
      const value = values?.[name];
      node.hidden = value === undefined || !visible.includes(name);
      if (node.hidden) continue;
      const face = metricFace(name, value);
      const text = `${metricHelp[name].icon} ${value} ${face}`;
      if (node.textContent === text) continue;
      node.textContent = text;
      node.setAttribute('aria-label', `${metricNames[name]} ${value} ${face}`);
    }
    if (changed) updateMetricPage();
    else updateTownVoice();
  }

  function amounts(list) {
    return Object.entries(list).map(([id, n]) => token(id, n, true));
  }

  function recipeCard(recipe) {
    const card = element('section', '', 'economy-card');
    const flow = element('div', '', 'economy-flow');
    flow.append(...amounts(recipe.in), element('span', '→'), ...amounts(recipe.out));
    card.append(flow, element('p', recipe.note));
    return card;
  }

  function showInventory() {
    const items = element('div', '', 'economy-items');
    const rows = new Map([...getData().items.keys()].map(id => {
      const row = itemRow(id, showJourney);
      const count = element('span');
      row.append(' ', count);
      items.append(row);
      return [id, { row, count }];
    }));
    const balance = element('div');
    page('もちもの', balance, button('はっけん ずかん', showFinds), items, button('レシピ ずかん', showCatalog));
    inventoryView = { rows, balance, money: undefined };
    updateInventory();
  }

  function findCard(find) {
    const card = element('section', '', 'economy-card');
    card.append(element('strong', `${find.icon} ${find.name}`), element('p', find.text));
    return card;
  }

  function showFinds() {
    const entries = element('div', '', 'economy-items find-entries');
    for (const find of getData().finds) {
      entries.append(town.found.includes(find.id) ? findCard(find) : element('div', '？', 'economy-card find-unknown'));
    }
    page('はっけん ずかん', button('もちものへ もどる', showInventory), entries);
  }

  function showFindQuiz(find) {
    const choices = element('div', '', 'find-choices');
    const first = Math.floor(Math.random() * find.choices.length);
    for (let offset = 0; offset < find.choices.length; offset++) {
      const index = (first + offset) % find.choices.length;
      choices.append(button(find.choices[index], () => {
        page(index === find.answer ? 'せいかい！' : `おしい！ こたえは ${find.name}だよ`, findCard(find));
      }));
    }
    page(find.kind === 'fossil' ? 'なにの 化石かな？' : 'なにの 石かな？', choices);
  }

  function updateInventory() {
    if (!inventoryView || !dialog.open) return;
    if (inventoryView.money !== town.money) {
      inventoryView.money = town.money;
      inventoryView.balance.replaceChildren(token('money', town.money, true));
    }
    for (const [id, { row, count }] of inventoryView.rows) {
      const n = town.items[id] ?? 0;
      if (count.textContent === String(n)) continue;
      count.textContent = n;
      row.classList.toggle('economy-empty', n === 0);
    }
  }

  function showCatalog() {
    const { items, recipes, buildings } = getData();
    const materials = element('div', '', 'economy-items');
    materials.append(...[...items.keys()].map(id => itemRow(id, showJourney)));
    const cards = recipes.map(recipe => {
      const card = recipeCard(recipe);
      card.prepend(element('strong', buildings[recipe.station].name));
      return card;
    });
    page('レシピ ずかん', button('もちものへ もどる', showInventory),
      element('h3', '{材料|ざいりょう}の 旅'), materials, element('h3', '作り方'), ...cards);
  }

  function showJourney(id) {
    const { items, buildings, recipes } = getData();
    const { name, icon, source } = items.get(id);
    const sourceRecipes = recipes.filter(recipe => recipe.out[id]);
    const sourceCard = element('section', '', 'economy-card');
    sourceCard.append(element('strong', 'どこで 手に入る？'), element('p', `${buildings[source].name} → ${icon} ${name}`));
    sourceCard.append(...sourceRecipes.map(recipeCard));

    const transforms = element('section', '', 'economy-card');
    transforms.append(element('strong', '何に かわる？'));
    const uses = recipes.filter(recipe => recipe.in[id]);
    if (uses.length) transforms.append(...uses.map(recipeCard));
    else transforms.append(element('p', 'この{材料|ざいりょう}を 使う 作り方は まだ ないよ'));

    const construction = element('section', '', 'economy-card');
    construction.append(element('strong', '何を たてる？'));
    const tools = [...screen.querySelectorAll('#tools [data-tool]')];
    const destinations = Object.entries(buildings).filter(([, building]) => building.cost[id]);
    for (const [kind, building] of destinations) {
      const buildingIcon = tools.find(tool => tool.dataset.tool === kind)?.querySelector('.icon')?.textContent ?? '';
      construction.append(element('p', `${icon} ${building.cost[id]} → ${buildingIcon} ${building.name}`));
    }
    if (!destinations.length) construction.append(element('p', 'この{材料|ざいりょう}を 使う たてものは まだ ないよ'));
    page(`{材料|ざいりょう}の 旅　${icon} ${name}`, button('ずかんへ もどる', showCatalog), sourceCard, transforms, construction);
  }

  function updateCraft() {
    if (!craftView || !dialog.open) return;
    const { buildingId, buttons, status } = craftView;
    const job = town.crafts.find(craft => craft.buildingId === buildingId);
    const recipe = job && getData().recipes.find(recipe => recipe.id === job.recipeId);
    const connected = isWorking(buildingId);
    const message = !connected ? roadNeeded
      : recipe ? `${plainRuby(recipe.name)}を 作って いるよ　あと${Math.ceil(job.left)}びょう` : '';
    if (status.textContent !== message) status.textContent = message;
    for (const create of buttons) create.disabled = !connected || Boolean(job);
  }

  function showCraft(building) {
    const { recipes, buildings } = getData();
    const status = element('p');
    status.setAttribute('role', 'status');
    const buttons = [];
    const cards = recipesFor(building.kind, town.level, recipes, buildings)
      .filter(recipe => Object.keys(recipe.in).every(id => itemLevel(id, buildings, recipes) <= town.level))
      .map(recipe => {
        const card = recipeCard(recipe);
        const create = button('つくる', () => {
          feedback.textContent = onCraft(building, recipe) ?? '';
          updateCraft();
        });
        buttons.push(create);
        card.append(create);
        return card;
      });
    if (!cards.length) cards.push(element('p', 'このレベルで 作れる ものは まだ ないよ'));
    page(`${buildings[building.kind].name}で つくる`, status, ...cards);
    craftView = { buildingId: building.id, buttons, status };
    updateCraft();
  }

  function update(cost, entries) {
    const data = getData();
    inventory.disabled = !data;
    const relevant = new Set(Object.keys(cost));
    if (data) {
      for (const { quest: { condition } } of entries) {
        if (condition.item) relevant.add(condition.item);
        for (const id of Object.keys(data.buildings[condition.target]?.cost ?? {})) relevant.add(id);
        if (condition.type === 'made') {
          for (const recipe of data.recipes.filter(recipe => recipe.out[condition.item])) {
            for (const id of Object.keys(recipe.in)) relevant.add(id);
          }
        }
      }
    }
    const shown = [...(data?.items.keys() ?? [])].filter(id => relevant.has(id));
    const current = shown.map(id => [id, town.items[id] ?? 0]);
    const shortages = new Map(missing(town, cost).map(({ item, need }) => [item, need]));
    const food = data && foodVisible(town) ? foodCount(town, data.items) : null;
    const version = JSON.stringify([town.money, food, current, cost, [...shortages]]);
    if (version !== summaryVersion) {
      summaryVersion = version;
      const balanceTokens = [token('money', town.money)];
      if (food !== null) {
        const total = element('span', `🍞 計${food}`);
        total.setAttribute('aria-label', `食べもの ${food}こ`);
        balanceTokens.push(total);
      }
      balances.replaceChildren(...balanceTokens, ...current.map(([id, n]) => token(id, n)));
      foodShort.hidden = food === null || food !== 0;
      costs.replaceChildren(...Object.entries(cost).map(([id, n]) => {
        const part = token(id, n);
        const need = shortages.get(id);
        if (need) {
          const text = `あと${need}こ`;
          part.append(element('strong', text, 'economy-short'));
          part.setAttribute('aria-label', `${plainRuby(itemInfo(id).name)} ${n}、${text}`);
        }
        return part;
      }));
      costs.hidden = !costs.childElementCount;
    }
    updateInventory();
    updateCraft();
  }

  inventory.addEventListener('click', showInventory, { signal });
  for (const node of metricButtons) {
    node.addEventListener('click', () => showMetric(node.dataset.metric), { signal });
  }
  screen.querySelector('#economy-close').addEventListener('click', () => dialog.close(), { signal });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    const opener = metricView?.opener;
    craftView = undefined;
    inventoryView = undefined;
    metricView = undefined;
    if (opener?.isConnected && !opener.hidden) opener.focus({ preventScroll: true });
  }, { signal });

  return { update, updateMetrics, showCraft, showFindQuiz, showMetric };
}
