import { sfx } from '../audio/sfx.js';
import { decideAction, needsQuiz } from '../play/actions.js';
import { homePose, lerpPose, panBy, PITCH_TOP, PITCH_SLANT, rotateBy, rotateStep, togglePitch, zoomBy } from '../play/camera.js';
import { QuizHistory } from '../quiz/history.js';
import { loadQuestions } from '../quiz/questions.js';
import { createView } from '../render/view.js';
import { fromTownSave, toTownSave } from '../save/save.js';
import { structureBlocks } from '../world/structures.js';
import { WATER_INTERVAL_MS, WaterSim } from '../world/water.js';
import { notices } from './notices.js';
import { openQuiz } from './quiz.js';

const tapDistance = 8;
const tapTime = 300;
const transitionTime = 300;
const halfwayPitch = (PITCH_TOP + PITCH_SLANT) / 2;
const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function bindCamera(canvas, container, view, bounds, onTap, signal) {
  const pointers = new Map();
  const angleButton = container.querySelector('#camera-angle');
  let pose = homePose(bounds);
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
    pose = panBy(pose, anchor.x - underPointer.x, anchor.z - underPointer.z, bounds);
    view.setPose(pose);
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
      pose = rotateBy(zoomBy(pose, oldGap / newGap), Math.atan2(Math.sin(turn), Math.cos(turn)));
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
    pose = zoomBy(pose, Math.exp(event.deltaY * unit * 0.0015));
    view.setPose(pose);
  }, { passive: false, signal });

  for (const button of container.querySelectorAll('[data-rotate]')) {
    button.addEventListener('click', () => moveTo(rotateStep(transition?.to ?? pose, Number(button.dataset.rotate))), { signal });
  }
  angleButton.addEventListener('click', () => moveTo(togglePitch(transition?.to ?? pose)), { signal });
  container.querySelector('#camera-home').addEventListener('click', () => moveTo(homePose(bounds)), { signal });

  return now => {
    if (!transition) return;
    const { from, to, start } = transition;
    const t = Math.min(1, Math.max(0, (now - start) / transitionTime));
    pose = lerpPose(from, to, t * t * (3 - 2 * t));
    view.setPose(pose);
    if (t === 1) transition = undefined;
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

  const { world, buildings, lastTurns: savedTurns } = fromTownSave(town);
  const renderWorld = {
    bounds: world.bounds,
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
  const questionsReady = loadQuestions(path => fetch(path).then(response => {
    if (!response.ok) throw new Error(response.status);
    return response.json();
  })).catch(() => null);
  let storage;
  try {
    storage = window.localStorage;
  } catch {
    // Quiz history stays in memory when storage is disabled.
  }
  const history = new QuizHistory(storage, profile.id);
  let waitingForQuestions = false;

  const water = new WaterSim(world);
  const advanceCamera = bindCamera(canvas, screen, view, world.bounds, tap, signal);
  let lastTurns = savedTurns;
  let tool = 'grass';
  let selectedBuilding;
  let turnAnchor;
  let shake;
  let frame;
  let frameCount = 0;
  let sampleTime = performance.now();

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
    sfx.play(sound);
    if (!store.saveTown(profile.id, toTownSave(world, buildings, lastTurns)).ok) {
      notices.show('ほぞんできません。バックアップをとってね', { kind: 'warn' });
    }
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
    const action = decideAction({ tool, hit: view.pick(x, y), world, buildings,
      turnButtonOpen: Boolean(selectedBuilding), lastTurns });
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
      case 'eraseBuilding': {
        const building = buildings.list().find(entry => entry.id === action.id);
        if (buildings.remove(action.id)) changed(buildingBlocks(building), 'out', 'erase');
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

  const toolButtons = screen.querySelectorAll('[data-tool]');
  for (const button of toolButtons) {
    button.addEventListener('click', () => {
      if (tool !== button.dataset.tool) selectBuilding();
      tool = button.dataset.tool;
      for (const other of toolButtons) other.setAttribute('aria-pressed', other === button);
    }, { signal });
  }

  const waterTimer = setInterval(() => {
    if (water.busy) view.sync(water.step().changed);
  }, WATER_INTERVAL_MS);

  function render(now) {
    advanceCamera(now);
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
    getTown: () => toTownSave(world, buildings, lastTurns),
    stop() {
      listeners.abort();
      clearInterval(waterTimer);
      cancelAnimationFrame(frame);
      shake?.cancel();
      view.dispose();
      screen.remove();
    },
  };
}
