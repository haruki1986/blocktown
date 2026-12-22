import { RIVER_FLOOR } from './surface.js';

export const BODY_HEIGHT = 0.8;
export const BODY_RADIUS = 0.2;
export const STEP_HEIGHT = 0.6;
const EPS = 1e-7;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

function across({ x, z }, shape, radius) {
  return x + radius > shape.x0 + EPS && x - radius < shape.x1 - EPS
    && z + radius > shape.z0 + EPS && z - radius < shape.z1 - EPS;
}

function overlaps(surface, { x, y, z }, shape, radius = BODY_RADIUS, height = BODY_HEIGHT) {
  return across({ x, z }, shape, radius)
    && y + height > shape.bottom + EPS && y < surface.topAt(shape, x, z) - EPS;
}

export function fits(surface, { x0, x1, z0, z1 }, point) {
  const { x, y, z } = point;
  const edge = 0.5 - BODY_RADIUS + EPS;
  return Number.isFinite(y) && y >= RIVER_FLOOR - EPS
    && x >= x0 - edge && x <= x1 + edge && z >= z0 - edge && z <= z1 + edge
    && !surface.near(point).some(shape => overlaps(surface, point, shape));
}

export function cameraRoom(surface, point, radius, matters) {
  return !surface.near(point, radius, radius, matters).some(shape => overlaps(
    surface, { ...point, y: point.y - radius }, shape, radius, radius * 2,
  ));
}

export function inWater(surface, { x, y, z }) {
  const layer = Math.max(0, Math.floor(y) + 1);
  return y < layer - 0.12 && surface.waterAt(Math.round(x), layer, Math.round(z));
}

export function walk(surface, { x0, x1, z0, z1 }, player, input, dt) {
  const next = { ...player };
  const edge = 0.5 - BODY_RADIUS;
  const strength = Math.max(1, Math.hypot(input.x, input.z));
  const duration = clamp(dt, 0, 0.25);
  const steps = Math.ceil(duration * 90);
  const time = duration / steps;

  while (true) {
    const inside = surface.near(next).filter(shape => overlaps(surface, next, shape));
    if (!inside.length) break;
    next.y = Math.max(...inside.map(shape => surface.topAt(shape, next.x, next.z)));
    next.vy = 0;
    next.grounded = true;
  }
  if (steps && input.jump && next.grounded) {
    next.vy = 7;
    next.grounded = false;
  }

  for (let step = 0; step < steps; step++) {
    const distance = (inWater(surface, next) ? 1.55 : 3) * time / strength;
    const shapes = surface.near(next, Math.max(0.2, -next.vy * time + 0.02), 1);

    function move(x, z) {
      const target = { x, y: next.y, z };
      const hits = shapes.filter(shape => overlaps(surface, target, shape));
      if (hits.length) {
        if (!next.grounded) return;
        target.y = Math.max(...hits.map(shape => surface.topAt(shape, x, z)));
        if (target.y - next.y > STEP_HEIGHT + EPS
          || shapes.some(shape => overlaps(surface, target, shape))) return;
      }
      Object.assign(next, target);
    }

    if (input.x) move(clamp(next.x + input.x * distance, x0 - edge, x1 + edge), next.z);
    if (input.z) move(next.x, clamp(next.z + input.z * distance, z0 - edge, z1 + edge));

    next.vy -= 21 * time;
    const y = next.y + next.vy * time;
    const below = next.vy <= 0;
    let stop = below ? RIVER_FLOOR : Infinity;
    for (const shape of shapes) {
      if (!across(next, shape, BODY_RADIUS)) continue;
      const top = surface.topAt(shape, next.x, next.z);
      if (below && top <= next.y + EPS) stop = Math.max(stop, top);
      if (!below && shape.bottom >= next.y + BODY_HEIGHT - EPS) {
        stop = Math.min(stop, shape.bottom - BODY_HEIGHT);
      }
    }
    const landed = below ? y <= stop : y >= stop;
    next.y = landed ? stop : y;
    if (landed) next.vy = 0;
    next.grounded = below && landed;
  }
  return next;
}
