import { BLOCKS } from '../world/blocks.js';
import { roadShape } from '../world/roads.js';
import { WATER_RANGE } from '../world/water.js';

export const roadHeight = 0.2;
export const rampHeight = roadHeight + 1;
export const cellKey = ({ x, y, z }) => `${x},${y},${z}`;
const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export function materialOf({ kind, building }) {
  if (kind === 'kilnBrick' && building) return 'kilnFire';
  if (kind === 'window' && !building) return 'windowFree';
  return kind;
}

export function blockHeight(world, block) {
  if (block.kind === 'road') return roadHeight;
  if (block.kind !== 'water' || world.get(block.x, block.y + 1, block.z)?.kind === 'water') {
    return BLOCKS[block.kind].height ?? 1;
  }
  const level = block.water?.level ?? WATER_RANGE + 1;
  return 0.88 - (WATER_RANGE + 1 - level) * 0.11;
}

export function createCells(world, removed = new Map()) {
  const batches = new Map();
  const roads = new Map();
  const dirtyEntries = new Set();
  const entries = new Map();
  const ghosts = new Map();
  let roadsChanged = false;
  let reorderRoads = false;
  let nextOrder = 0;

  function removeEntry(byCell, key, entry, materials) {
    const { materialKey, index } = entry;
    const batch = batches.get(materialKey);
    const last = batch.pop();
    if (last !== entry) {
      batch[index] = last;
      last.index = index;
      dirtyEntries.add(last);
    }
    byCell.delete(key);
    dirtyEntries.delete(entry);
    materials.add(materialKey);
  }

  function writeEntry(byCell, key, block, road, materials, force = false) {
    let entry = byCell.get(key);
    const previousOrder = entry?.order;
    let materialKey, turns, height;
    if (block) {
      materialKey = road ? `road:${road.shape}` : materialOf(block);
      const isRamp = road?.shape === 'ramp';
      if (isRamp && (road.entries & 0b1010) !== 0) materialKey += `:${road.entries}`;
      turns = road?.turns ?? block.turns ?? 0;
      height = isRamp ? rampHeight : blockHeight(world, block);
    }
    if (entry && entry.materialKey !== materialKey) {
      removeEntry(byCell, key, entry, materials);
      entry = undefined;
    }
    if (!block) return;
    if (entry) {
      force ||= entry.turns !== turns || entry.height !== height || entry.block.building !== block.building;
      Object.assign(entry, { block, turns, height });
      if (!force) return;
    } else {
      if (!batches.has(materialKey)) batches.set(materialKey, []);
      const batch = batches.get(materialKey);
      entry = {
        key, block, turns, height, materialKey, index: batch.length,
        order: previousOrder ?? nextOrder++, ghost: byCell === ghosts,
      };
      batch.push(entry);
      byCell.set(key, entry);
    }
    dirtyEntries.add(entry);
    materials.add(materialKey);
  }

  function writeCell(key, block, materials, force) {
    const road = block?.kind === 'road' ? roadShape(world, block.x, block.y, block.z) : null;
    if (road) {
      const covered = Boolean(world.get(block.x, block.y + 1, block.z));
      const previous = roads.get(key);
      if (!previous && entries.has(key)) reorderRoads = true;
      if (!previous || previous.covered !== covered || previous.road.shape !== road.shape
        || previous.road.turns !== road.turns || previous.road.entries !== road.entries) roadsChanged = true;
      roads.set(key, { key, block, road, covered });
    } else if (roads.delete(key)) {
      roadsChanged = true;
    }
    writeEntry(entries, key, block && (world.renderBlock?.(block) ?? block), road, materials, force);
  }

  function writeGhost(key, block, materials, force) {
    const road = block?.kind === 'road' ? roadShape(world, block.x, block.y, block.z) : null;
    writeEntry(ghosts, key, block, road, materials, force);
  }

  function rebuild() {
    const materials = new Set(batches.keys());
    for (const batch of batches.values()) batch.length = 0;
    entries.clear();
    ghosts.clear();
    roads.clear();
    dirtyEntries.clear();
    roadsChanged = true;
    nextOrder = 0;
    for (const block of world.all()) writeCell(cellKey(block), block, materials);
    for (const [key, { block }] of removed) writeGhost(key, block, materials);
    return materials;
  }

  function update(blocks) {
    const materials = new Set();
    const changed = new Map();
    const nearby = new Map();
    const addNearby = (x, y, z) => {
      const cell = { x, y, z };
      nearby.set(cellKey(cell), cell);
    };
    dirtyEntries.clear();
    roadsChanged = false;
    reorderRoads = false;
    for (const block of blocks) {
      changed.set(cellKey(block), block);
      const { x, y, z } = block;
      addNearby(x, y - 1, z);
      for (const [dx, dz] of sides) {
        addNearby(x + dx, y + 1, z + dz);
        addNearby(x + dx, y, z + dz);
        addNearby(x + dx, y - 1, z + dz);
        // 隣の坂の向きが変わると、その隣の道のつながりも変わる。
        for (const [sx, sz] of sides) {
          addNearby(x + dx + sx, y, z + dz + sz);
          addNearby(x + dx + sx, y - 1, z + dz + sz);
        }
      }
    }
    for (const [key, { x, y, z }] of changed) {
      writeCell(key, world.get(x, y, z), materials, true);
      writeGhost(key, removed.get(key)?.block, materials, true);
    }
    for (const [key, { x, y, z }] of nearby) {
      if (changed.has(key)) continue;
      const block = world.get(x, y, z);
      const ghost = removed.get(key)?.block;
      if (block?.kind === 'road' || (block?.kind === 'water' && changed.has(cellKey({ x, y: y + 1, z })))) {
        writeCell(key, block, materials);
      }
      if (ghost?.kind === 'road' || (ghost?.kind === 'water' && changed.has(cellKey({ x, y: y + 1, z })))) {
        writeGhost(key, ghost, materials);
      }
    }
    if (reorderRoads) {
      // 上書きした道も、車の出発地点を決めるときは元のマスの順番に入れる。
      const ordered = [...roads.keys()].sort((a, b) => entries.get(a).order - entries.get(b).order);
      const records = ordered.map(key => roads.get(key));
      roads.clear();
      for (const record of records) roads.set(record.key, record);
    }
    return materials;
  }

  return {
    rebuild, update, batches, roads, dirtyEntries,
    get roadsChanged() { return roadsChanged; },
    at: (key, ghost = false) => (ghost ? ghosts : entries).get(key),
  };
}
