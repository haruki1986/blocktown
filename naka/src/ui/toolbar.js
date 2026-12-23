import { sfx } from '../audio/sfx.js';
import { cancelCrafts, startCraft, tickCraft } from '../economy/craft.js';
import { dig, restPick } from '../economy/dig.js';
import { forgetBuilding as forgetFarm, growFarms, growthStage, harvest, isRipe } from '../economy/farm.js';
import { runFactories } from '../economy/factory.js';
import { tickFood } from '../economy/food.js';
import { ITEM_LIMIT, canAfford, missing, pay, refund } from '../economy/inventory.js';
import { isFacility, placementCheck, placementProblem, roadNeeded, tick, workingSet } from '../economy/industry.js';
import { heroes } from '../inside/characters.js';
import { characterFor, createCrowd } from '../inside/people.js';
import { buildingActions, buildingAhead } from '../inside/near.js';
import { inReach, overlapsPeople } from '../inside/place.js';
import { createPlay } from '../inside/play.js';
import { ROAD_LINE } from '../inside/road-line.js';
import { frontSpot, rockSpot, safeSpot, startSpot } from '../inside/spot.js';
import { createSurface } from '../inside/surface.js';
import { mapColumns, mapMarks } from '../inside/town-map.js';
import { fits } from '../inside/walk.js';
import { comparisonFor, dropOldestPicture, recordBuild, tickComparisons } from '../news/compare.js';
import { ideaOwners, unseenChanges, validChanges, whoText } from '../news/news.js';
import { addEntry, createEntry, createReply } from '../notes/notebook.js';
import { QUIZ_SCENES } from '../play/actions.js';
import { PITCH_SLANT } from '../play/camera.js';
import { QuizHistory } from '../quiz/history.js';
import { loadQuestions } from '../quiz/questions.js';
import { plainRuby } from '../quiz/ruby.js';
import { ranchAnimals } from '../render/animals.js';
import { createView } from '../render/view.js';
import { createLater } from '../save/later.js';
import { fromTownSave, toTownSave } from '../save/save.js';
import { gameStorage } from '../save/storage.js';
import { floodRisk, forgetBuilding, repair, repairCost, resolveStorm, unusableIds } from '../town/disaster.js';
import { ISSUES, tickRecur, visibleMetrics } from '../town/issues.js';
import { assignJobs, workerCounts } from '../town/jobs.js';
import { computeMetrics, METRIC_TARGET, movingInBlocked, troubledCount } from '../town/metrics.js';
import { claim, expandTown, LEVELS, questStates, refill, remainingQuests, unlockedTools } from '../town/progress.js';
import { moveIn, moveOut } from '../town/residents.js';
import { commuteRoute, commuteStep, nextCell, startCell } from '../town/walk.js';
import { createSession, resumeWeather, season, tickWeather } from '../town/weather.js';
import { BLOCKS, MAX_HEIGHT } from '../world/blocks.js';
import { roadNeighbors, roadShape } from '../world/roads.js';
import { NEW_BUILDING_KINDS, footprint, structureBlocks } from '../world/structures.js';
import { WATER_INTERVAL_MS, WaterSim } from '../world/water.js';
import { bindBuildBar } from './build-bar.js';
import { createBuild } from './build.js';
import { bindGuide, createGuide } from './guide.js';
import { bindMap } from './map-panel.js';
import { comparisonArticle, showNewsletter } from './newsletter.js';
import { bindNearCard } from './near-card.js';
import { notices } from './notices.js';
import { bindEconomy, costText, loadEconomy, townVoiceText, weatherLabel, workText } from './economy.js';
import { bindQuests, toolNames } from './quests.js';
import { openQuiz } from './quiz.js';

const stepTime = 1000;
const walkInterval = 100;
const metricInterval = 10;
const residentOrder = new Intl.Collator('ja', { numeric: true });
const standOffsets = [[-0.24, -0.14], [0.24, -0.14], [0, 0.24], [0.32, 0.24]];
const sameCell = (a, b) => a.x === b.x && a.y === b.y && a.z === b.z;
const paidTools = new Set(['shop', 'park', 'tower', ...NEW_BUILDING_KINDS]);
const townConditions = new Set(['have', 'made', 'working', 'harvest', 'population', 'dug', 'found', 'flooded']);
const cropLooks = ['farmSprout', 'farmLeaf', 'farmRipe'];
const rangeGround = new Set(['ground', 'grass', 'soil', 'rock', 'sand']);
const economyUnavailable = 'ざいりょうの データを よみこめませんでした';
const forecastNotices = {
  heavy: 'あした 大雨が ふるよ。じゅんびを しよう',
  typhoon: 'あした 台風が くるよ。じゅんびを しよう',
};

async function fetchJson(path, signal) {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error(response.status);
  return response.json();
}

export function validQuest({ id, level, text, goal, condition, recur } = {}) {
  if (typeof id !== 'string' || typeof text !== 'string' || typeof goal !== 'string' || !condition) return false;
  if (recur !== undefined && (!Object.hasOwn(ISSUES, recur) || level !== undefined
    || condition.type !== 'metric' || ISSUES[recur].metric !== condition.name)) return false;
  if (recur === undefined && !Object.hasOwn(LEVELS, level)) return false;
  const { type, target, n, radius } = condition;
  if (type === 'metric') return Object.hasOwn(ISSUES, condition.name)
    && Number.isInteger(condition.below) && condition.below > 0 && condition.below <= 100;
  if (type === 'flooded') return Number.isSafeInteger(condition.most) && condition.most >= 0;
  if (type === 'bridge') return true;
  const count = Number.isInteger(n) && n > 0;
  if (type === 'population' || type === 'harvest' || type === 'dug' || type === 'found') return count;
  if (type === 'have' || type === 'made') return count && typeof condition.item === 'string' && condition.item.length > 0;
  if (!unlockedTools(level).has(target) || target === 'erase') return false;
  return type === 'connected' || ((type === 'count' || type === 'working') && count)
    || (type === 'near' && count && Number.isInteger(radius) && radius > 0);
}

function buildingBlocks({ id, kind, x, y, z, turns }, stage) {
  return structureBlocks(kind, x, y, z, turns, { id, stage }).map(block => ({ ...block, turns, building: id }));
}

function buildingAnchor(building) {
  const blocks = buildingBlocks(building);
  const xs = blocks.map(block => block.x);
  const zs = blocks.map(block => block.z);
  return [
    (Math.min(...xs) + Math.max(...xs)) / 2,
    Math.max(...blocks.map(block => block.y - 1 + (BLOCKS[block.kind].height ?? 1))) + 0.25,
    (Math.min(...zs) + Math.max(...zs)) / 2,
  ];
}

function nearTiles(world, home, radius) {
  const tiles = new Map();
  const { x0, x1, z0, z1 } = world.bounds;
  for (const origin of footprint(home)) {
    for (let x = Math.max(x0, origin.x - radius); x <= Math.min(x1, origin.x + radius); x++) {
      for (let z = Math.max(z0, origin.z - radius); z <= Math.min(z1, origin.z + radius); z++) {
        const key = `${x},${z}`;
        if (tiles.has(key)) continue;
        for (let y = MAX_HEIGHT; y >= 0; y--) {
          const block = world.get(x, y, z);
          if (rangeGround.has(block?.kind)) {
            tiles.set(key, [x, y + 0.012, z]);
            break;
          }
          if (block?.kind === 'road' && roadShape(world, x, y, z).shape !== 'ramp') {
            tiles.set(key, [x, y - 0.788, z]);
            break;
          }
        }
      }
    }
  }
  return [...tiles.values()];
}

