import { sfx } from '../audio/sfx.js';
import { cancelCrafts, startCraft, tickCraft } from '../economy/craft.js';
import { dig, PICK_MAX, restPick } from '../economy/dig.js';
import { forgetBuilding as forgetFarm, growFarms, growthStage, harvest, isRipe } from '../economy/farm.js';
import { runFactories } from '../economy/factory.js';
import { tickFood } from '../economy/food.js';
import { ITEM_LIMIT, canAfford, missing, pay, refund } from '../economy/inventory.js';
import { isFacility, placementProblem, roadNeeded, tick, workingSet } from '../economy/industry.js';
import { comparisonFor, dropOldestPicture, recordBuild, tickComparisons } from '../news/compare.js';
import { ideaOwners, unseenChanges, validChanges, whoText } from '../news/news.js';
import { addEntry, createEntry, createReply } from '../notes/notebook.js';
import { decideAction, needsQuiz, QUIZ_SCENES } from '../play/actions.js';
import { DISTANCE_MAX, homePose, lerpPose, panBy, PITCH_TOP, PITCH_SLANT, rotateBy, rotateStep, togglePitch, zoomBy } from '../play/camera.js';
import { QuizHistory } from '../quiz/history.js';
import { loadQuestions } from '../quiz/questions.js';
import { plainRuby } from '../quiz/ruby.js';
import { ranchAnimals } from '../render/animals.js';
import { createView } from '../render/view.js';
import { fromTownSave, toTownSave } from '../save/save.js';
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
import { comparisonArticle, showNewsletter } from './newsletter.js';
import { notices } from './notices.js';
import { bindEconomy, loadEconomy, repairLabel, townVoiceText, weatherLabel, workText } from './economy.js';
import { bindQuests, toolNames } from './quests.js';
import { openQuiz } from './quiz.js';

const tapDistance = 8;
const tapTime = 300;
const repeatDigTime = 300;
const transitionTime = 300;
const halfwayPitch = (PITCH_TOP + PITCH_SLANT) / 2;
const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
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

