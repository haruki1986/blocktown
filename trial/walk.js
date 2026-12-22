import { BLOCKS, MAX_HEIGHT } from '../src/world/blocks.js';

export const BODY_HEIGHT = 0.8;
export const BODY_RADIUS = 0.2;
// 歩いて上がれる段差。川底から道の上（0.55）までは歩け、1段はジャンプがいる。
export const STEP_HEIGHT = 0.6;
const EPS = 1e-7;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function blockBox({ kind, x, y, z, turns = 0 }) {
  const { width = 1, depth = width, height = 1 } = BLOCKS[kind];
  const rx = (turns % 2 ? depth : width) / 2;
  const rz = (turns % 2 ? width : depth) / 2;
  const bottom = kind === 'road' ? y - 0.08 : y - 1;
  const top = kind === 'road' ? y + 0.2 : kind === 'water' ? y - 0.35 : bottom + height;
  return { x0: x - rx, x1: x + rx, z0: z - rz, z1: z + rz, bottom, top };
}

function across({ x, z }, box, radius) {
  return x + radius > box.x0 + EPS && x - radius < box.x1 - EPS
    && z + radius > box.z0 + EPS && z - radius < box.z1 - EPS;
}

export function overlaps(person, box, radius = BODY_RADIUS, height = BODY_HEIGHT) {
  return across(person, box, radius)
    && person.y + height > box.bottom + EPS && person.y < box.top - EPS;
}

function nearby(world, { x, y, z }, below = 0, above = 0, matters = () => true) {
  const boxes = [];
  for (let bx = Math.ceil(x - 1.15); bx <= Math.floor(x + 1.15); bx++) {
    for (let bz = Math.ceil(z - 1.15); bz <= Math.floor(z + 1.15); bz++) {
      for (let by = Math.max(0, Math.floor(y - below)); by <= Math.min(MAX_HEIGHT, y + above + 2); by++) {
        const block = world.get(bx, by, bz);
        if (block && matters(block)) boxes.push(blockBox(block));
      }
    }
  }
  return boxes;
}

export function cameraRoom(world, point, radius, matters) {
  return !nearby(world, point, radius, 0, matters).some(box => overlaps(
    { ...point, y: point.y - radius }, box, radius, radius * 2,
  ));
}

export function walk(world, player, input, dt) {
  const next = { ...player };
  const { x0, x1, z0, z1 } = world.bounds;
  const minX = x0 - 0.5 + BODY_RADIUS;
  const maxX = x1 + 0.5 - BODY_RADIUS;
  const minZ = z0 - 0.5 + BODY_RADIUS;
  const maxZ = z1 + 0.5 - BODY_RADIUS;
  const strength = Math.max(1, Math.hypot(input.x, input.z));
  const steps = Math.ceil(clamp(dt, 0, 0.25) * 90);
  const time = Math.min(dt, 0.25) / steps;

  // An edit can put a block inside the player between frames.
  while (true) {
    const inside = nearby(world, next).filter(box => overlaps(next, box));
    if (!inside.length) break;
    next.y = Math.max(...inside.map(box => box.top));
    next.vy = 0;
    next.grounded = true;
  }
  if (steps && input.jump && next.grounded) {
    next.vy = 7;
    next.grounded = false;
  }

  for (let step = 0; step < steps; step++) {
    const water = next.y < -0.12 && world.get(Math.round(next.x), 0, Math.round(next.z))?.kind === 'water';
    const distance = (water ? 1.55 : 3) * time / strength;
    const boxes = nearby(world, next, Math.max(0.2, -next.vy * time + 0.02), 1);

    function move(x, z) {
      const target = { x, y: next.y, z };
      const hits = boxes.filter(box => overlaps(target, box));
      if (hits.length) {
        if (!next.grounded) return;
        target.y = Math.max(...hits.map(box => box.top));
        if (target.y - next.y > STEP_HEIGHT + EPS || boxes.some(box => overlaps(target, box))) return;
      }
      Object.assign(next, target);
    }

    if (input.x) move(clamp(next.x + input.x * distance, minX, maxX), next.z);
    if (input.z) move(next.x, clamp(next.z + input.z * distance, minZ, maxZ));

    next.vy -= 21 * time;
    const y = next.y + next.vy * time;
    const below = next.vy <= 0;
    let stop = below ? -0.35 : Infinity;
    for (const box of boxes) {
      if (!across(next, box, BODY_RADIUS)) continue;
      if (below && box.top <= next.y + EPS) stop = Math.max(stop, box.top);
      if (!below && box.bottom >= next.y + BODY_HEIGHT - EPS) {
        stop = Math.min(stop, box.bottom - BODY_HEIGHT);
      }
    }
    const landed = below ? y <= stop : y >= stop;
    next.y = landed ? stop : y;
    if (landed) next.vy = 0;
    next.grounded = below && landed;
  }
  return next;
}
