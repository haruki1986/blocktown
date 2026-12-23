import { pushStick, zoneAt } from './controls.js';
import { findPath } from './path.js';
import { fits, walk } from './walk.js';

const arrows = { ArrowLeft: 'a', ArrowRight: 'd', ArrowUp: 'w', ArrowDown: 's' };
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const still = { x: 0, z: 0 };
const unreachable = 'そこへは いけないよ';

export function steer({ player, points, easy, dt, state }) {
  state.index ??= 0;
  for (; state.index < points.length; state.index++) {
    const point = points[state.index];
    const x = point.x - player.x;
    const z = point.z - player.z;
    const distance = Math.hypot(x, z);
    if (distance < 0.08 && Math.abs(point.y - player.y) < 0.3) {
      state.best = Infinity;
      state.time = 0;
      continue;
    }
    if (distance < (state.best ?? Infinity) - 0.025) {
      state.best = distance;
      state.time = 0;
    } else if (player.grounded !== false) state.time += dt; // ジャンプ中は、つかえたと数えない
    if (state.time >= 0.35) {
      if (!easy || state.retried) return { input: still, done: true, stuck: true };
      Object.assign(state, { index: 0, best: Infinity, time: 0, retried: true });
      return { input: still, done: false, stuck: true };
    }
    const scale = 1 / Math.max(distance, dt * 3, 1e-7);
    return { input: { x: x * scale, z: z * scale }, done: false, stuck: false };
  }
  return { input: still, done: true, stuck: false };
}

