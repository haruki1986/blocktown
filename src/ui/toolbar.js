import { sfx } from '../audio/sfx.js';
import { decideAction, needsQuiz } from '../play/actions.js';
import { DISTANCE_MAX, homePose, lerpPose, panBy, PITCH_TOP, PITCH_SLANT, rotateBy, rotateStep, togglePitch, zoomBy } from '../play/camera.js';
import { QuizHistory } from '../quiz/history.js';
import { loadQuestions } from '../quiz/questions.js';
import { createView } from '../render/view.js';
import { fromTownSave, toTownSave } from '../save/save.js';
import { claim, expandTown, LEVELS, questStates, refill, unlockedTools } from '../town/progress.js';
import { moveIn, moveOut } from '../town/residents.js';
import { nextCell, startCell } from '../town/walk.js';
import { roadNeighbors, roadShape } from '../world/roads.js';
import { structureBlocks } from '../world/structures.js';
import { WATER_INTERVAL_MS, WaterSim } from '../world/water.js';
import { notices } from './notices.js';
import { bindQuests } from './quests.js';
import { openQuiz } from './quiz.js';

const tapDistance = 8;
const tapTime = 300;
const transitionTime = 300;
const halfwayPitch = (PITCH_TOP + PITCH_SLANT) / 2;
const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const stepTime = 1000;
const walkInterval = 100;
const standOffsets = [[-0.24, -0.14], [0.24, -0.14], [0, 0.24]];
const sameCell = (a, b) => a.x === b.x && a.y === b.y && a.z === b.z;

async function fetchJson(path, signal) {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error(response.status);
  return response.json();
}

