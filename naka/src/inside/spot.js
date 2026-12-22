import { startCell } from '../town/walk.js';
import { MAX_HEIGHT } from '../world/blocks.js';
import { RIVER_FLOOR } from './surface.js';
import { fits, inWater, STEP_HEIGHT } from './walk.js';

// ドアのすぐ前は住民が立つので、家が見える所まで下がる。
const BACK = 3;

export function startSpot({ surface, world, buildings, saved = null }) {
  const bounds = world.bounds;
  const { x0, x1, z0, z1 } = bounds;
  const center = { x: Math.round((x0 + x1) / 2), z: Math.round((z0 + z1) / 2) };
  const home = buildings.list().find(({ kind }) => kind === 'house');
  const dry = point => !inWater(surface, point) && (
    !surface.waterAt(Math.round(point.x), 0, Math.round(point.z))
    || surface.floorUnder(point.x, point.z, point.y + 1e-7) > RIVER_FLOOR
  );

  let origin = { ...center, y: 0, yaw: 0 };
  if (saved && [saved.x, saved.y, saved.z].every(Number.isFinite)) {
    origin = { x: saved.x, y: saved.y, z: saved.z, yaw: Number.isFinite(saved.yaw) ? saved.yaw : 0 };
    if (fits(surface, bounds, origin) && dry(origin)) return origin;
  } else if (home) {
    const { x, y, z } = startCell(world, home);
    const shape = surface.shapeAt(x, y, z);
    const floor = shape?.block.kind === 'road' ? surface.topAt(shape, x, z)
      : surface.floorUnder(x, z, y - 1);
    const yaw = home.turns * Math.PI / 2;
    const stands = point => fits(surface, bounds, point) && dry(point);
    origin = { x, y: floor, z, yaw };
    if (stands(origin)) {
      const dx = -Math.round(Math.sin(yaw));
      const dz = Math.round(Math.cos(yaw));
      for (let i = 0; i < BACK; i++) {
        const next = { x: origin.x + dx, z: origin.z + dz, yaw };
        next.y = surface.floorUnder(next.x, next.z, origin.y + STEP_HEIGHT);
        if (origin.y - next.y > STEP_HEIGHT || !stands(next)) break;
        origin = next;
      }
      return origin;
    }
  }

  let nearestDry, nearestWet;
  let dryDistance = Infinity;
  let wetDistance = Infinity;
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      for (const y of surface.levels(x, z)) {
        const distance = (x - origin.x) ** 2 + (y - origin.y) ** 2 + (z - origin.z) ** 2;
        const point = { x, y, z, yaw: origin.yaw };
        if (distance >= dryDistance || !fits(surface, bounds, point)) continue;
        if (dry(point)) {
          nearestDry = point;
          dryDistance = distance;
        } else if (distance < wetDistance) {
          nearestWet = point;
          wetDistance = distance;
        }
      }
    }
  }
  return nearestDry ?? nearestWet ?? {
    ...center, y: surface.floorUnder(center.x, center.z, MAX_HEIGHT + 1), yaw: origin.yaw,
  };
}

export function safeSpot({ surface, world, buildings }) {
  return startSpot({ surface, world, buildings });
}
