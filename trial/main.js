import { heroes } from './characters.js';
import { pushStick, zoneAt } from './controls.js';
import { makeTown, makeResidents, RESIDENT_HEIGHT, RESIDENT_RADIUS, spawn } from './town.js';
import { makeView } from './view.js';
import { blockBox, overlaps, walk } from './walk.js';

const $ = id => document.getElementById(id);
const canvas = $('town');
const intro = $('intro');
const stick = $('stick');
const knobs = $('tools').querySelectorAll('button');
const arrows = { ArrowLeft: 'a', ArrowRight: 'd', ArrowUp: 'w', ArrowDown: 's' };
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

let view;
try {
  view = makeView(canvas);
} catch (error) {
  console.warn(error);
  $('game').hidden = true;
  $('error').hidden = false;
}
if (view) play(view);

function play(view) {
  const keys = new Set();
  const pointers = new Map();
  let world, player, residents, advanceResidents, shownY, yaw, pitch, first, tool, goal;
  let stickId, stickBase, lookId, stickX, stickZ, jump;
  let lastFrame, fpsStart, frames, request, resetTimer, messageTimer;
  let lost = false;
  let character = heroes[0];
  const choices = $('characters');
  function addChoice(hero) {
    const button = document.createElement('button');
    const thumbnail = document.createElement('canvas');
    thumbnail.width = 128;
    thumbnail.height = 152;
    thumbnail.setAttribute('aria-hidden', 'true');
    button.dataset.character = hero.id;
    button.setAttribute('aria-pressed', hero === character);
    button.append(thumbnail, hero.label);
    button.addEventListener('click', () => {
      character = hero;
      for (const choice of choices.children) {
        choice.setAttribute('aria-pressed', choice === button);
      }
    });
    choices.append(button);
  }
  // 15人の形を読みこんでから、えらぶ画面に絵を出す。
  heroes.forEach(addChoice);
  const start = $('start');
  start.disabled = true;
  Promise.allSettled([view.loadModels().catch(console.warn), view.skinReady]).then(() => {
    heroes.forEach((hero, i) => view.portrait(hero, choices.children[i].firstElementChild));
    start.disabled = false;
    start.textContent = 'はじめる';
  });
  view.skinReady.then(applied => {
    if (applied) $('tools').classList.add('storybook');
  }).catch(console.warn);

  function select(next) {
    tool = next;
    if (tool !== 'walk') goal = null;
    for (const button of knobs) button.setAttribute('aria-pressed', button.dataset.tool === tool);
  }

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

  function openCharacters(continuing) {
    clearInput();
    goal = null;
    resetLabel();
    start.textContent = start.disabled ? 'よみこみ中…' : continuing ? 'つづける' : 'はじめる';
    intro.showModal();
  }

  function note(text, ms = 1450) {
    clearTimeout(messageTimer);
    const message = $('message');
    message.textContent = text;
    message.hidden = !text;
    if (text) messageTimer = setTimeout(() => { message.hidden = true; }, ms);
  }

  function resetLabel() {
    clearTimeout(resetTimer);
    resetTimer = null;
    $('reset').textContent = 'さいしょから';
  }

  function reset() {
    ({ world } = makeTown());
    player = { ...spawn };
    shownY = player.y;
    yaw = 0;
    pitch = -0.12;
    first = false;
    advanceResidents = makeResidents(world);
    residents = advanceResidents(0);
    goal = null;
    clearInput();
    resetLabel();
    note('');
    select('walk');
    $('view').setAttribute('aria-pressed', 'false');
    view.sync(world);
    view.resetCamera();
  }

  function tap(x, y) {
    const hit = view.pick(x, y);
    if (!hit) return;
    const { block, point, normal: [dx, dy, dz] } = hit;
    if (tool === 'walk') {
      if (dy <= 0 || stickX || stickZ || keys.size) return;
      const { x0, x1, z0, z1 } = world.bounds;
      goal = { x: clamp(point.x, x0 - 0.29, x1 + 0.29), z: clamp(point.z, z0 - 0.29, z1 + 0.29), best: Infinity, stuck: 0 };
      return;
    }
    if (Math.hypot(point.x - player.x, point.y - player.y - 0.4, point.z - player.z) > 6) {
      note('もう少し 近づいてね');
      return;
    }

    if (tool === 'erase') {
      if (block.building) note('たてものは けせないよ');
      else if (block.placed || block.kind === 'rock') {
        if (block.waterBelow) world.set(block.waterBelow);
        else world.remove(block.x, block.y, block.z);
        view.sync(world);
      }
      return;
    }

    const water = block.kind === 'water';
    const next = {
      kind: tool, placed: true,
      x: block.x + (water ? 0 : dx),
      y: block.y + (water ? 0 : dy),
      z: block.z + (water ? 0 : dz),
    };
    if (!world.inBounds(next.x, next.y, next.z)) return;
    // カメラと自分のあいだに置くと、自分が見えなくなる。
    if (!first && (next.x - player.x) * Math.sin(yaw) - (next.z - player.z) * Math.cos(yaw) < -0.6) {
      note('じぶんより 前に おいてね');
      return;
    }
    const previous = world.get(next.x, next.y, next.z);
    if (previous && previous.kind !== 'water') return;
    if (previous) next.waterBelow = previous;
    const box = blockBox(next);
    if (overlaps(player, box) || residents.some(person => overlaps(
      person, box, RESIDENT_RADIUS, RESIDENT_HEIGHT * person.character.scale,
    ))) {
      note('ここには おけないよ');
      return;
    }
    world.set(next);
    view.sync(world, next);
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
    // 1本目の指がまた来たら、前の指は「はなれた」の知らせがなくても、もうない。
    if (event.button !== 0 || (stickId !== null && !event.isPrimary)) return;
    clearStick();
    stickId = event.pointerId;
    const rect = stick.getBoundingClientRect();
    const home = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    stickBase = { home, now: home };
    stick.setPointerCapture(stickId);
    moveStick(event);
  }

  stick.addEventListener('pointerdown', holdStick);
  stick.addEventListener('pointermove', event => {
    if (event.pointerId === stickId) moveStick(event);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stick.addEventListener(type, event => {
      if (event.pointerId === stickId) clearStick();
    });
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    const { pointerId, clientX: x, clientY: y } = event;
    // ボタンのすぐそばは、ボタンをねらった指とみなす。
    const zone = zoneAt(x, y, {
      stick: stick.getBoundingClientRect(),
      jump: $('jump').getBoundingClientRect(),
      nav: $('tools').getBoundingClientRect(),
    });
    if (zone === 'stick') holdStick(event);
    if (zone === 'jump') jump = true;
    if (zone) return;
    pointers.set(pointerId, { x, y, dragged: false });
    canvas.setPointerCapture(pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    const { pointerId, clientX: x, clientY: y } = event;
    const pointer = pointers.get(pointerId);
    if (!pointer) return;
    const dx = x - pointer.x;
    const dy = y - pointer.y;
    if (!pointer.dragged && Math.hypot(dx, dy) < 10) return;
    pointer.dragged = true;
    if (lookId === null) lookId = pointerId;
    if (lookId === pointerId) {
      yaw += dx * 0.005;
      pitch = clamp(pitch - dy * 0.005, -1.25, 1.25);
    }
    Object.assign(pointer, { x, y });
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => {
      const { pointerId, clientX: x, clientY: y } = event;
      const pointer = pointers.get(pointerId);
      pointers.delete(pointerId);
      if (lookId === pointerId) lookId = null;
      if (type === 'pointerup' && pointer && !pointer.dragged && Math.hypot(x - pointer.x, y - pointer.y) < 10) {
        tap(x, y);
      }
    });
  }

  for (const button of knobs) {
    // 歩いている指があると click が来ないので、さわったときに選ぶ。
    for (const type of ['pointerdown', 'click']) button.addEventListener(type, () => select(button.dataset.tool));
  }
  $('jump').addEventListener('pointerdown', event => {
    if (event.button === 0) jump = true;
  });
  $('jump').addEventListener('click', event => {
    if (event.detail === 0) jump = true;
  });
  $('view').addEventListener('click', () => {
    first = !first;
    $('view').setAttribute('aria-pressed', first);
    note(first ? '目の高さ' : 'うしろから');
  });
  $('character').addEventListener('click', () => openCharacters(true));
  $('reset').addEventListener('click', () => {
    if (resetTimer !== null) {
      reset();
      return;
    }
    $('reset').textContent = 'もういちど 押すと さいしょから';
    resetTimer = setTimeout(resetLabel, 3000);
  });
  window.addEventListener('contextmenu', event => event.preventDefault());
  window.addEventListener('keydown', event => {
    if (intro.open || lost || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = arrows[event.key] ?? event.key.toLowerCase();
    if (['w', 'a', 's', 'd'].includes(key)) {
      if (!event.repeat || keys.has(key)) keys.add(key);
      goal = null;
      event.preventDefault();
    } else if (event.code === 'Space' && !event.target.matches?.('button:focus-visible')) {
      if (!event.repeat) jump = true;
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', event => keys.delete(arrows[event.key] ?? event.key.toLowerCase()));
  window.addEventListener('blur', clearInput);

  function movement(dt) {
    const side = stickX + Number(keys.has('d')) - Number(keys.has('a'));
    const forward = -stickZ + Number(keys.has('w')) - Number(keys.has('s'));
    if (!goal) return {
      x: side * Math.cos(yaw) + forward * Math.sin(yaw),
      z: side * Math.sin(yaw) - forward * Math.cos(yaw),
    };
    const x = goal.x - player.x;
    const z = goal.z - player.z;
    const distance = Math.hypot(x, z);
    if (distance < goal.best - 0.025) {
      goal.best = distance;
      goal.stuck = 0;
    } else {
      goal.stuck += dt;
    }
    if (distance < 0.08 || goal.stuck > 0.35) {
      goal = null;
      return { x: 0, z: 0 };
    }
    const scale = 1 / Math.max(distance, dt * 3);
    return { x: x * scale, z: z * scale };
  }

  function frame(now) {
    request = null;
    if (document.hidden || lost) return;
    const dt = lastFrame === null ? 0 : Math.min((now - lastFrame) / 1000, 0.1);
    lastFrame = now;
    if (!intro.open) {
      const wasY = player.y;
      player = walk(world, player, { ...movement(dt), jump }, dt);
      residents = advanceResidents(dt, player);
      if (dt) jump = false;
      // Ease the camera and figure over steps while collision uses the actual feet.
      if (player.y - wasY < 0.13) shownY += player.y - wasY;
      shownY += (player.y - shownY) * (1 - Math.exp(-20 * dt));
    }
    view.render(intro.open ? 0 : dt, player, shownY, yaw, pitch, first, residents, character);
    fpsStart ??= now;
    frames++;
    if (now - fpsStart >= 1000) {
      $('fps').value = `${Math.round((frames - 1) * 1000 / (now - fpsStart))} FPS`;
      fpsStart = now;
      frames = 1;
    }
    request = requestAnimationFrame(frame);
  }

  function resume() {
    if (!document.hidden && !lost && request === null) request = requestAnimationFrame(frame);
  }

  function pause() {
    clearInput();
    cancelAnimationFrame(request);
    request = lastFrame = fpsStart = null;
    frames = 0;
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
    else resume();
  });
  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
    pause();
    if (intro.open) intro.close();
    $('game').hidden = true;
    $('error').hidden = false;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    $('game').hidden = false;
    $('error').hidden = true;
    resume();
  });
  $('start').addEventListener('click', () => intro.close());
  intro.addEventListener('cancel', event => event.preventDefault());

  reset();
  request = lastFrame = fpsStart = null;
  frames = 0;
  openCharacters(false);
  resume();
}