function bindCamera(canvas, container, view, getBounds, onTap, signal) {
  const pointers = new Map();
  const angleButton = container.querySelector('#camera-angle');
  let pose = homePose(getBounds());
  let transition;
  let candidate;
  view.setPose(pose);

  function moveTo(to) {
    transition = { from: pose, to, start: performance.now() };
    updateAngleButton(to);
  }

  function updateAngleButton(next) {
    angleButton.textContent = next.pitch >= halfwayPitch ? 'ななめ' : '上から';
  }

  function interruptTransition() {
    transition = undefined;
    updateAngleButton(pose);
  }

  function followGround(anchor, screen) {
    const underPointer = view.groundAt(screen.x, screen.y);
    if (!anchor || !underPointer) return;
    pose = panBy(pose, anchor.x - underPointer.x, anchor.z - underPointer.z, getBounds());
    view.setPose(pose);
  }

  function zoom(scale) {
    return zoomBy(pose, scale, Math.max(DISTANCE_MAX, homePose(getBounds()).distance));
  }

  function movePair(previous, next, other) {
    const center = midpoint(previous, other);
    const anchor = view.groundAt(center.x, center.y);
    const oldX = previous.x - other.x;
    const oldY = previous.y - other.y;
    const newX = next.x - other.x;
    const newY = next.y - other.y;
    const oldGap = Math.hypot(oldX, oldY);
    const newGap = Math.hypot(newX, newY);
    if (oldGap >= 2 && newGap >= 2) {
      const turn = Math.atan2(newY, newX) - Math.atan2(oldY, oldX);
      pose = rotateBy(zoom(oldGap / newGap), Math.atan2(Math.sin(turn), Math.cos(turn)));
      view.setPose(pose);
    }
    followGround(anchor, midpoint(next, other));
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 && !(event.pointerType === 'mouse' && event.button === 2)) return;
    const point = { x: event.clientX, y: event.clientY, button: event.button, type: event.pointerType };
    pointers.set(event.pointerId, point);
    canvas.setPointerCapture(event.pointerId);
    candidate = pointers.size === 1 && event.button === 0
      ? { ...point, id: event.pointerId, start: performance.now() }
      : undefined;
  }, { signal });

  canvas.addEventListener('pointermove', event => {
    let previous = pointers.get(event.pointerId);
    if (!previous) return;
    const next = { ...previous, x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, next);
    if (candidate?.id === event.pointerId) {
      if (Math.hypot(next.x - candidate.x, next.y - candidate.y) < tapDistance) return;
      previous = candidate;
      candidate = undefined;
    }

    if (pointers.size === 1) {
      interruptTransition();
      if (next.button === 2) {
        pose = rotateBy(pose, -(next.x - previous.x) * 2 * Math.PI / Math.max(1, canvas.clientHeight));
        view.setPose(pose);
      } else {
        followGround(view.groundAt(previous.x, previous.y), next);
      }
    } else if (pointers.size === 2 && next.type === 'touch') {
      const other = [...pointers.values()].find(point => point !== next);
      if (other.type !== 'touch') return;
      interruptTransition();
      movePair(previous, next, other);
    }
  }, { signal });

  function finishPointer(event) {
    pointers.delete(event.pointerId);
    if (candidate?.id !== event.pointerId) return;
    const { x, y, start } = candidate;
    candidate = undefined;
    if (event.type === 'pointerup' && performance.now() - start < tapTime
      && Math.hypot(event.clientX - x, event.clientY - y) < tapDistance) {
      onTap(event.clientX, event.clientY, event.timeStamp);
    }
  }

  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(event, finishPointer, { signal });
  }
  canvas.addEventListener('contextmenu', event => event.preventDefault(), { signal });
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    interruptTransition();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
    pose = zoom(Math.exp(event.deltaY * unit * 0.0015));
    view.setPose(pose);
  }, { passive: false, signal });

  for (const button of container.querySelectorAll('[data-rotate]')) {
    button.addEventListener('click', () => moveTo(rotateStep(transition?.to ?? pose, Number(button.dataset.rotate))), { signal });
  }
  angleButton.addEventListener('click', () => moveTo(togglePitch(transition?.to ?? pose)), { signal });
  container.querySelector('#camera-home').addEventListener('click', () => moveTo(homePose(getBounds())), { signal });

  return {
    get yaw() { return pose.yaw; },
    focusHome({ x, y, z }) {
      const distance = 16;
      const rise = y / Math.sin(pose.pitch);
      // Bring the aim toward the viewer so the house sits above the letter.
      const offset = distance * 0.32 / Math.sin(pose.pitch) - rise * Math.cos(pose.pitch);
      moveTo({ ...pose, distance: distance + rise, target: {
        x: x + Math.sin(pose.yaw) * offset,
        z: z + Math.cos(pose.yaw) * offset,
      } });
    },
    showExpansion(sea) {
      const bounds = getBounds();
      const next = homePose(bounds);
      if (sea) next.target.z = bounds.z1 - 2;
      moveTo(next);
    },
    advance(now) {
      if (!transition) return;
      const { from, to, start } = transition;
      const t = Math.min(1, Math.max(0, (now - start) / transitionTime));
      pose = lerpPose(from, to, t * t * (3 - 2 * t));
      view.setPose(pose);
      if (t === 1) transition = undefined;
    },
  };
}