function validQuest({ id, level, text, goal, condition } = {}) {
  if (!LEVELS[level] || typeof id !== 'string' || typeof text !== 'string'
    || typeof goal !== 'string' || !condition) return false;
  const { type, target, n, radius } = condition;
  if (type === 'bridge') return true;
  const count = Number.isInteger(n) && n > 0;
  if (type === 'population') return count;
  if (!unlockedTools(level).has(target) || target === 'erase') return false;
  return type === 'connected' || (type === 'count' && count)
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
      onTap(event.clientX, event.clientY);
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
    focus({ x, z }) {
      moveTo({ ...pose, target: { x, z }, distance: Math.min(pose.distance, 12) });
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

function buildingBlocks({ kind, x, y, z, turns }) {
  return structureBlocks(kind, x, y, z, turns).map(block => ({ ...block, turns }));
}

export function startTown(container, { profile, town, store }) {
  const template = document.querySelector('#town-screen');
  const screen = document.createElement('div');
  screen.append(template.content.cloneNode(true));
  container.replaceChildren(screen);
  screen.querySelector('#player-name').textContent = profile.name;
  const canvas = screen.querySelector('canvas');
  const turnButton = screen.querySelector('#turn');
  const fps = screen.querySelector('#fps');
  const showFps = new URLSearchParams(window.location.search).has('fps');
  fps.hidden = !showFps;

  const { world, buildings, lastTurns: savedTurns, town: townState } = fromTownSave(town);
  const renderWorld = {
    get bounds() { return world.bounds; },
    get: (x, y, z) => world.get(x, y, z),
    all: () => {
      const turns = new Map(buildings.list().map(building => [building.id, building.turns]));
      return world.all().map(block => block.building ? { ...block, turns: turns.get(block.building) } : block);
    },
  };
  let view;
  try {
    view = createView(canvas, renderWorld);
  } catch (error) {
    notices.show('このブラウザでは 3D で見られません', { kind: 'warn' });
    // Keep unexpected rendering errors visible in the console.
    console.error(error);
    return { getTown: () => town, stop: () => screen.remove() };
  }

  const listeners = new AbortController();
  const { signal } = listeners;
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
  let lastTurns = savedTurns;
  let tool = 'grass';
  let unlocked = unlockedTools(townState.level);
  let selectedBuilding;
  let turnAnchor;
  let shake;
  let frame;
  let frameCount = 0;
  let sampleTime = performance.now();
  const toolButtons = screen.querySelectorAll('[data-tool]');
  const unlockLevels = new Map(Object.entries(LEVELS).flatMap(([level, { unlock = [] }]) =>
    unlock.map(kind => [kind, level])));
  const walkers = new Map();
  let walkVersion;
  let loadingQuests = true;
  let quests = [];
  let questById = new Map();
  let questEntries = [];
  let questVersion;
  const judged = new Map();
  const questsUI = bindQuests(screen, {
    signal, getState: getQuestState, onShowResident: focusResident, onClaim: claimQuest,
  });

  function getQuestState() {
    const { level, cleared, residents } = townState;
    const completed = cleared.filter(id => questById.get(id)?.level === level).length;
    return {
      level,
      remaining: LEVELS[level] ? LEVELS[level].need - completed : null,
      population: residents.length,
      entries: questEntries,
      loading: loadingQuests,
    };
  }

  function refreshQuests() {
    if (questVersion !== world.version) {
      questVersion = world.version;
      judged.clear();
    }
    const needsJudgment = townState.open.filter(entry => questById.has(entry.questId)
      && judged.get(entry.questId)?.residentId !== entry.residentId);
    // A newly opened request gets a first judgment in the current version too.
    if (needsJudgment.length) {
      const states = questStates({ ...townState, open: needsJudgment }, quests, { world, buildings });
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
    questsUI.update();
  }

  function save() {
    if (!store.saveTown(profile.id, toTownSave(world, buildings, lastTurns, townState)).ok) {
      notices.show('ほぞんできません。バックアップをとってね', { kind: 'warn' });
    }
  }

  function updateTools() {
    for (const button of toolButtons) {
      button.toggleAttribute('data-locked', !unlocked.has(button.dataset.tool));
    }
  }

  function claimQuest(questId) {
    const events = claim(townState, quests, questId, { world, buildings, questState: judged.get(questId) });
    if (!events.length) return events;
    const levelUp = events.find(event => event.type === 'levelUp');
    if (levelUp) {
      unlocked = unlockedTools(townState.level);
      updateTools();
      if (levelUp.expand) {
        expandTown(world, townState.river, levelUp.expand);
        water.wake();
        view.sync();
        syncWalkers(performance.now());
      }
    }
    refreshQuests();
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

  function resetWalker(walker, now) {
    const cell = startCell(world, walker.home);
    walker.cell = walker.destination = cell;
    walker.onRoad = onRoad(cell);
    walker.from = walker.to = standPoint(cell, walker.offset);
    walker.stepStart = now - stepTime + walker.delay;
  }

  function syncWalkers(now) {
    if (walkVersion === world.version) return;
    walkVersion = world.version;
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
      } else if (walker.turns !== home.turns || !walker.onRoad || !onRoad(walker.cell)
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
    for (const walker of walkers.values()) {
      if (!walker.onRoad || now - walker.stepStart < stepTime) continue;
      walker.cell = walker.destination;
      walker.destination = nextCell(world, walker.cell, walker.home);
      walker.from = walker.to;
      walker.to = sameCell(walker.cell, walker.destination) ? walker.from : standPoint(walker.destination, walker.offset);
      walker.stepStart = now;
    }
  }

  function focusResident(id) {
    const walker = walkers.get(id);
    if (!walker) return;
    const t = Math.min(1, Math.max(0, (performance.now() - walker.stepStart) / stepTime));
    camera.focus({
      x: walker.from.x + (walker.to.x - walker.from.x) * t,
      z: walker.from.z + (walker.to.z - walker.from.z) * t,
    });
  }

  function showLock(kind) {
    placementBlocked(`レベル${unlockLevels.get(kind)}で つかえるよ`);
  }

  function selectBuilding(building) {
    shake?.cancel();
    selectedBuilding = building;
    if (building) {
      const blocks = buildingBlocks(building);
      const xs = blocks.map(block => block.x);
      const zs = blocks.map(block => block.z);
      turnAnchor = [
        (Math.min(...xs) + Math.max(...xs)) / 2,
        Math.max(...blocks.map(block => block.y)) + 0.35,
        (Math.min(...zs) + Math.max(...zs)) / 2,
      ];
    }
    updateTurnButton();
  }

  function updateTurnButton() {
    const point = selectedBuilding && view.project(...turnAnchor);
    turnButton.hidden = !point;
    if (!point) return;
    turnButton.style.left = `clamp(32px, ${point.x}px, calc(100% - 32px))`;
    turnButton.style.top = `clamp(64px, ${point.y}px, 100%)`;
  }

  function changed(blocks, direction, sound) {
    water.wake();
    view.pop(blocks, direction);
    syncWalkers(performance.now());
    refreshQuests();
    sfx.play(sound);
    save();
  }

  function placementBlocked(message = 'あいている上の面をえらんでね') {
    sfx.play('blocked');
    notices.show(message, { kind: 'info' });
  }

  function placeBuilding({ kind, x, y, z, turns }, blockedMessage) {
    const building = buildings.place(kind, x, y, z, turns);
    if (!building) {
      placementBlocked(blockedMessage);
      return;
    }
    if (kind === 'house') {
      moveIn(townState, building);
      refill(townState, quests);
    }
    changed(buildingBlocks(building), 'in', 'place');
    selectBuilding(building);
  }

  async function quizBeforeBuilding(action) {
    if (waitingForQuestions) return;
    const { kind, x, y, z, turns } = action;
    if (!buildings.canPlace(kind, x, y, z, turns)) {
      placementBlocked();
      return;
    }

    waitingForQuestions = true;
    const questions = await questionsReady;
    waitingForQuestions = false;
    if (signal.aborted || tool !== kind || selectedBuilding || screen.querySelector('dialog[open]')) return;
    if (!questions) {
      notices.show('もんだいを よみこめませんでした', { kind: 'warn' });
      return;
    }
    if (!buildings.canPlace(kind, x, y, z, turns)) {
      placementBlocked();
      return;
    }
    openQuiz(screen, {
      questions, level: profile.difficulty, history,
      onSolved: () => placeBuilding(action, 'ここには たてられなくなったよ'),
      onClose() {},
    });
  }

  function tap(x, y) {
    const residentId = view.pickResident(x, y);
    if (residentId && questsUI.showResident(residentId)) {
      selectBuilding();
      return;
    }
    questsUI.closeLetter();
    const action = decideAction({ tool, hit: view.pick(x, y), world, buildings,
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
        if (!buildings.remove(action.id)) break;
        if (building.kind === 'house') {
          const leaving = moveOut(townState, building.id);
          if (leaving.length) {
            notices.show(`${leaving.map(resident => `${resident.name}さん`).join('、')}が ひっこしました`);
          }
          refill(townState, quests);
        }
        changed(buildingBlocks(building), 'out', 'erase');
        break;
      }
    }
  }

  turnButton.addEventListener('click', () => {
    if (!selectedBuilding) return;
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
    changed(buildingBlocks(selectedBuilding), 'in', 'turn');
    selectBuilding(selectedBuilding);
  }, { signal });

  for (const button of toolButtons) {
    button.addEventListener('click', () => {
      if (!unlocked.has(button.dataset.tool)) {
        showLock(button.dataset.tool);
        return;
      }
      questsUI.closeLetter();
      if (tool !== button.dataset.tool) selectBuilding();
      tool = button.dataset.tool;
      for (const other of toolButtons) other.setAttribute('aria-pressed', other === button);
    }, { signal });
  }

  syncWalkers(performance.now());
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
    townState.open = townState.open.filter(entry => questById.get(entry.questId)?.level === townState.level);
    refill(townState, quests);
    refreshQuests();
    save();
  }
  void openQuests();

  const waterTimer = setInterval(() => {
    if (!water.busy) return;
    const { changed: blocks } = water.step();
    if (!blocks.length) return;
    view.sync(blocks);
    syncWalkers(performance.now());
    refreshQuests();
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
    getTown: () => toTownSave(world, buildings, lastTurns, townState),
    stop() {
      listeners.abort();
      clearInterval(waterTimer);
      clearInterval(walkTimer);
      cancelAnimationFrame(frame);
      shake?.cancel();
      view.dispose();
      screen.remove();
    },
  };
}
