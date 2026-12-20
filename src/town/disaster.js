import { missing, pay } from '../economy/inventory.js';
import { footprint } from '../world/structures.js';

export const NO_DAMAGE = ['tree', 'flower', 'levee', 'pond'];
/** 水のそばに建てる建物は、つかる数に入れない（堤防で守れないため） */
export const WATERSIDE = ['fishport', 'saltpan'];
const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const cellKey = (x, z) => `${x},${z}`;

export function floodRisk(world, buildings) {
  const cells = new Set();
  const ids = new Set();
  const queue = [];
  for (const { x, y, z, kind } of world.all()) {
    if (y !== 0 || kind !== 'water') continue;
    cells.add(cellKey(x, z));
    queue.push({ x, z, distance: 0 });
  }
  if (queue.length === 0) return { cells, ids };

  const list = buildings.list();
  const levees = new Set(list.filter(({ kind, y }) => kind === 'levee' && y === 1)
    .map(({ x, z }) => cellKey(x, z)));
  const ponds = list.filter(({ kind }) => kind === 'pond');
  for (let head = 0; head < queue.length; head++) {
    const { x, z, distance } = queue[head];
    if (distance === 3) continue;
    for (const [dx, dz] of directions) {
      const nextX = x + dx;
      const nextZ = z + dz;
      const key = cellKey(nextX, nextZ);
      if (cells.has(key) || levees.has(key) || !world.inBounds(nextX, 1, nextZ)) continue;
      const block = world.get(nextX, 1, nextZ);
      if (block && block.kind !== 'road' && block.kind !== 'water' && block.building === undefined) continue;
      // A centered 3×3 pond extends one cell from its center in both directions.
      if (distance >= 1 && ponds.some(pond => Math.max(Math.abs(nextX - pond.x), Math.abs(nextZ - pond.z)) <= 9)) continue;
      cells.add(key);
      queue.push({ x: nextX, z: nextZ, distance: distance + 1 });
    }
  }

  for (const building of list) {
    if (building.y < 1 || building.y > 2 || NO_DAMAGE.includes(building.kind) || WATERSIDE.includes(building.kind)) continue;
    if (footprint(building).some(({ x, z }) => cells.has(cellKey(x, z)))) ids.add(building.id);
  }
  return { cells, ids };
}

function shelteredBy(trees, building) {
  const cells = footprint(building);
  let nearby = 0;
  for (const tree of trees) {
    if (cells.some(({ x, y, z }) => Math.max(Math.abs(x - tree.x), Math.abs(y - tree.y), Math.abs(z - tree.z)) <= 1)
      && ++nearby === 3) return true;
  }
  return false;
}

export function sheltered(buildings, building) {
  return shelteredBy(buildings.list().filter(({ kind }) => kind === 'tree'), building);
}

const damage = {
  normal: { heavy: 0.3, typhoon: 0.1, limit: 3 },
  hard: { heavy: 0.6, typhoon: 0.25, limit: 6 },
};

export function resolveStorm(town, kind, { buildings, difficulty, rand }) {
  const { weather } = town;
  const flooded = new Set(weather.flooded);
  if (kind === 'heavy') {
    weather.lastFlooded = weather.flooded.length;
    weather.flooded = [];
  }
  const chance = damage[difficulty]?.[kind];
  if (!chance) return [];

  const list = buildings.list();
  const broken = new Set(town.broken);
  const trees = kind === 'typhoon' ? list.filter(({ kind }) => kind === 'tree') : [];
  const damaged = [];
  for (const building of list) {
    if (broken.has(building.id) || NO_DAMAGE.includes(building.kind)) continue;
    if (kind === 'heavy' ? !flooded.has(building.id) : shelteredBy(trees, building)) continue;
    if (rand() >= chance) continue;
    damaged.push(building.id);
    if (damaged.length === damage[difficulty].limit) break;
  }
  town.broken.push(...damaged);
  return damaged;
}

export function repairCost(kind, data, difficulty) {
  const divisor = difficulty === 'normal' ? 4 : difficulty === 'hard' ? 2 : 0;
  if (!divisor) return {};
  return Object.fromEntries(Object.entries(data[kind]?.cost ?? {}).map(([item, n]) => [item, Math.ceil(n / divisor)]));
}

export function repair(town, id, kind, data, difficulty) {
  if (!town.broken.includes(id)) return { ok: true };
  const cost = repairCost(kind, data, difficulty);
  if (!pay(town, cost)) return { ok: false, missing: missing(town, cost)[0].item };
  town.broken = town.broken.filter(broken => broken !== id);
  return { ok: true };
}

export function forgetBuilding(town, id) {
  town.broken = town.broken.filter(broken => broken !== id);
  town.weather.flooded = town.weather.flooded.filter(flooded => flooded !== id);
}

export function unusableIds(town) {
  const ids = new Set(town.broken);
  if (town.weather.storm?.kind === 'heavy') {
    for (const id of town.weather.flooded) ids.add(id);
  }
  return ids;
}