function buildingBlocks({ id, kind, x, y, z, turns }, stage) {
  return structureBlocks(kind, x, y, z, turns, { id, stage }).map(block => ({ ...block, turns }));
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

export function startTown(container, { profile, town, store }) {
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
  const buildingActions = screen.querySelector('#building-actions');
  const turnButton = screen.querySelector('#turn');
  const repairButton = screen.querySelector('#repair');
  const pickPower = screen.querySelector('#pick-power');
  const fps = screen.querySelector('#fps');
  const showFps = new URLSearchParams(window.location.search).has('fps');
  fps.hidden = !showFps;

  const { world, buildings, lastTurns: savedTurns, town: townState } = fromTownSave(town);
  const previousSession = townState.lastSession;
  townState.lastSession = { played: 0, asked: false };
  const session = createSession();
  let lastTurns = savedTurns;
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
  const getTown = () => toTownSave(world, buildings, lastTurns, townState);
  const notebook = { previousSession, addNote, markAsked, metricsNow };
  const cropStages = new Map();
  const renderWorld = {
    get bounds() { return world.bounds; },
    get: (x, y, z) => world.get(x, y, z),
    all: () => {
      const turns = new Map(buildings.list().map(building => [building.id, building.turns]));
      return world.all().map(block => block.building ? {
        ...block,
        kind: block.kind === 'farmSprout' ? cropLooks[cropStages.get(block.building) ?? 0] : block.kind,
        turns: turns.get(block.building),
      } : block);
    },
  };
  let view;
  try {
    view = createView(canvas, renderWorld);
  } catch (error) {
    notices.show('このブラウザでは 3D で見られません', { kind: 'warn' });
    // Keep unexpected rendering errors visible in the console.
    console.error(error);
    return {
      ...notebook, getTown, openNews,
      stop({ saveTime = false } = {}) {
        if (saveTime) saveElapsedTime();
        listeners.abort();
        screen.remove();
      },
    };
  }

  const resumedForecast = resumeWeather(townState);
  const questionsReady = loadQuestions(path => fetchJson(path, signal)).catch(() => null);
  let storage;
  try {
    storage = window.localStorage;
  } catch {
    // Quiz history stays in memory when storage is disabled.
  }
  const history = new QuizHistory(storage, profile.id);
  let waitingForQuestions = false;

  const water = new WaterSim(world);
  const camera = bindCamera(canvas, screen, view, () => world.bounds, tap, signal);
  let tool = 'grass';
  let lastDigTap;
  let unlocked = unlockedTools(townState.level);
  let selectedBuilding;
  let turnAnchor;
  let shake;
  let frame;
  let frameCount = 0;
  let sampleTime = performance.now();
  const toolButtons = screen.querySelectorAll('[data-tool]');
  const unlockLevels = new Map(Object.entries(LEVELS).flatMap(([level, { unlock = [] }]) =>
    unlock.map(kind => [kind, Number(level)])));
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
  let repairLabelVersion;
  let brokenSigns = new Map();
  const metricSources = {};
  let troubledHomes = new Map();
  let troubledVersion;
  let troubledResident;
  let facilities = new Map();
  let letterEntry;
  let rangeVersion;
  const economyUI = bindEconomy(screen, {
    town: townState, getData: () => economy, getTownVoice,
    isWorking: id => working.has(id), onCraft: craft, signal,
  });
  const questsUI = bindQuests(screen, {
    signal, getState: getQuestState, getItemName: itemName, getWorkplace, onLetter: showQuestHome, onClaim: claimQuest,
  });

  function itemName(id) {
    return id === 'money' ? 'お金' : economy?.names[id] ?? 'ざいりょう';
  }

  function buildingCost(kind) {
    return economy?.buildings[kind]?.cost ?? {};
  }

  function updatePickPower() {
    pickPower.hidden = tool !== 'dig';
    if (!pickPower.hidden) pickPower.textContent = `⛏ ${townState.pick}/${PICK_MAX}`;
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
    let changed = false;
    for (const [id, { building }] of facilities) {
      if (building.kind !== 'farm') continue;
      const stage = growthStage(townState, building, economy.buildings);
      if (stage === (cropStages.get(id) ?? 0)) continue;
      cropStages.set(id, stage);
      changed = true;
    }
    if (changed) view.sync();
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
    if (weatherOverlay.dataset.weather !== today) weatherOverlay.dataset.weather = today;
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
    for (const walker of walkers.values()) walker.mark = null;
    for (const { residentId, done } of questEntries) {
      const walker = walkers.get(residentId);
      if (walker) walker.mark = done ? '★' : '!';
    }
    updateMetricDisplays();
    questsUI.update();
    economyUI.update(buildingCost(tool), questEntries);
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
    savedClock = townState.clock;
    townState.lastSession.played = Math.round(session.played);
    let result = store.saveTown(profile.id, getTown());
    if (!result.ok && (result.quotaExceeded || store.available())) {
      while (!result.ok && dropOldestPicture(townState)) {
        result = store.saveTown(profile.id, getTown());
      }
    }
    if (!result.ok) {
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

  function updateTools() {
    for (const button of toolButtons) {
      const kind = button.dataset.tool;
      button.hidden = !unlocked.has(kind) && unlockLevels.get(kind) !== townState.level + 1;
      button.toggleAttribute('data-locked', !unlocked.has(kind));
    }
  }

  function claimQuest(questId) {
    const events = claim(townState, quests, questId, { world, buildings, working, metrics, questState: judged.get(questId) });
    if (!events.length) return events;
    const levelUp = events.find(event => event.type === 'levelUp');
    if (levelUp) {
      unlocked = unlockedTools(townState.level);
      updateTools();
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
        camera.showExpansion(levelUp.sea);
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
    let surface = Math.max(0, world.topY(x, z));
    if (onRoad(cell)) {
      const { shape, entries } = roadShape(world, x, y, z);
      surface = y - 0.8;
      if (shape === 'ramp' && !(entries & 0b1010)) surface += 0.5;
    }
    return { x: x + offset[0], y: surface, z: z + offset[1] };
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
          id: resident.id, look: resident.look, home, turns: home.turns,
          offset: standOffsets[index % standOffsets.length], delay: (index % 3) * 250, mark: null,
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

  function showQuestHome(entry, focus) {
    letterEntry = entry;
    if (focus) {
      selectBuilding();
      const home = walkers.get(entry.residentId)?.home;
      if (home) {
        const [x, y, z] = buildingAnchor(home);
        camera.focusHome({ x, y, z });
      }
    }
    refreshMarkers();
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

  function showLock(kind) {
    placementBlocked(`レベル${unlockLevels.get(kind)}で つかえるよ`);
  }

  function selectBuilding(building) {
    shake?.cancel();
    selectedBuilding = building;
    if (building) turnAnchor = buildingAnchor(building);
    updateTurnButton();
  }

  function updateTurnButton() {
    const point = selectedBuilding && view.project(...turnAnchor);
    buildingActions.hidden = !point;
    if (!point) return;
    const { id, kind } = selectedBuilding;
    repairButton.hidden = !economy || !brokenSigns.has(id);
    if (!repairButton.hidden) {
      const version = `${id}:${profile.difficulty}`;
      if (repairLabelVersion !== version) {
        repairLabelVersion = version;
        repairButton.textContent = repairLabel(repairCost(kind, economy.buildings, profile.difficulty), itemName);
      }
    }
    buildingActions.style.setProperty('--anchor-x', `${point.x}px`);
    buildingActions.style.setProperty('--anchor-y', `${point.y}px`);
  }

  function changed(blocks, direction, sound, buildingChanged = false) {
    water.wake();
    const roadsChanged = view.pop(blocks, direction);
    const now = performance.now();
    syncWalkers(now);
    if (roadsChanged) commuteRoadVersion++;
    if (buildingChanged) {
      updateFloodRisk();
      applyFlood();
      syncBrokenSigns();
      syncJobs(now);
    } else if (roadsChanged) syncCommutes(now);
    const metricsChanged = (roadsChanged || buildingChanged) && recalculateMetrics();
    refreshQuests(false, metricsChanged);
    sfx.play(sound);
    save();
  }

  function placementBlocked(message = 'あいている上の面をえらんでね') {
    sfx.play('blocked');
    notices.show(message, { kind: 'info' });
  }

  function canBuild({ kind, x, y, z, turns }, blockedMessage) {
    if (paidTools.has(kind) && !economy) {
      placementBlocked(economyLoading ? 'ざいりょうの データを よんでいるよ' : economyUnavailable);
      return false;
    }
    const problem = economy && placementProblem(kind, world, buildings, x, y, z, turns, economy.buildings);
    if (problem) {
      placementBlocked(problem);
      return false;
    }
    const cost = buildingCost(kind);
    if (!canAfford(townState, cost)) {
      const shortages = missing(townState, cost);
      placementBlocked(shortages.map(({ item, need }) => `${itemName(item)}が あと${need}こ たりないよ`).join('。'));
      return false;
    }
    if (!buildings.canPlace(kind, x, y, z, turns)) {
      placementBlocked(blockedMessage);
      return false;
    }
    return true;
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

  function placeBuilding(action, blockedMessage) {
    const { kind, x, y, z, turns } = action;
    if (!canBuild(action, blockedMessage)) return;
    const metric = metrics && comparisonFor(kind, metrics, visibleMetrics(townState));
    let beforeView;
    let beforePicture = null;
    if (metric && !townState.comparisons.some(record => record.metric === metric && record.status !== 'better')) {
      const tiles = footprint(action);
      const xs = tiles.map(tile => tile.x);
      const zs = tiles.map(tile => tile.z);
      beforeView = { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2, yaw: camera.yaw };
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
    changed(buildingBlocks(building), 'in', 'place', true);
    selectBuilding(building);
  }

  async function quizBeforeBuilding(action) {
    if (waitingForQuestions) return;
    if (!canBuild(action)) return;
    const { kind } = action;

    waitingForQuestions = true;
    const questions = await questionsReady;
    waitingForQuestions = false;
    if (signal.aborted || tool !== kind || selectedBuilding || screen.querySelector('dialog[open]')) return;
    if (!questions) {
      notices.show('もんだいを よみこめませんでした', { kind: 'warn' });
      return;
    }
    if (!canBuild(action)) return;
    openQuiz(screen, {
      questions, level: profile.difficulty, history, scene: QUIZ_SCENES[kind],
      onSolved: () => placeBuilding(action, 'ここには たてられなくなったよ'),
      onClose() {},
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
    selectBuilding(building);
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

  function digAt(screenX, screenY, time) {
    // A second tap at the same spot can hit the rock behind the one just removed.
    if (lastDigTap && time - lastDigTap.time < repeatDigTime
      && Math.hypot(screenX - lastDigTap.x, screenY - lastDigTap.y) < tapDistance) return;
    const hit = view.pick(screenX, screenY);
    const action = decideAction({ tool, hit, world, buildings, unlocked });
    if (action.type !== 'dig') return;
    if (!economy) {
      placementBlocked(economyLoading ? 'ざいりょうの データを よんでいるよ' : economyUnavailable);
      return;
    }
    const { x, y, z } = action;
    const block = world.get(x, y, z);
    const result = dig(townState, world, x, y, z, economy.finds);
    if (!result.ok) {
      if (result.reason === 'tired') placementBlocked('つるはしを やすませてね。すこし まつと もどるよ');
      return;
    }
    lastDigTap = { x: screenX, y: screenY, time };
    updatePickPower();
    changed([block], 'out', 'erase');
    view.markers.showDelivery(deliveryLabel(result.items) || 'いっぱい', [x, y, z], performance.now());
    if (result.found) {
      const find = economy.finds.find(({ id }) => id === result.found);
      notices.show('新しい ものを 見つけたよ！');
      economyUI.showFindQuiz(find);
    }
  }

  function tap(x, y, time) {
    if (tool === 'dig') {
      digAt(x, y, time);
      return;
    }
    const brokenId = tool !== 'erase' && brokenSigns.size && view.pickBroken(x, y);
    if (brokenId) {
      selectBuilding(buildings.list().find(building => building.id === brokenId));
      return;
    }
    const star = tool !== 'erase' && facilities.get(view.pickHarvest(x, y))?.building;
    if (star && collectHarvest(star)) return;
    const residentId = view.pickResident(x, y);
    if (residentId && questsUI.showResident(residentId)) {
      selectBuilding();
      return;
    }
    const hit = view.pick(x, y);
    const target = hit && buildings.at(hit.x, hit.y, hit.z);
    if (tool !== 'erase' && target && economy && collectHarvest(target)) return;
    if (tool !== 'erase' && target && brokenSigns.has(target.id) && target !== selectedBuilding) {
      selectBuilding(target);
      return;
    }
    if (tool !== 'erase' && target && !unusable.has(target.id) && economy?.buildings[target.kind]?.station) {
      selectBuilding(target);
      economyUI.showCraft(target);
      return;
    }
    const action = decideAction({ tool, hit, world, buildings,
      turnButtonOpen: Boolean(selectedBuilding), lastTurns, unlocked });
    switch (action.type) {
      case 'closeTurn':
        selectBuilding();
        break;
      case 'showTurn':
        selectBuilding(buildings.list().find(building => building.id === action.id));
        break;
      case 'placeBlock': {
        const { x, y, z, kind } = action;
        const block = { x, y, z, kind };
        world.set(block);
        changed([block], 'in', 'place');
        break;
      }
      case 'eraseBlock':
        changed([world.remove(action.x, action.y, action.z)], 'out', 'erase');
        break;
      case 'eraseFloor':
        changed([world.eraseFloor(action.x, action.z)], 'out', 'erase');
        break;
      case 'placeBuilding':
        if (needsQuiz(action.kind)) void quizBeforeBuilding(action);
        else placeBuilding(action);
        break;
      case 'locked':
        showLock(action.tool);
        break;
      case 'eraseBuilding': {
        const building = buildings.list().find(entry => entry.id === action.id);
        if (paidTools.has(building.kind) && !economy) {
          placementBlocked(economyLoading ? 'ざいりょうの データを よんでいるよ' : economyUnavailable);
          break;
        }
        if (!buildings.remove(action.id)) break;
        const stage = cropStages.get(building.id);
        cropStages.delete(building.id);
        forgetFarm(townState, building.id);
        forgetBuilding(townState, building.id);
        if (unusable.has(building.id)) syncUnusable();
        if (brokenSigns.has(building.id)) view.setBroken(townState.broken);
        if (building.kind === 'ranch') syncAnimals();
        refundBuilding(building);
        if (building.kind === 'house') {
          const leaving = moveOut(townState, building.id);
          if (leaving.length) {
            notices.show(`${leaving.map(resident => `${resident.name}さん`).join('、')}が ひっこしました`);
          }
          refill(townState, quests);
        }
        changed(buildingBlocks(building, stage), 'out', 'erase', true);
        break;
      }
    }
  }

  turnButton.addEventListener('click', () => {
    if (!selectedBuilding) return;
    const { kind, x, y, z, turns } = selectedBuilding;
    const problem = economy && placementProblem(kind, world, buildings, x, y, z, (turns + 1) % 4, economy.buildings);
    if (problem) {
      placementBlocked(problem);
      return;
    }
    if (!buildings.rotate(selectedBuilding.id)) {
      sfx.play('blocked');
      shake?.cancel();
      shake = turnButton.animate([
        { translate: '0' }, { translate: '-5px' }, { translate: '5px' },
        { translate: '-3px' }, { translate: '0' },
      ], { duration: 180 });
      return;
    }
    lastTurns = selectedBuilding.turns;
    changed(buildingBlocks(selectedBuilding), 'in', 'turn', true);
    selectBuilding(selectedBuilding);
  }, { signal });

  repairButton.addEventListener('click', () => {
    if (!economy || !selectedBuilding || !brokenSigns.has(selectedBuilding.id)) return;
    const { id, kind } = selectedBuilding;
    const result = repair(townState, id, kind, economy.buildings, profile.difficulty);
    if (!result.ok) {
      placementBlocked(`${itemName(result.missing)}が たりないよ`);
      return;
    }
    syncUnusable();
    syncJobs(performance.now());
    view.setBroken(townState.broken);
    syncBrokenSigns();
    updateTurnButton();
    refreshQuests(true, recalculateMetrics());
    save();
    sfx.play('claim');
    notices.show('なおったよ！');
  }, { signal });

  for (const button of toolButtons) {
    button.addEventListener('click', () => {
      if (!unlocked.has(button.dataset.tool)) {
        showLock(button.dataset.tool);
        return;
      }
      if (tool !== button.dataset.tool) selectBuilding();
      tool = button.dataset.tool;
      view.setDigHighlight(tool === 'dig');
      updatePickPower();
      for (const other of toolButtons) other.setAttribute('aria-pressed', other === button);
      economyUI.update(buildingCost(tool), questEntries);
    }, { signal });
  }

  if (townState.broken.length) view.setBroken(townState.broken);
  syncBrokenSigns();
  updateWeatherDisplay();
  if (resumedForecast) notices.show(forecastNotices[resumedForecast.kind]);
  syncWalkers(performance.now());
  syncAnimals();
  refreshQuests();
  updateTools();
  if (!townState.guideShown) {
    questsUI.showGuide();
    townState.guideShown = true;
    save();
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
  void openQuests();

  let economyTimer;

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
        if (townState.broken.length) {
          messages.push(`こわれた たてものが ${townState.broken.length}こ あるよ。🔧を おして なおそう`);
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
    if (restPick(townState, 1)) updatePickPower();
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
    else economyUI.update(buildingCost(tool), questEntries);
    if (changed || periodChanged || comparisonsChanged.length) save();
    if (comparisonsChanged.length) updateNewsCount();
    if (weatherMessages.length) notices.show(weatherMessages.join('。'));
    if (comparisonsChanged.some(record => record.status === 'better')) {
      notices.show('📰 まちが よく なったよ！ かいぜんだよりを 見てね');
    }
  }

  function saveElapsedTime() {
    if (townState.clock !== savedClock) save();
  }

  function updateEconomyTimer() {
    clearInterval(economyTimer);
    if (document.hidden) saveElapsedTime();
    else if (economy) economyTimer = setInterval(advanceEconomy, 1000);
  }

  document.addEventListener('visibilitychange', updateEconomyTimer, { signal });
  window.addEventListener('pagehide', saveElapsedTime, { signal });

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
    camera.advance(now);
    const people = [...walkers.values()];
    for (const walker of people) walker.t = Math.min(1, Math.max(0, (now - walker.stepStart) / stepTime));
    view.setPeople(people);
    view.render(now);
    updateTurnButton();
    if (showFps) {
      frameCount++;
      const elapsed = now - sampleTime;
      if (elapsed >= 500) {
        fps.textContent = `${Math.round(frameCount * 1000 / elapsed)} FPS`;
        frameCount = 0;
        sampleTime = now;
      }
    }
    frame = requestAnimationFrame(render);
  }
  frame = requestAnimationFrame(render);

  return {
    ...notebook,
    getTown, openNews,
    stop({ saveTime = false } = {}) {
      if (saveTime) saveElapsedTime();
      listeners.abort();
      clearInterval(economyTimer);
      clearInterval(waterTimer);
      clearInterval(walkTimer);
      cancelAnimationFrame(frame);
      shake?.cancel();
      view.dispose();
      screen.remove();
    },
  };
}
