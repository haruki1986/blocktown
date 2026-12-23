import { startCell } from '../town/walk.js';
import { BLOCKS, MAX_HEIGHT } from '../world/blocks.js';
import { footprint } from '../world/structures.js';
import { frontCells } from './place.js';
import { RIVER_FLOOR } from './surface.js';
import { fits, inWater, STEP_HEIGHT } from './walk.js';

// ドアのすぐ前は住民が立つので、家が見える所まで下がる。
const BACK = 3;
const faces = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const distanceTo = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
const yawTo = (from, to) => Math.atan2(to.x - from.x, from.z - to.z);

function dry(surface, point) {
  return !inWater(surface, point) && (
    !surface.waterAt(Math.round(point.x), 0, Math.round(point.z))
    || surface.floorUnder(point.x, point.z, point.y + 1e-7) > RIVER_FLOOR
  );
}

function doorSpot(surface, { x, y, z }, turns) {
  const shape = surface.shapeAt(x, y, z);
  const floor = shape?.block.kind === 'road' ? surface.topAt(shape, x, z)
    : surface.floorUnder(x, z, y - 1);
  return { x, y: floor, z, yaw: turns * Math.PI / 2 };
}

function backFrom(surface, origin, stands) {
  const { yaw } = origin;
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

export function startSpot({ surface, world, buildings, saved = null }) {
  const bounds = world.bounds;
  const { x0, x1, z0, z1 } = bounds;
  const center = { x: Math.round((x0 + x1) / 2), z: Math.round((z0 + z1) / 2) };
  const home = buildings.list().find(({ kind }) => kind === 'house');

  let origin = { ...center, y: 0, yaw: 0 };
  if (saved && [saved.x, saved.y, saved.z].every(Number.isFinite)) {
    origin = { x: saved.x, y: saved.y, z: saved.z, yaw: Number.isFinite(saved.yaw) ? saved.yaw : 0 };
    if (fits(surface, bounds, origin) && dry(surface, origin)) return origin;
  } else if (home) {
    origin = doorSpot(surface, startCell(world, home), home.turns);
    const stands = point => fits(surface, bounds, point) && dry(surface, point);
    if (stands(origin)) return backFrom(surface, origin, stands);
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
        if (dry(surface, point)) {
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

export function frontSpot({ surface, world, building }) {
  const bounds = world.bounds;
  const { x0, x1, z0, z1 } = bounds;
  const cells = footprint(building);
  const xs = cells.map(cell => cell.x);
  const zs = cells.map(cell => cell.z);
  const center = {
    x: (Math.min(...xs) + Math.max(...xs)) / 2, y: building.y,
    z: (Math.min(...zs) + Math.max(...zs)) / 2,
  };
  const road = startCell(world, building);
  const fronts = world.get(road.x, road.y, road.z)?.kind === 'road' ? [road]
    : frontCells(building).sort((a, b) => distanceTo(a, center) - distanceTo(b, center));
  const stands = point => point.y > RIVER_FLOOR && fits(surface, bounds, point) && dry(surface, point);
  const origins = fronts.map(cell => doorSpot(surface, cell, building.turns));
  const front = origins.find(stands);
  if (front) {
    const point = backFrom(surface, front, stands);
    return { ...point, yaw: yawTo(point, center) };
  }

  const origin = origins[0];
  let nearest = null;
  let distance = Infinity;
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      if ((x - origin.x) ** 2 + (z - origin.z) ** 2 >= distance) continue;
      for (const y of surface.levels(x, z)) {
        const point = { x, y, z };
        const next = distanceTo(point, origin);
        if (next >= distance || !stands(point)) continue;
        nearest = point;
        distance = next;
      }
    }
  }
  return nearest && { ...nearest, yaw: yawTo(nearest, center) };
}

export function rockSpot({ surface, world, player }) {
  const bounds = world.bounds;
  const { x0, x1, z0, z1 } = bounds;
  let nearest = null;
  let distance = Infinity;
  let rockDistance = Infinity;
  for (const rock of world.all()) {
    if (rock.kind !== 'rock' || rock.y < 1 || !faces.some(([dx, dy, dz]) =>
      !BLOCKS[world.get(rock.x + dx, rock.y + dy, rock.z + dz)?.kind]?.solid)) continue;
    const target = { x: rock.x, y: rock.y - 1, z: rock.z };
    for (let x = Math.max(x0, rock.x - 2); x <= Math.min(x1, rock.x + 2); x++) {
      for (let z = Math.max(z0, rock.z - 2); z <= Math.min(z1, rock.z + 2); z++) {
        const across = (x - rock.x) ** 2 + (z - rock.z) ** 2;
        if (across > 4 || (x - player.x) ** 2 + (z - player.z) ** 2 > distance) continue;
        for (const y of surface.levels(x, z)) {
          const point = { x, y, z };
          const toRock = distanceTo(point, target);
          const toPlayer = distanceTo(point, player);
          if (toRock > 4 || toPlayer > distance || (toPlayer === distance && toRock >= rockDistance)) continue;
          if (!fits(surface, bounds, point) || !dry(surface, point)) continue;
          nearest = { ...point, yaw: yawTo(point, target) };
          distance = toPlayer;
          rockDistance = toRock;
        }
      }
    }
  }
  return nearest;
}