export function startTown(container, { profile, town, store, smallTown = false }) {
  const template = document.querySelector('#town-screen');
  const screen = document.createElement('div');
  screen.append(template.content.cloneNode(true));
  container.replaceChildren(screen);
  screen.querySelector('#player-name').textContent = profile.name;
  const canvas = screen.querySelector('canvas');
  const newsButton = screen.querySelector('#news-open');
  const newsCount = screen.querySelector('#news-count');
  const newsDialog = screen.querySelector('#news-panel');
  const listeners = new AbortController();
  const { signal } = listeners;
  const weatherCard = screen.querySelector('#town-weather');
  const weatherOverlay = screen.querySelector('#weather-overlay');
  const fps = screen.querySelector('#fps');
  const showFps = new URLSearchParams(window.location.search).has('fps');
  fps.hidden = !showFps;

  const { world, buildings, lastTurns: savedTurns, town: townState } = fromTownSave(town);
  const previousSession = townState.lastSession;
  townState.lastSession = { played: 0, asked: false };
  const session = createSession();
  let metrics;
  let economy;
  let savedClock;
  let newsChanges = [];
  const newsReady = fetchJson('src/news/changes.json', signal)
    .then(data => {
      if (signal.aborted) return;
      newsChanges = validChanges(data);
      updateNewsCount();
    })
    .catch(() => {});
  newsButton.addEventListener('click', () => {
    if (!screen.querySelector('dialog[open]')) showNews();
  }, { signal });
  updateNewsCount();
  const getTown = () => toTownSave(world, buildings, savedTurns, townState);
  let saving = true;
  const later = createLater(writeSave);
  const settle = createLater(settlePlacements, { wait: 300, most: 1000 });
  const notebook = { previousSession, addNote, markAsked, metricsNow };
  const cropStages = new Map();
  const buildingTurns = () => new Map(buildings.list().map(building => [building.id, building.turns]));
  let turns = buildingTurns();
  const surface = createSurface(world, id => turns.get(id) ?? 0);
  const renderWorld = {
    get bounds() { return world.bounds; },
    get: (x, y, z) => world.get(x, y, z),
    all: () => world.all(),
    renderBlock: block => block.building ? {
      ...block,
      kind: block.kind === 'farmSprout' ? cropLooks[cropStages.get(block.building) ?? 0] : block.kind,
      turns: turns.get(block.building),
    } : block,
  };
  let view;
  try {
    view = createView(canvas, renderWorld, { surface });
  } catch (error) {
    notices.show('このブラウザでは 3D で見られません', { kind: 'warn' });
    // Keep unexpected rendering errors visible in the console.
    console.error(error);
    return {
      ...notebook, getTown, openNews,
      stop({ save = true, saveTime = false } = {}) {
        saving = save;
        saveElapsedTime(saveTime);
        listeners.abort();
        screen.remove();
      },
    };
  }

  const resumedForecast = resumeWeather(townState);
  const questionsReady = loadQuestions(path => fetchJson(path, signal)).catch(() => null);
  const history = new QuizHistory(smallTown ? undefined : gameStorage(), profile.id);
  let waitingForQuestions = false;

  const water = new WaterSim(world);
  const spotOptions = { surface, world, buildings };
  const heroFor = id => heroes.find(hero => hero.id === id) ?? heroes[0];
  const getEasy = () => profile.easyMove ?? (profile.difficulty === 'easy');
  const play = createPlay({
    canvas, screen, view, surface, getBounds: () => world.bounds,
    start: startSpot({ ...spotOptions, saved: profile.spot }),
    hero: profile.hero ? heroFor(profile.hero) : null,
    getEasy, onTap: (x, y) => build.tap(x, y),
    onNote: text => notices.show(text), signal,
  });
  const shirtOf = id => townState.residents.find(resident => resident.id === id)?.look?.shirt;
  const crowd = createCrowd(surface, shirtOf);
  let people = [];
  const characters = screen.querySelector('#hero-dialog');
  const loadingHeroes = screen.querySelector('#hero-loading');
  const choices = screen.querySelector('#hero-choices');
  function saveSpot() {
    if (!saving) return;
    profile.spot = play.spot;
    store.updateProfile(profile);
  }
  function setHero(id) {
    build.cancel();
    const hero = heroFor(id);
    play.setHero(hero);
    profile.hero = hero.id;
    store.updateProfile(profile);
  }
  function openCharacters() {
    if (characters.open) return;
    build.cancel();
    characters.showModal();
    if (choices.childElementCount) return;
    view.ready.then(() => {
      if (signal.aborted || choices.childElementCount) return;
      for (const hero of heroes) {
        const button = document.createElement('button');
        const thumbnail = document.createElement('canvas');
        button.type = 'button';
        thumbnail.width = 128;
        thumbnail.height = 152;
        thumbnail.setAttribute('aria-hidden', 'true');
        view.portrait(hero, thumbnail);
        button.append(thumbnail, hero.label);
        button.addEventListener('click', () => {
          setHero(hero.id);
          characters.close();
        }, { signal });
        choices.append(button);
      }
      loadingHeroes.hidden = true;
      if (characters.open) choices.firstElementChild.focus();
    });
  }
  characters.addEventListener('cancel', event => {
    if (!profile.hero) event.preventDefault();
  }, { signal });
  // 「もどる」を続けておすと閉じることがある。選ぶまでは、もう一度ひらく。
  characters.addEventListener('close', () => {
    if (signal.aborted) return;
    if (!profile.hero && characters.isConnected) openCharacters();
    else showFirstGuide();
  }, { signal });
  function goSafe() {
    play.goTo(safeSpot(spotOptions));
  }
  screen.querySelector('#safe-spot').addEventListener('click', goSafe, { signal });
  const numbers = screen.querySelector('#numbers');
  numbers.addEventListener('click', () => {
    numbers.setAttribute('aria-pressed', screen.querySelector('header').classList.toggle('numbers'));
  }, { signal });
  let unlocked = unlockedTools(townState.level);
  let frame;
  let frameCount = 0;
  let frameTime = 0;
  let sampleTime = performance.now();
  const walkers = new Map();
  let walkVersion;
  let walkPopulation;
  let commuteRoadVersion = 0;
  let loadingQuests = true;
  let quests = [];
  let questById = new Map();
  let questEntries = [];
  let questVersion;
  const judged = new Map();
  let economyLoading = true;
  let working = new Set();
  let workingVersion;
  let unusable = unusableIds(townState);
  let jobsDirty = false;
  let jobs = new Map();
  let workers = new Map();
  let jobSites = new Map();
  let flood;
  let floodVersion;
  let displayedFlood;
  let displayedSeason;
  let brokenSigns = new Map();
  const metricSources = {};
  let troubledHomes = new Map();
  let troubledVersion;
  let troubledResident;
  let facilities = new Map();
  let letterEntry;
  let rangeVersion;
  let letterOpen = false;
  let guidedEntry;
  let guideTarget;
  let tappedBuilding;
  let shownBuilding;
  let nearScan;
  const buildBar = screen.querySelector('#build-bar');
  const nearCard = bindNearCard(screen, { onAction: useNearAction, signal });
  const guide = createGuide();
  const guideUI = bindGuide(screen, { onClose: forgetHome, signal });
  const economyUI = bindEconomy(screen, {
    town: townState, getData: () => economy, getTownVoice,
    isWorking: id => working.has(id), onCraft: craft, signal,
  });
  const faces = new Map();
  function getFace(residentId) {
    const character = characterFor(residentId);
    const shirt = shirtOf(residentId);
    const key = `${character.id}:${shirt ?? ''}`;
    if (!faces.has(key)) {
      faces.set(key, view.ready.then(() => {
        if (signal.aborted) return null;
        const picture = document.createElement('canvas');
        picture.width = picture.height = 144;
        view.portrait(character, picture, true, shirt);
        return picture.toDataURL();
      }));
    }
    return faces.get(key);
  }
  const questsUI = bindQuests(screen, {
    signal, getState: getQuestState, getItemName: itemName, getWorkplace, onLetter: showQuestHome, onClaim: claimQuest,
    onBuild: kind => build.selectTool(kind), getEasy, getUnlocked: () => unlocked, getFace,
    onWhy: name => economyUI.showMetric(name, document.activeElement),
    hasMetric: name => Number.isFinite(metrics?.[name]), onDig: goDig,
  });
  const bar = bindBuildBar(screen, {
    onMode: mode => build.setMode(mode), onTool: kind => { questsUI.closeLetter(); build.selectTool(kind); },
    onPlace: () => build.place(), onTurn: () => build.turn(), onNext: () => build.next(),
    onCancel: () => build.cancel(), onLine: () => build.toggleLine(), onErase: () => build.erase(), signal,
  });
  const build = createBuild({
    world, buildings, view, play, bar, notices, getEasy, getUnlocked: () => unlocked, getLevel: () => townState.level,
    getData: () => economy?.buildings, getConnection, changed, blocked: placementBlocked, canBuild, placeBuilding,
    placeLine, lineLimit,
    quizBeforeBuilding, eraseBuilding, onWalkTap, onDig: digAt, getPick: () => townState.pick,
    leavingNames: id => townState.residents.filter(resident => resident.home === id)
      .map(resident => `${resident.name}さん`).join('、'),
    onToolChange: kind => economyUI.update(buildingCost(kind), questEntries),
  });
  bindMap(screen, { getMap, onGo: goOnMap, signal });

  function mapRock() {
    return unlocked.has('dig') ? rockSpot({ surface, world, player: play.player }) : null;
  }

  function getMap() {
    return {
      columns: mapColumns(world, buildings),
      marks: mapMarks({
        buildings, entries: questEntries, residents: townState.residents,
        troubled: troubledHomes, broken: townState.broken,
      }),
      buildings, player: play.spot, rock: mapRock(),
    };
  }

  function prepareTravel(spot) {
    questsUI.closeLetter();
    tappedBuilding = shownBuilding = nearScan = undefined;
    nearCard.show(null);
    build.cancel();
    if (spot) play.goTo(spot);
    else play.pause();
  }

  function goDig() {
    const nearby = view.setDigHighlight(play.player);
    const spot = nearby ? null : mapRock();
    if (!nearby && !spot) {
      if (build.tool !== 'dig') view.setDigHighlight(null);
      notices.show('この 近くに 岩が ないよ。🗺️で 岩山を さがしてね');
      return;
    }
    prepareTravel(spot);
    build.selectTool('dig');
    if (spot) saveSpot();
  }

  function goOnMap({ type, id }) {
    const building = type === 'building' && buildings.list().find(building => building.id === id);
    const spot = building ? frontSpot({ ...spotOptions, building }) : type === 'rock' ? mapRock() : null;
    if (!spot) return;
    prepareTravel(spot);
    // こわれた建物の前に着いたら、すぐ「なおす」が押せるようにする。
    if (building && actionsOf(building).some(action => action !== 'turn')) tappedBuilding = building;
    if (building && walkers.get(guidedEntry?.residentId)?.home === building) {
      stopGuide();
      settleHome();
    }
    saveSpot();
  }

  function showFirstGuide() {
    if (!profile.hero || characters.open || townState.guideShown) return;
    questsUI.showGuide();
    townState.guideShown = true;
    save();
  }

  function itemName(id) {
    return id === 'money' ? 'お金' : economy?.names[id] ?? 'ざいりょう';
  }

  function buildingCost(kind) {
    return kind ? economy?.buildings[kind]?.cost ?? {} : {};
  }

  function deliveryLabel(items) {
    return Object.entries(items).filter(([, n]) => n > 0)
      .map(([id, n]) => `${itemName(id)} +${n}`).join('、');
  }

  function syncWorking() {
    if (!economy || workingVersion === world.version) return false;
    workingVersion = world.version;
    working = workingSet(world, buildings, economy.buildings, unusable);
    facilities = new Map(buildings.list().filter(({ kind }) => isFacility(economy.buildings[kind])).map(building => [building.id, { anchor: buildingAnchor(building), building }]));
    return true;
  }

  function syncJobs(now) {
    if (!economy) return;
    syncWorking();
    jobs = assignJobs(buildings, townState, economy.buildings, working);
    workers = workerCounts(jobs);
    jobSites = new Map(buildings.list().map(building => [building.id, building]));
    jobsDirty = false;
    syncCommutes(now);
  }

  function getWorkplace(residentId) {
    const kind = jobSites.get(jobs.get(residentId))?.kind;
    return kind ? toolNames[kind] ?? economy.buildings[kind].name : null;
  }

  function getTownVoice(name) {
    return metrics[name] >= METRIC_TARGET && troubledResident
      ? townVoiceText(name, troubledResident, getWorkplace(troubledResident.id)) : '';
  }

  function syncCropLooks() {
    const changed = [];
    for (const [id, { building }] of facilities) {
      if (building.kind !== 'farm') continue;
      const stage = growthStage(townState, building, economy.buildings);
      if (stage === (cropStages.get(id) ?? 0)) continue;
      cropStages.set(id, stage);
      changed.push(...buildingBlocks(building).filter(block => block.kind === 'farmSprout'));
    }
    if (changed.length) view.sync(changed);
  }

  function syncAnimals() {
    view.setAnimals(ranchAnimals(buildings.list()));
  }

  function syncUnusable() {
    const next = unusableIds(townState);
    jobsDirty ||= next.size !== unusable.size || [...next].some(id => !unusable.has(id));
    unusable = next;
    workingVersion = undefined;
  }

  function syncBrokenSigns() {
    brokenSigns = new Map();
    if (!townState.broken.length) return;
    const ids = new Set(townState.broken);
    for (const building of buildings.list()) {
      if (!ids.has(building.id)) continue;
      const [x, y, z] = buildingAnchor(building);
      brokenSigns.set(building.id, { anchor: [x, y + 0.48, z], text: '🔧', kind: 'broken', buildingId: building.id });
    }
  }

  function applyFlood() {
    if (townState.weather.storm?.kind !== 'heavy' || displayedFlood === flood) return;
    // Do not add outdated exposure to a storm's running total after a terrain edit.
    if (floodVersion !== world.version) return;
    const flooded = new Set(townState.weather.flooded);
    for (const id of flood.ids) flooded.add(id);
    if (flooded.size !== townState.weather.flooded.length) {
      townState.weather.flooded = [...flooded];
      syncUnusable();
    }
    displayedFlood = flood;
    view.setFlood(flood.cells);
  }

  function updateFloodRisk() {
    if (floodVersion === world.version) return;
    flood = floodRisk(world, buildings);
    floodVersion = world.version;
  }

  function updateWeatherDisplay() {
    const currentSeason = season(townState);
    if (currentSeason !== displayedSeason) {
      displayedSeason = currentSeason;
      view.setSeason(currentSeason);
    }
    const { today, forecast, storm } = townState.weather;
    const label = weatherLabel(currentSeason, today, forecast);
    if (weatherCard.textContent !== label) weatherCard.textContent = label;
    if (weatherOverlay.dataset.weather !== today) {
      weatherOverlay.dataset.weather = today;
      view.setSky(today);
    }
    weatherOverlay.toggleAttribute('data-storm', Boolean(storm));
  }

  function recalculateMetrics() {
    if (!economy) return false;
    syncWorking();
    metrics = computeMetrics(world, buildings, townState, economy.buildings, working, metricSources, flood);
    return true;
  }

  function updateMetricDisplays() {
    const visible = visibleMetrics(townState);
    view.setTraffic(visible.includes('traffic') ? metrics?.traffic ?? 0 : 0);
    const count = metrics ? troubledCount(townState, metrics, visible) : 0;
    const version = `${world.version}:${townState.residents.length}:${count}`;
    if (version !== troubledVersion) {
      troubledVersion = version;
      troubledHomes = new Map();
      const residents = count ? [...townState.residents].sort((a, b) => residentOrder.compare(a.id, b.id)) : [];
      troubledResident = residents[0];
      for (const { id, home } of residents.slice(0, count)) {
        if (troubledHomes.has(home)) continue;
        const walker = walkers.get(id);
        if (walker) troubledHomes.set(home, buildingAnchor(walker.home));
      }
    }
    economyUI.updateMetrics(visible, metrics, metricSources);
  }

  function getQuestState() {
    const { level, residents } = townState;
    return {
      level: LEVELS[level] ? level : level - 1,
      remaining: remainingQuests(townState, [...questById.values()]),
      population: residents.length,
      entries: questEntries,
      loading: loadingQuests,
    };
  }

  function refreshQuests(townChanged = false, metricsChanged = false) {
    if (townChanged) nearScan = undefined;
    const workingChanged = syncWorking();
    if (questVersion !== world.version) {
      questVersion = world.version;
      judged.clear();
    }
    const needsJudgment = townState.open.filter(entry => {
      const quest = questById.get(entry.questId);
      return quest && (judged.get(entry.questId)?.residentId !== entry.residentId
        || (metricsChanged && quest.condition.type === 'metric')
        || ((townChanged || workingChanged) && townConditions.has(quest.condition.type)));
    });
    // A newly opened request gets a first judgment in the current version too.
    if (needsJudgment.length) {
      const states = questStates({ ...townState, open: needsJudgment }, quests, { world, buildings, working, metrics });
      for (const state of states) judged.set(state.questId, { ...state, version: questVersion });
    }
    const residents = new Map(townState.residents.map(resident => [resident.id, resident]));
    questEntries = townState.open.filter(entry => judged.has(entry.questId)).map(({ questId }) => {
      const state = judged.get(questId);
      return { ...state, quest: questById.get(questId), resident: residents.get(state.residentId) };
    });
    updateMetricDisplays();
    if (guidedEntry && !questEntries.some(entry => entry.questId === guidedEntry.questId
      && entry.resident?.id === guidedEntry.residentId)) stopGuide();
    if (letterEntry && !questEntries.some(entry => entry.questId === letterEntry.questId
      && entry.resident?.id === letterEntry.residentId)) letterEntry = undefined;
    questsUI.update();
    const marks = new Map();
    for (const entry of questEntries) {
      if (!entry.resident) continue;
      const id = entry.resident.id;
      if (entry.done || !marks.has(id)) marks.set(id, entry.done ? '★' : '!');
    }
    view.setPeopleMarks(marks);
    economyUI.update(buildingCost(build.tool), questEntries);
    refreshMarkers();
  }

  function metricsNow() {
    const shown = visibleMetrics(townState).filter(key => Number.isFinite(metrics?.[key]));
    return Object.fromEntries(shown.map(key => [key, metrics[key]]));
  }

  function addNote(answers) {
    addEntry(townState, createEntry({ ...answers, level: townState.level, metrics: metricsNow() }));
    save();
  }

  function markAsked() {
    townState.lastSession.asked = true;
    save();
  }

  function save() {
    if (!later.flush()) writeSave();
  }

  function writeSave() {
    if (!saving) return;
    savedClock = townState.clock;
    townState.lastSession.played = Math.round(session.played);
    let result = store.saveTown(profile.id, getTown());
    if (!result.ok && (result.quotaExceeded || store.available())) {
      while (!result.ok && dropOldestPicture(townState)) {
        result = store.saveTown(profile.id, getTown());
      }
    }
    if (!result.ok && !smallTown) {
      notices.show('ほぞんできません。バックアップをとってね', { kind: 'warn' });
    }
  }

  function publishedComparisons() {
    return townState.comparisons.filter(record => record.status !== 'pending');
  }

  function updateNewsCount() {
    const unread = unseenChanges(newsChanges, townState.newsSeen, profile.createdAt).length
      + publishedComparisons().filter(record => !record.seen).length;
    newsCount.hidden = unread === 0;
    newsCount.textContent = unread ? String(unread) : '';
  }

  function replyTo(change) {
    return townState.notebook.find(entry => entry.type === 'reply' && entry.change === change.id);
  }

  function showNews({ unreadOnly = false } = {}) {
    const unread = unseenChanges(newsChanges, townState.newsSeen, profile.createdAt);
    const read = unreadOnly ? [] : unseenChanges(newsChanges, [], profile.createdAt)
      .filter(change => townState.newsSeen.includes(change.id));
    const groups = [...unread, ...read].some(change => change.ideas.length > 0)
      ? store.listProfiles().flatMap(other => {
        if (other.id === profile.id) return [{ profile, notebook: townState.notebook }];
        const loaded = store.loadTown(other.id);
        return loaded.ok ? [{ profile: other, notebook: loaded.town.notebook }] : [];
      })
      : [];
    const changeArticle = change => {
      const owners = ideaOwners(change, groups);
      return {
        change, title: change.title, text: change.text, attribution: whoText(change, owners),
        yours: owners.some(owner => owner.id === profile.id), answer: replyTo(change)?.answer,
      };
    };
    const buildingName = kind => economy?.buildings[kind]?.name ?? toolNames[kind];
    const comparisons = unreadOnly ? [] : publishedComparisons().sort((a, b) => b.at - a.at)
      .map(record => ({
        ...comparisonArticle(record, metrics?.[record.metric], buildingName),
        record, status: record.status, beforePicture: record.beforePicture, afterPicture: record.afterPicture,
      }));
    showNewsletter(newsDialog, {
      articles: [...unread.map(changeArticle), ...comparisons, ...read.map(changeArticle)],
      onSeen(article) {
        if (article.change) {
          if (townState.newsSeen.includes(article.change.id)) return;
          townState.newsSeen.push(article.change.id);
        } else {
          const { record, status } = article;
          if (record.seen || record.status !== status) return;
          record.seen = true;
        }
        save();
        updateNewsCount();
      },
      onReply(change, answer) {
        if (replyTo(change)) return;
        addEntry(townState, createReply(change.id, answer));
        save();
      },
    });
  }

  async function openNews() {
    await newsReady;
    if (signal.aborted || !screen.isConnected || screen.querySelector('dialog[open]')) return;
    if (unseenChanges(newsChanges, townState.newsSeen, profile.createdAt).length) showNews({ unreadOnly: true });
  }

  function getConnection() {
    return new Set([...working].map(id => `building:${id}`).concat(
      questEntries.filter(({ quest, done }) => done && ['connected', 'bridge'].includes(quest.condition.type))
        .map(({ questId }) => `quest:${questId}`)));
  }

  function claimQuest(questId) {
    const events = claim(townState, quests, questId, { world, buildings, working, metrics, questState: judged.get(questId) });
    if (!events.length) return events;
    forgetHome();
    const levelUp = events.find(event => event.type === 'levelUp');
    if (levelUp) {
      unlocked = unlockedTools(townState.level);
      build.cancel();
      if (levelUp.expand) {
        const options = levelUp.hill ? { hill: true, seaExists: true } : { sea: levelUp.sea };
        expandTown(world, townState.river, levelUp.expand, options);
        water.wake();
        const roadsChanged = view.sync();
        const now = performance.now();
        syncWalkers(now);
        if (roadsChanged) {
          commuteRoadVersion++;
          syncCommutes(now);
        }
      }
    }
    refreshQuests(true);
    save();
    sfx.play(levelUp ? 'levelUp' : 'claim');
    return events;
  }

  function onRoad({ x, y, z }) {
    return world.get(x, y, z)?.kind === 'road';
  }

  function standPoint(cell, offset) {
    const { x, y, z } = cell;
    const px = x + offset[0];
    const pz = z + offset[1];
    const foot = onRoad(cell) ? surface.topAt(surface.shapeAt(x, y, z), px, pz)
      : surface.floorUnder(px, pz, y - 1);
    return { x: px, y: foot, z: pz };
  }

  function resetWalker(walker, now, cell = startCell(world, walker.home)) {
    walker.cell = walker.destination = cell;
    walker.commuteIndex = undefined;
    walker.onRoad = onRoad(cell);
    walker.from = walker.to = standPoint(cell, walker.offset);
    walker.stepStart = now - stepTime + walker.delay;
  }

  function syncCommutes(now) {
    const routes = new Map();
    for (const walker of walkers.values()) {
      const workplace = jobSites.get(jobs.get(walker.id));
      const { home } = walker;
      const key = workplace ? `${commuteRoadVersion}:${home.id}:${home.turns}:${workplace.id}:${workplace.turns}` : '';
      if (key !== walker.commuteKey) {
        walker.commuteKey = key;
        const previous = walker.route;
        if (key && !routes.has(key)) routes.set(key, commuteRoute(world, home, workplace));
        walker.route = routes.get(key);
        walker.commuteIndex = undefined;
        if (previous && !walker.route) resetWalker(walker, now);
      }
      if (!walker.route || walker.commuteIndex !== undefined) continue;
      const index = walker.route.findIndex(cell => sameCell(cell, walker.destination));
      if (index < 0) resetWalker(walker, now, walker.route[0]);
      walker.commuteIndex = Math.max(0, index);
    }
  }

  function syncWalkers(now) {
    const worldChanged = walkVersion !== world.version;
    if (!worldChanged && walkPopulation === townState.residents.length) return;
    walkVersion = world.version;
    walkPopulation = townState.residents.length;
    const homes = new Map(buildings.list().map(home => [home.id, home]));
    const occupancy = new Map();
    const present = new Set();
    for (const resident of townState.residents) {
      const home = homes.get(resident.home);
      if (!home) continue;
      present.add(resident.id);
      const index = occupancy.get(home.id) ?? 0;
      occupancy.set(home.id, index + 1);
      const walker = walkers.get(resident.id);
      if (!walker) {
        const person = {
          id: resident.id, home, turns: home.turns,
          offset: standOffsets[index % standOffsets.length], delay: (index % 3) * 250,
        };
        resetWalker(person, now);
        walkers.set(resident.id, person);
      } else if (!worldChanged) continue;
      else if (walker.turns !== home.turns || !walker.onRoad || !onRoad(walker.cell)
        || (!sameCell(walker.cell, walker.destination)
          && !roadNeighbors(world, walker.cell.x, walker.cell.y, walker.cell.z)
            .some(cell => sameCell(cell, walker.destination)))) {
        walker.turns = home.turns;
        resetWalker(walker, now);
      } else {
        walker.from = standPoint(walker.cell, walker.offset);
        walker.to = standPoint(walker.destination, walker.offset);
      }
    }
    for (const id of walkers.keys()) {
      if (!present.has(id)) walkers.delete(id);
    }
  }

  function walk(now) {
    if (document.hidden) return;
    for (const walker of walkers.values()) {
      if (!walker.onRoad || now - walker.stepStart < stepTime) continue;
      walker.cell = walker.destination;
      if (walker.commuteIndex !== undefined) {
        walker.commuteIndex = commuteStep(walker.commuteIndex, walker.route.length, townState.weather.clock);
        walker.destination = walker.route[walker.commuteIndex];
      } else walker.destination = nextCell(world, walker.cell, walker.home);
      walker.from = walker.to;
      walker.to = sameCell(walker.cell, walker.destination) ? walker.from : standPoint(walker.destination, walker.offset);
      walker.stepStart = now;
    }
  }

  function stopGuide() {
    guidedEntry = guideTarget = undefined;
    guide.stop();
    guideUI.hide();
  }

  function forgetHome() {
    letterEntry = undefined;
    stopGuide();
    refreshMarkers();
  }

  // 手紙を閉じても、矢印が出ている間と「家の 近く」の依頼では、家の印と範囲を残す。
  function settleHome() {
    if (!letterOpen && !guidedEntry && letterEntry?.quest.condition.type !== 'near') letterEntry = undefined;
    refreshMarkers();
  }

  function showQuestHome(entry, focus) {
    letterOpen = Boolean(entry);
    if (entry || focus !== undefined) letterEntry = entry;
    const home = walkers.get(entry?.residentId)?.home;
    if (home && entry.resident && entry.quest.condition.type !== 'metric') {
      guidedEntry = entry;
      guideTarget = guidePoint(home);
      guide.start(entry.resident);
    } else if (entry || focus !== undefined) stopGuide();
    settleHome();
  }

  function guidePoint(home) {
    const tiles = footprint(home);
    const center = axis => (Math.min(...tiles.map(tile => tile[axis])) + Math.max(...tiles.map(tile => tile[axis]))) / 2;
    return { x: center('x'), z: center('z') };
  }

  function updateGuide(player, yaw) {
    if (!guidedEntry) return;
    const target = walkers.has(guidedEntry.residentId) ? guideTarget : null;
    const marker = guide.update({ player, yaw, target });
    if (marker) guideUI.show(marker);
    else {
      stopGuide();
      settleHome();
    }
  }

  function refreshMarkers() {
    const signs = new Map();
    for (const [id, { anchor, building }] of facilities) {
      if (unusable.has(id)) continue;
      const [x, y, z] = anchor;
      const raised = [x, y + 0.55, z];
      const { produce, auto } = economy.buildings[building.kind];
      const recipe = economy.recipesById.get(auto);
      const full = recipe && Object.entries(recipe.out).some(([item, n]) => (townState.items[item] ?? 0) + n > ITEM_LIMIT)
        || produce && Object.keys(produce).some(item => townState.items[item] === ITEM_LIMIT);
      if (isRipe(townState, building, economy.buildings)) signs.set(id, { anchor: raised, text: '★', kind: 'ripe' });
      else if (!working.has(id)) signs.set(id, { anchor: raised, text: roadNeeded });
      else if (full) signs.set(id, { anchor: raised, text: 'いっぱい' });
      else if (recipe && !canAfford(townState, recipe.in)) {
        signs.set(id, { anchor: raised, text: 'ざいりょうが たりないよ' });
      }
    }
    const home = letterEntry && walkers.get(letterEntry.residentId)?.home;
    const condition = letterEntry?.quest.condition;
    const radius = condition?.type === 'near' ? condition.radius : 0;
    for (const [id, anchor] of troubledHomes) {
      if (id !== home?.id) signs.set(id, { anchor, text: '😟', kind: 'home' });
    }
    for (const [id, sign] of brokenSigns) signs.set(`broken:${id}`, sign);
    if (home) {
      const [x, y, z] = buildingAnchor(home);
      const face = troubledHomes.has(home.id) ? ' 😟' : '';
      const work = plainRuby(workText(getWorkplace(letterEntry.residentId)));
      signs.set('home', { anchor: [x, y + 1.05, z], text: `${letterEntry.resident.name}さんの家${face}\n${work}`, kind: 'home' });
      signs.set('home-arrow', { anchor: [x, y, z], text: '⬇', kind: 'arrow' });
    }
    const rangeKey = home && radius ? `${home.id}:${radius}:${world.version}` : '';
    if (rangeKey !== rangeVersion) {
      rangeVersion = rangeKey;
      view.markers.setRange(rangeKey ? nearTiles(world, home, radius) : []);
    }
    view.markers.setSigns(signs);
  }

  // 道の通いと街の数字は重いので、続けて置く間は待って1回にまとめる。
  function settlePlacements() {
    if (signal.aborted) return;
    syncCommutes(performance.now());
    refreshQuests(false, recalculateMetrics());
  }

  function changed(blocks, direction, sound, buildingChanged = false, deferMetrics = false) {
    water.wake();
    if (buildingChanged) turns = buildingTurns();
    const roadsChanged = view.pop(blocks, direction);
    const now = performance.now();
    syncWalkers(now);
    if (roadsChanged) commuteRoadVersion++;
    if (buildingChanged) {
      updateFloodRisk();
      applyFlood();
      syncBrokenSigns();
      syncJobs(now);
    }
    if (deferMetrics) {
      settle.soon();
      economyUI.update(buildingCost(build.tool), questEntries);
    } else {
      if (roadsChanged && !buildingChanged) settle.soon();
      refreshQuests(false, buildingChanged && recalculateMetrics());
    }
    sfx.play(sound);
    later.soon();
  }

  function placementBlocked(message = 'あいている上の面をえらんでね') {
    sfx.play('blocked');
    notices.show(plainRuby(message), { kind: 'info' });
  }

  function digAt({ x, y, z }) {
    if (screen.querySelector('dialog[open]')) return false;
    if (!economy) {
      placementBlocked(economyLoading ? 'ざいりょうの データを よんでいるよ' : economyUnavailable);
      return false;
    }
    const block = world.get(x, y, z);
    const result = dig(townState, world, x, y, z, economy.finds);
    if (!result.ok) return false;
    const player = play.player;
    if (player.grounded && player.y === y && Math.round(player.x) === x && Math.round(player.z) === z) {
      const below = { ...player, y: surface.floorUnder(player.x, player.z, y) };
      if (below.y < y && fits(surface, world.bounds, below)) play.goTo(below);
    }
    changed([block], 'out', 'erase');
    view.markers.showDelivery(deliveryLabel(result.items) || 'いっぱい', [x, y - 0.5, z], performance.now());
    if (result.found) {
      const find = economy.finds.find(({ id }) => id === result.found);
      notices.show('新しい ものを 見つけたよ！');
      economyUI.showFindQuiz(find);
    }
    return true;
  }

  function canBuild({ kind, x, y, z, turns }, blockedMessage) {
    if (paidTools.has(kind) && !economy) {
      placementBlocked(economyLoading ? 'ざいりょうの データを よんでいるよ' : economyUnavailable);
      return false;
    }
    const problem = economy && placementProblem(kind, world, buildings, x, y, z, turns, economy.buildings);
    if (problem) {
      placementBlocked(blockedMessage ?? problem);
      return false;
    }
    const cost = buildingCost(kind);
    if (!canAfford(townState, cost)) {
      const shortages = missing(townState, cost);
      placementBlocked(blockedMessage ?? shortages.map(({ item, need }) => `${itemName(item)}が あと${need}こ たりないよ`).join('。'));
      return false;
    }
    if (!buildings.canPlace(kind, x, y, z, turns)) {
      placementBlocked(blockedMessage);
      return false;
    }
    return true;
  }

  function lineLimit(kind) {
    if (paidTools.has(kind) && !economy) return 0;
    let limit = ROAD_LINE;
    for (const [item, n] of Object.entries(buildingCost(kind))) {
      if (n > 0) {
        const count = item === 'money' ? townState.money : townState.items[item] ?? 0;
        limit = Math.min(limit, Math.floor(count / n));
      }
    }
    return limit;
  }

  let weatherMetrics = {};
  function metricsUnder(weather) {
    if (weather === townState.weather.today) return metrics;
    if (weatherMetrics.current !== metrics || weatherMetrics.weather !== weather) {
      const town = { ...townState, weather: { ...townState.weather, today: weather } };
      weatherMetrics = {
        current: metrics, weather,
        values: computeMetrics(world, buildings, town, economy.buildings, working, {}, flood),
      };
    }
    return weatherMetrics.values;
  }

  function townPicture({ x, z, yaw }) {
    return view.capture({ target: { x, z }, yaw, pitch: PITCH_SLANT, distance: 22 });
  }

  function putBuilding(action, blockedMessage) {
    const { kind, x, y, z, turns } = action;
    const metric = metrics && comparisonFor(kind, metrics, visibleMetrics(townState));
    let beforeView;
    let beforePicture = null;
    if (metric && !townState.comparisons.some(record => record.metric === metric && record.status !== 'better')) {
      const tiles = footprint(action);
      const xs = tiles.map(tile => tile.x);
      const zs = tiles.map(tile => tile.z);
      beforeView = { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2, yaw: play.spot.yaw };
      beforePicture = townPicture(beforeView);
    }
    const building = buildings.place(kind, x, y, z, turns);
    if (!building) {
      placementBlocked(blockedMessage);
      return;
    }
    if (metric) recordBuild(townState, kind, metric, { before: metrics[metric], view: beforeView, picture: () => beforePicture });
    pay(townState, buildingCost(kind));
    if (kind === 'house') {
      moveIn(townState, building);
      refill(townState, quests);
    }
    if (kind === 'ranch') syncAnimals();
    return building;
  }

  function placeBuilding(action, blockedMessage, deferMetrics = false) {
    const building = putBuilding(action, blockedMessage);
    if (building) changed(buildingBlocks(building), 'in', 'place', true, deferMetrics);
    return building;
  }

  function placeLine(kind, cells) {
    const blocks = [];
    if (kind === 'road') {
      for (const cell of cells) {
        const block = { ...cell, kind };
        world.set(block);
        blocks.push(block);
      }
    } else {
      for (const cell of cells) {
        const action = { ...cell, kind, turns: 0 };
        if (!canBuild(action)) break;
        const building = putBuilding(action);
        if (!building) break;
        blocks.push(...buildingBlocks(building));
      }
    }
    if (!blocks.length) return false;
    changed(blocks, 'in', 'place', kind !== 'road', kind !== 'road');
    return true;
  }

  async function quizBeforeBuilding(action, { active, solved, close }) {
    if (waitingForQuestions) return close();
    const { kind } = action;

    waitingForQuestions = true;
    const questions = await questionsReady;
    waitingForQuestions = false;
    if (signal.aborted || !active() || screen.querySelector('dialog[open]')) return close();
    if (!questions) {
      notices.show('もんだいを よみこめませんでした', { kind: 'warn' });
      return close();
    }
    openQuiz(screen, {
      questions, level: profile.difficulty, history, scene: QUIZ_SCENES[kind],
      onSolved: solved, onClose: close,
    });
  }

  function craft(building, recipe) {
    if (!working.has(building.id)) return roadNeeded;
    const error = startCraft(townState, building.id, recipe, economy.names);
    if (error) return error;
    refreshQuests(true);
    save();
    return null;
  }

  function collectHarvest(building) {
    if (unusable.has(building.id)) return false;
    const bonus = harvest(townState, building, economy.buildings);
    if (!bonus) return false;
    const label = deliveryLabel(bonus);
    const now = performance.now();
    view.markers.showDelivery(label || 'いっぱい', buildingAnchor(building), now);
    syncCropLooks();
    refreshQuests(true);
    sfx.play('claim');
    save();
    return true;
  }

  function refundBuilding(building) {
    const previous = { ...townState.items, money: townState.money };
    const cost = buildingCost(building.kind);
    refund(townState, cost);
    if (economy) cancelCrafts(townState, building.id, economy.recipes);
    const returned = Object.entries({ ...townState.items, money: townState.money })
      .filter(([id, n]) => n > (previous[id] ?? 0))
      .map(([id, n]) => `${itemName(id)} ${n - (previous[id] ?? 0)}こ`);
    if (returned.length) notices.show(`${returned.join('、')}が もどったよ`);
  }

  function onWalkTap(x, y) {
    const id = view.pickPerson(x, y);
    const person = people.find(person => person.id === id);
    if (person) {
      if (!inReach(play.player, { ...person, y: person.y + 1 })) {
        tappedBuilding = undefined;
        play.walkTo({ x: person.x, y: person.y, z: person.z });
        return 'done';
      }
      if (questsUI.showResident(id)) return 'done';
    }
    const star = facilities.get(view.pickHarvest(x, y));
    if (star) {
      const [x, y, z] = star.anchor;
      if (inReach(play.player, { x, y, z }) && collectHarvest(star.building)) {
        tappedBuilding = undefined;
        return 'done';
      }
    }
    const brokenId = view.pickBroken(x, y);
    const broken = brokenId && buildings.list().find(building => building.id === brokenId);
    const hit = broken ? null : view.pick(x, y);
    const target = broken || (hit && buildings.at(hit.x, hit.y, hit.z));
    tappedBuilding = undefined;
    if (!target) return 'walk';
    if (!footprint(target).some(tile => inReach(play.player, tile))) {
      if (!getEasy()) return 'walk';
      play.walkTo(frontSpot({ ...spotOptions, building: target }));
      return 'done';
    }
    const actions = actionsOf(target);
    if (!actions.length) return 'walk';
    if (actions.includes('harvest') && collectHarvest(target)) return 'done';
    if (actions.includes('craft')) economyUI.showCraft(target);
    else if (!letterOpen) tappedBuilding = target;
    return 'done';
  }

  function actionsOf(building) {
    if (!economy) return [];
    const { id, kind } = building;
    return buildingActions({
      kind, broken: brokenSigns.has(id), usable: !unusable.has(id),
      ripe: isRipe(townState, building, economy.buildings), station: economy.buildings[kind]?.station,
    });
  }

  function canShowNearCard() {
    return buildBar.dataset.mode === 'walk' && !letterOpen && !screen.querySelector('dialog[open]');
  }

  function reachableBuilding(building, player) {
    if (!building) return false;
    const tiles = footprint(building);
    const [{ x, y, z }] = tiles;
    return buildings.at(x, y, z) === building && tiles.some(tile => inReach(player, tile));
  }

  function updateNearCard({ player, yaw }, now) {
    shownBuilding = undefined;
    if (!canShowNearCard()) {
      tappedBuilding = undefined;
      nearScan = undefined;
      nearCard.show(null);
      return;
    }
    if (!reachableBuilding(tappedBuilding, player)) tappedBuilding = undefined;
    const { x, y, z } = player;
    const cell = `${Math.round(x)}:${Math.round(y)}:${Math.round(z)}`;
    if (!tappedBuilding && (!nearScan || now - nearScan.now >= 250
      || nearScan.cell !== cell || nearScan.yaw !== yaw || nearScan.version !== world.version)) {
      const ahead = buildingAhead({ player, yaw, buildings, actionsOf });
      nearScan = { now, cell, yaw, version: world.version, ahead };
    }
    const building = tappedBuilding ?? nearScan?.ahead;
    if (reachableBuilding(building, player)) {
      const actions = actionsOf(building);
      if (tappedBuilding ? actions.length : actions.some(action => action !== 'turn')) {
        shownBuilding = building;
        const { id, kind } = building;
        const resident = kind === 'house' && townState.residents.find(person => person.home === id);
        nearCard.show({
          id, actions, title: resident ? `${resident.name}さんの 家` : toolNames[kind],
          cost: actions.includes('repair') ? costText(repairCost(kind, economy.buildings, profile.difficulty), itemName) : '',
        });
        return;
      }
    }
    nearCard.show(null);
  }

  function useNearAction(id, action) {
    const building = shownBuilding;
    if (building?.id !== id || !canShowNearCard() || !reachableBuilding(building, play.player)
      || !actionsOf(building).includes(action)) return;
    if (action === 'repair') {
      const result = repair(townState, id, building.kind, economy.buildings, profile.difficulty);
      if (!result.ok) {
        placementBlocked(`${itemName(result.missing)}が たりないよ`);
        return;
      }
      syncUnusable();
      syncJobs(performance.now());
      view.setBroken(townState.broken);
      syncBrokenSigns();
      refreshQuests(true, recalculateMetrics());
      save();
      sfx.play('claim');
      notices.show('なおったよ！');
    } else if (action === 'harvest') collectHarvest(building);
    else if (action === 'craft') economyUI.showCraft(building);
    else if (action === 'turn') turnBuilding(building);
  }

  function turnBuilding(building) {
    const { id, kind } = building;
    const check = placementCheck(kind, world, buildings, economy.buildings);
    const occupants = [{ ...play.player, self: true }];
    for (const { home, from, to, t = 0 } of walkers.values()) {
      if (home.id === id) continue;
      const x = from.x + (to.x - from.x) * t;
      const z = from.z + (to.z - from.z) * t;
      occupants.push({ x, y: surface.floorUnder(x, z, Math.max(from.y, to.y) + 0.3), z });
    }
    const result = buildings.turn(id, candidate => {
      const { x, y, z, turns } = candidate;
      const reason = check(x, y, z, turns);
      if (reason) return reason;
      const overlap = overlapsPeople(buildingBlocks(candidate), occupants, turns);
      if (overlap === 'self') return 'じぶんが 立って いるよ。すこし はなれてね';
      if (overlap === 'resident') return '人が 立って いるよ。ほかの ところに してね';
      return null;
    });
    if (!result || result.problem) {
      if (result) placementBlocked(result.problem);
      return;
    }
    const before = getConnection();
    const stage = cropStages.get(id);
    turns.set(id, building.turns);
    if (view.sync(buildingBlocks({ ...result.before, id }, stage))) commuteRoadVersion++;
    if (kind === 'ranch') syncAnimals();
    if (walkers.get(guidedEntry?.residentId)?.home === building) guideTarget = guidePoint(building);
    changed(buildingBlocks(building, stage), 'in', 'turn', true);
    if ([...getConnection()].some(key => !before.has(key))) notices.show('つながったよ！');
  }

  function eraseBuilding(id) {
    const building = buildings.list().find(entry => entry.id === id);
    if (!building) return false;
    if (paidTools.has(building.kind) && !economy) {
      placementBlocked(economyLoading ? 'ざいりょうの データを よんでいるよ' : economyUnavailable);
      return false;
    }
    if (!buildings.remove(id)) return false;
    const stage = cropStages.get(id);
    cropStages.delete(id);
    forgetFarm(townState, id);
    forgetBuilding(townState, id);
    if (unusable.has(id)) syncUnusable();
    if (brokenSigns.has(id)) view.setBroken(townState.broken);
    if (building.kind === 'ranch') syncAnimals();
    refundBuilding(building);
    if (building.kind === 'house') {
      const leaving = moveOut(townState, id);
      if (leaving.length) notices.show(`${leaving.map(resident => `${resident.name}さん`).join('、')}が ひっこしました`);
      refill(townState, quests);
    }
    changed(buildingBlocks(building, stage), 'out', 'erase', true);
    return true;
  }

  async function openQuests() {
    let loaded;
    try {
      loaded = await fetchJson('src/town/quests.json', signal);
      if (!Array.isArray(loaded) || !loaded.length || !loaded.every(entry => entry && validQuest(entry))) {
        throw new TypeError('Invalid quest data');
      }
    } catch {
      if (signal.aborted) return;
      loadingQuests = false;
      questsUI.update();
      notices.show('いらいを よみこめませんでした', { kind: 'warn' });
      return;
    }
    if (signal.aborted) return;
    loadingQuests = false;
    quests = loaded;
    questById = new Map(quests.map(quest => [quest.id, quest]));
    townState.open = townState.open.filter(entry => {
      const quest = questById.get(entry.questId);
      return quest && (quest.recur ? quest.recur === townState.recur.open : quest.level === townState.level);
    });
    if (Object.hasOwn(ISSUES, townState.recur.open) && !townState.open.some(entry => questById.get(entry.questId).recur)) {
      townState.recur.open = null;
    }
    refill(townState, quests);
    refreshQuests();
    save();
  }
  let economyTimer;
  if (townState.broken.length) view.setBroken(townState.broken);
  syncBrokenSigns();
  updateWeatherDisplay();
  if (resumedForecast) notices.show(forecastNotices[resumedForecast.kind]);
  syncWalkers(performance.now());
  syncAnimals();
  refreshQuests();
  build.setMode('walk');
  if (!profile.hero) openCharacters();
  else showFirstGuide();
  void openQuests();

  function advanceWeather(periodChanged) {
    const forced = townState.open.some(({ questId }) => questId === 'q15-01') && !townState.cleared.includes('q15-01');
    const events = tickWeather(townState, 1, { rand: Math.random, session, forced });
    if (periodChanged) updateFloodRisk();
    applyFlood();
    const messages = [];
    for (const { type, kind } of events) {
      if (type === 'forecast') messages.push(forecastNotices[kind]);
      if (type === 'storm') {
        messages.push(kind === 'heavy' ? '大雨が ふって きたよ' : '台風が きたよ');
        if (kind === 'heavy' && profile.difficulty === 'easy') {
          messages.push('水に つかった たてものは、水が 引くまで つかえないよ');
        }
      }
      if (type === 'stormEnd') {
        const damaged = resolveStorm(townState, kind, { buildings, difficulty: profile.difficulty, rand: Math.random });
        if (kind === 'heavy') {
          view.setFlood(new Set());
          displayedFlood = undefined;
          messages.push(`雨が やんだよ。水に つかった たてものは ${townState.weather.lastFlooded}こ だったよ`);
        } else messages.push('台風が すぎたよ');
        if (damaged.length) {
          view.setBroken(townState.broken);
          syncBrokenSigns();
        }
        if (townState.broken.length && profile.difficulty !== 'easy') {
          messages.push(`こわれた たてものが ${townState.broken.length}こ あるよ。🗺️で さがして なおそう`);
        }
        syncUnusable();
      }
    }
    updateWeatherDisplay();
    return messages;
  }

  function advanceEconomy() {
    if (document.hidden) return;
    const periodChanged = Math.floor((townState.clock + 1) / metricInterval) !== Math.floor(townState.clock / metricInterval);
    const weather = townState.weather.today;
    const weatherMessages = advanceWeather(periodChanged);
    const workingChanged = syncWorking();
    const now = performance.now();
    if (periodChanged || jobsDirty) syncJobs(now);
    const events = tick(townState, world, buildings, economy.buildings, 1, working, workers);
    restPick(townState, 1);
    const crafted = tickCraft(townState, economy.recipes, 1, working);
    const factoryEvents = runFactories(townState, buildings, economy.buildings, economy.recipes, 1, working);
    const rain = townState.weather.today === 'rain' || townState.weather.today === 'heavy';
    const ripe = growFarms(townState, buildings, economy.buildings, rain ? 1.5 : 1, working);
    const blocked = movingInBlocked(townState, metrics, visibleMetrics(townState));
    const meals = tickFood(townState, buildings, economy.items, 1, undefined, { blocked, unusable });
    if (meals.some(event => event.type === 'waitingToMoveIn')) {
      notices.show('こまって いる 人が 多いから、ひっこして くる 人が まって いるよ');
    }
    for (const { type, buildingId, item, n } of events) {
      if (type !== 'produced') continue;
      const facility = facilities.get(buildingId);
      if (!facility) continue;
      view.markers.showDelivery(`${economy.items.get(item).icon}+${n}`, facility.anchor, now);
    }
    const factoryMade = factoryEvents.filter(event => event.type === 'made');
    for (const { buildingId, recipeId } of factoryMade) {
      const { anchor } = facilities.get(buildingId);
      const { out } = economy.recipesById.get(recipeId);
      view.markers.showDelivery(deliveryLabel(out), anchor, now);
    }
    const arrivals = new Set(meals.filter(event => event.type === 'movedIn').flatMap(event => event.residentIds));
    if (arrivals.size) {
      syncWalkers(now);
      refill(townState, quests);
      const names = townState.residents.filter(({ id }) => arrivals.has(id)).map(({ name }) => `${name}さん`);
      notices.show(`${names.join('、')}が ひっこして きたよ`);
    }
    syncCropLooks();
    const metricsChanged = (periodChanged || workingChanged || weather !== townState.weather.today) && recalculateMetrics();
    const comparisonsChanged = tickComparisons(townState, metrics, 1, townPicture, Date.now(), metricsUnder);
    const recurring = !loadingQuests && tickRecur(townState, metrics, quests, 1);
    const changed = workingChanged || weatherMessages.length > 0 || recurring
      || crafted.length > 0 || factoryMade.length > 0 || meals.length > 0 || ripe.length > 0
      || events.some(event => event.type !== 'full');
    if (changed || metricsChanged) refreshQuests(Boolean(changed), metricsChanged);
    else economyUI.update(buildingCost(build.tool), questEntries);
    if (changed || periodChanged || comparisonsChanged.length) save();
    if (comparisonsChanged.length) updateNewsCount();
    if (weatherMessages.length) notices.show(weatherMessages.join('。'));
    if (comparisonsChanged.some(record => record.status === 'better')) {
      notices.show('📰 まちが よく なったよ！ かいぜんだよりを 見てね');
    }
  }

  function saveElapsedTime(saveTime = true) {
    if (!later.flush() && saveTime && townState.clock !== savedClock) writeSave();
  }

  function updateEconomyTimer() {
    clearInterval(economyTimer);
    if (document.hidden) saveElapsedTime();
    else if (economy) economyTimer = setInterval(advanceEconomy, 1000);
  }

  document.addEventListener('visibilitychange', () => {
    updateEconomyTimer();
    if (document.hidden) saveSpot();
  }, { signal });
  window.addEventListener('pagehide', () => {
    saveElapsedTime();
    saveSpot();
  }, { signal });

  async function openEconomy() {
    try {
      const data = await loadEconomy(path => fetchJson(path, signal), paidTools);
      if (signal.aborted) return;
      economy = data;
    } catch {
      if (signal.aborted) return;
      notices.show(economyUnavailable, { kind: 'warn' });
    }
    economyLoading = false;
    if (!economy) return;
    updateFloodRisk();
    syncJobs(performance.now());
    refreshQuests(true, recalculateMetrics());
    syncCropLooks();
    updateEconomyTimer();
  }
  void openEconomy();

  const waterTimer = setInterval(() => {
    if (document.hidden || !water.busy) return;
    const { changed: blocks } = water.step();
    if (!blocks.length) return;
    const roadsChanged = view.sync(blocks);
    const now = performance.now();
    syncWalkers(now);
    if (roadsChanged) {
      commuteRoadVersion++;
      syncCommutes(now);
    }
    refreshQuests(false, roadsChanged && recalculateMetrics());
  }, WATER_INTERVAL_MS);
  const walkTimer = setInterval(() => walk(performance.now()), walkInterval);

  function render(now) {
    const started = performance.now();
    const inside = play.advance(now);
    for (const walker of walkers.values()) walker.t = Math.min(1, Math.max(0, (now - walker.stepStart) / stepTime));
    people = crowd.update(walkers.values(), inside.player, inside.dt);
    build.update({ ...inside, people, now });
    updateNearCard(inside, now);
    updateGuide(inside.player, inside.yaw);
    view.setInside({ ...inside, people });
    view.render(now);
    if (showFps) {
      frameCount++;
      frameTime += performance.now() - started;
      const elapsed = now - sampleTime;
      if (elapsed >= 500) {
        const { calls, triangles } = view.info();
        fps.textContent = `${Math.round(frameCount * 1000 / elapsed)} FPS ${(frameTime / frameCount).toFixed(1)}ms ${calls} ${Math.round(triangles / 1000)}k`;
        frameCount = frameTime = 0;
        sampleTime = now;
      }
    }
    frame = requestAnimationFrame(render);
  }
  frame = requestAnimationFrame(render);

  return {
    ...notebook,
    getTown, openNews, goSafe, setHero, openCharacters,
    get spot() { return play.spot; },
    stop({ save = true, saveTime = false } = {}) {
      saving = save;
      saveElapsedTime(saveTime);
      saveSpot();
      listeners.abort();
      clearInterval(economyTimer);
      clearInterval(waterTimer);
      clearInterval(walkTimer);
      cancelAnimationFrame(frame);
      build.cancel();
      stopGuide();
      view.dispose();
      screen.remove();
    },
  };
}