export function createPlay({ canvas, screen, view, surface, getBounds, start, hero, getEasy, onTap, onNote, signal }) {
  const stick = screen.querySelector('#stick');
  const jumpButton = screen.querySelector('#jump');
  const viewMode = screen.querySelector('#view-mode');
  const rightButtons = screen.querySelector('#walk-actions');
  const leftButtons = [screen.querySelector('#build-walk-actions'), screen.querySelector('#build-actions')];
  const middleBoxes = ['#build-place', '#build-lay', '#erase-confirm', '#place-reason', '#erase-leaving', '#near-card', '#tool-strip']
    .map(selector => screen.querySelector(selector));
  const keys = new Set();
  const pointers = new Map();
  const options = { signal };
  let player = { ...start, vy: 0, grounded: true };
  let shownY = start.y;
  let yaw = start.yaw;
  let facing = null;
  let pitch = -0.12;
  let first = false;
  let lastFrame = null;
  let goal = null;
  let stickId = null;
  let stickBase;
  let lookId = null;
  let stickX = 0;
  let stickZ = 0;
  let jump = false;
  const paused = () => document.hidden || !hero || document.querySelector('dialog[open]');

  function clearStick() {
    stickId = null;
    stickX = stickZ = 0;
    stick.style.transform = stick.firstElementChild.style.transform = '';
  }

  function clearInput() {
    for (const id of pointers.keys()) {
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    }
    if (stickId != null && stick.hasPointerCapture(stickId)) stick.releasePointerCapture(stickId);
    pointers.clear();
    keys.clear();
    lookId = null;
    jump = false;
    clearStick();
  }

  function moveStick(event) {
    const push = pushStick(stickBase.now, event.clientX, event.clientY);
    ({ x: stickX, z: stickZ, base: stickBase.now } = push);
    const { home, now } = stickBase;
    stick.style.transform = `translate(${now.x - home.x}px, ${now.y - home.y}px)`;
    stick.firstElementChild.style.transform = `translate(${stickX * 38}px, ${stickZ * 38}px)`;
    if (stickX || stickZ) goal = null;
  }

  function holdStick(event) {
    if (paused() || event.button !== 0 || (stickId !== null && !event.isPrimary)) return;
    clearStick();
    stickId = event.pointerId;
    const rect = stick.getBoundingClientRect();
    const home = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    stickBase = { home, now: home };
    stick.setPointerCapture(stickId);
    moveStick(event);
  }

  function route(target, easy) {
    if (!easy) return { points: [target], reached: true };
    const bounds = getBounds();
    const { x, z } = player;
    const from = player.grounded ? player : { x, y: surface.floorUnder(x, z, player.y + 1e-7), z };
    const result = findPath(surface, bounds, from, target);
    // かべぎわで立てない所をタップしたときは、そのマスのまん中で止まる。
    if (result.reached && fits(surface, bounds, target)) result.points.push(target);
    return result;
  }

  function walkTo(target) {
    if (stickX || stickZ || keys.size) return;
    const easy = getEasy();
    goal = { ...route(target, easy), target, easy, state: {} };
  }

  function tap(x, y) {
    if (onTap?.(x, y) === 'done') return;
    if (stickX || stickZ || keys.size) return;
    const hit = view.pickGround(x, y);
    if (!hit) return;
    const { x0, x1, z0, z1 } = getBounds();
    const tx = clamp(hit.x, x0 - 0.29, x1 + 0.29);
    const tz = clamp(hit.z, z0 - 0.29, z1 + 0.29);
    walkTo({ x: tx, y: surface.floorUnder(tx, tz, hit.y + 1e-7), z: tz });
  }

  stick.addEventListener('pointerdown', holdStick, options);
  stick.addEventListener('pointermove', event => {
    if (event.pointerId === stickId && !paused()) moveStick(event);
  }, options);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stick.addEventListener(type, event => {
      if (event.pointerId === stickId) clearStick();
    }, options);
  }

  canvas.addEventListener('pointerdown', event => {
    if (paused() || event.button !== 0) return;
    const { pointerId, clientX: x, clientY: y } = event;
    // ボタンの間や、すぐ外をおしても、街をさわったことにしない。
    const right = rightButtons?.getBoundingClientRect();
    const left = leftButtons.map(box => box?.getBoundingClientRect()).find(rect => rect?.width);
    const near = rect => rect && y >= rect.top - 10 && y <= rect.bottom + 10;
    const onMiddle = middleBoxes.map(box => box?.getBoundingClientRect())
      .some(rect => rect?.width && near(rect) && x >= rect.left - 10 && x <= rect.right + 10);
    const onButtons = onMiddle || near(right) && x >= right.left - 10 || near(left) && x <= left.right + 10;
    const zone = zoneAt(x, y, {
      stick: stick.getBoundingClientRect(), jump: jumpButton.getBoundingClientRect(),
      nav: { top: onButtons ? -Infinity : Infinity },
    });
    if (zone === 'stick') holdStick(event);
    if (zone === 'jump') jump = true;
    if (zone) return;
    pointers.set(pointerId, { x, y, dragged: false });
    canvas.setPointerCapture(pointerId);
  }, options);
  canvas.addEventListener('pointermove', event => {
    const { pointerId, clientX: x, clientY: y } = event;
    const pointer = pointers.get(pointerId);
    if (!pointer || paused()) return;
    const dx = x - pointer.x;
    const dy = y - pointer.y;
    if (!pointer.dragged && Math.hypot(dx, dy) < 10) return;
    pointer.dragged = true;
    lookId ??= pointerId;
    if (lookId === pointerId) {
      facing = null;
      yaw += dx * 0.005;
      pitch = clamp(pitch - dy * 0.005, -1.25, 1.25);
    }
    Object.assign(pointer, { x, y });
  }, options);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => {
      const { pointerId, clientX: x, clientY: y } = event;
      const pointer = pointers.get(pointerId);
      pointers.delete(pointerId);
      if (lookId === pointerId) lookId = null;
      if (type === 'pointerup' && pointer && !pointer.dragged && !paused()
        && Math.hypot(x - pointer.x, y - pointer.y) < 10) tap(x, y);
    }, options);
  }
  canvas.addEventListener('contextmenu', event => event.preventDefault(), options);
  jumpButton.addEventListener('pointerdown', event => {
    if (event.button === 0 && !paused()) jump = true;
  }, options);
  jumpButton.addEventListener('click', event => {
    if (event.detail === 0 && !paused()) jump = true;
  }, options);
  viewMode.addEventListener('click', () => {
    if (paused()) return;
    first = !first;
    viewMode.setAttribute('aria-pressed', first);
    onNote(first ? '目の高さ' : 'うしろから');
  }, options);
  window.addEventListener('keydown', event => {
    if (paused() || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = arrows[event.key] ?? event.key.toLowerCase();
    if (['w', 'a', 's', 'd'].includes(key)) {
      if (!event.repeat || keys.has(key)) keys.add(key);
      goal = null;
      event.preventDefault();
    } else if (event.code === 'Space' && !event.target.matches?.('button:focus-visible')) {
      if (!event.repeat) jump = true;
      event.preventDefault();
    }
  }, options);
  window.addEventListener('keyup', event => keys.delete(arrows[event.key] ?? event.key.toLowerCase()), options);
  window.addEventListener('blur', clearInput, options);
  function pause() {
    clearInput();
    goal = lastFrame = null;
  }
  window.addEventListener('pagehide', pause, options);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); }, options);
  document.addEventListener('focusin', () => { if (paused()) pause(); }, options);

  function movement(dt) {
    if (goal) {
      const { input, done, stuck } = steer({ player, dt, ...goal });
      if (done) {
        if (stuck || !goal.reached) onNote(unreachable);
        goal = null;
      } else if (stuck) Object.assign(goal, route(goal.target, goal.easy));
      return input;
    }
    const side = stickX + Number(keys.has('d')) - Number(keys.has('a'));
    const forward = -stickZ + Number(keys.has('w')) - Number(keys.has('s'));
    return {
      x: side * Math.cos(yaw) + forward * Math.sin(yaw),
      z: side * Math.sin(yaw) - forward * Math.cos(yaw),
    };
  }

  function turn(dt) {
    if (facing === null) return;
    const left = Math.atan2(Math.sin(facing - yaw), Math.cos(facing - yaw));
    if (Math.abs(left) < 0.01) facing = null;
    else yaw += left * (1 - Math.exp(-8 * dt));
  }

  return {
    advance(now) {
      const dt = lastFrame === null ? 0 : Math.min((now - lastFrame) / 1000, 0.1);
      if (paused()) pause();
      else {
        lastFrame = now;
        turn(dt);
        const wasY = player.y;
        player = walk(surface, getBounds(), player, { ...movement(dt), jump }, dt);
        if (dt) jump = false;
        if (player.y - wasY < 0.13) shownY += player.y - wasY;
        shownY += (player.y - shownY) * (1 - Math.exp(-20 * dt));
      }
      return { player, shownY, yaw, pitch, first, hero, dt: lastFrame === null ? 0 : dt };
    },
    get spot() { return { x: player.x, y: player.y, z: player.z, yaw }; },
    get player() { return player; },
    walkTo, pause,
    face({ x, z }) { facing = Math.atan2(x - player.x, player.z - z); },
    setHero(next) { hero = next; },
    goTo({ x, y, z, yaw: nextYaw }) {
      pause();
      player = { x, y, z, vy: 0, grounded: true };
      shownY = y;
      yaw = nextYaw ?? yaw;
      facing = null;
      view.resetCamera();
    },
  };
}
