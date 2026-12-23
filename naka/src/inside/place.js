import { placementCheck, placementProblem } from '../economy/industry.js';
import { BLOCKS, MAX_HEIGHT } from '../world/blocks.js';
import { footprint, structureBlocks } from '../world/structures.js';
import { BODY_HEIGHT, BODY_RADIUS } from './walk.js';

export const REACH = 6;
const EPS = 1e-7;
const front = [[0, 1], [-1, 0], [0, -1], [1, 0]];
const across = (player, x, z) => Math.max(Math.abs(x - player.x), Math.abs(z - player.z));

export function inReach(player, { x, y, z }) {
  return across(player, x, z) <= REACH && Math.abs(y - 1 - player.y) <= REACH;
}

function columnTop(world, x, z, start = MAX_HEIGHT) {
  for (let y = start; y >= 0; y--) {
    const block = world.get(x, y, z);
    if (block) return block;
  }
  return null;
}

function placeY(block) {
  return block?.kind === 'water' ? block.y : (block?.y ?? -1) + 1;
}

export function hitSpot(world, { x, y, z, normal: [nx, ny, nz] }) {
  if (ny === 1) {
    const block = world.get(x, y, z);
    return { x, y: block?.kind === 'water' ? y : y + 1, z };
  }
  x += nx;
  z += nz;
  const top = columnTop(world, x, z, y + ny);
  return { x, y: ny < 0 ? placeY(top) : (top?.y ?? -1) + 1, z };
}

export function overlapsPeople(blocks, people, turns = 0) {
  let resident = false;
  for (const { x, y, z, kind } of blocks) {
    const { solid, width = 1, depth = width, height = 1 } = BLOCKS[kind];
    if (!solid || kind === 'road') continue;
    const rx = (turns % 2 ? depth : width) / 2 + BODY_RADIUS;
    const rz = (turns % 2 ? width : depth) / 2 + BODY_RADIUS;
    const bottom = y - 1;
    for (const person of people) {
      if (Math.abs(person.x - x) >= rx - EPS || Math.abs(person.z - z) >= rz - EPS
        || person.y >= bottom + height - EPS || person.y + BODY_HEIGHT <= bottom + EPS) continue;
      if (person.self) return 'self';
      resident = true;
    }
  }
  return resident ? 'resident' : null;
}

export function checkPlace(options) {
  const { world, buildings, data, kind, x, y, z, turns } = options;
  return placementProblem(kind, world, buildings, x, y, z, turns, data) || spaceProblem(options);
}

function spaceProblem({ buildings, people, kind, x, y, z, turns }) {
  if (!buildings.canPlace(kind, x, y, z, turns)) return 'あいている上の面をえらんでね';
  const overlap = overlapsPeople(structureBlocks(kind, x, y, z, turns), people, turns);
  if (overlap === 'self') return 'じぶんが 立って いるよ。すこし はなれてね';
  if (overlap === 'resident') return '人が 立って いるよ。ほかの ところに してね';
  return null;
}

// 屋根の上のように目より高い面か、間に高い物があって、置く場所のどのマスも見えないか。
export function isHidden({ world, player, spot, cells }) {
  if (spot.y - 1 > player.y + 1.5) return true;
  const y = Math.max(spot.y, 1, Math.round(player.y) + 1) + 1;
  return cells.every(cell => {
    const dx = cell.x - player.x;
    const dz = cell.z - player.z;
    const steps = Math.ceil(Math.hypot(dx, dz) * 4);
    for (let i = 1; i < steps; i++) {
      const x = Math.round(player.x + dx * i / steps);
      const z = Math.round(player.z + dz * i / steps);
      if (BLOCKS[world.get(x, y, z)?.kind]?.solid) return true;
    }
    return false;
  });
}

export function aheadSpot({ world, player, yaw, kind }) {
  const turns = ((Math.round(yaw / (Math.PI / 2)) % 4) + 4) % 4;
  const blocks = structureBlocks(kind, 0, 0, 0, turns);
  const dx = Math.sin(yaw);
  const dz = -Math.cos(yaw);
  let x = Math.round(player.x);
  let z = Math.round(player.z);
  const sx = Math.sign(dx);
  const sz = Math.sign(dz);
  let nextX = Math.abs(dx) < EPS ? Infinity : (x + sx * 0.5 - player.x) / dx;
  let nextZ = Math.abs(dz) < EPS ? Infinity : (z + sz * 0.5 - player.z) / dz;

  // 見ている方向に、マスの境目を一つずつたどる。
  while (blocks.some(cell => across(player, x + cell.x, z + cell.z) < 2)) {
    const next = Math.min(nextX, nextZ);
    if (nextX <= next + EPS) {
      x += sx;
      nextX += 1 / Math.abs(dx);
    }
    if (nextZ <= next + EPS) {
      z += sz;
      nextZ += 1 / Math.abs(dz);
    }
  }
  return { x, y: placeY(columnTop(world, x, z)), z, turns };
}

export function nearbySpots({ world, buildings, data, people, player, kind, turns }) {
  const { x0, x1, z0, z1 } = world.bounds;
  const base = footprint({ kind, x: 0, y: 0, z: 0, turns });
  const blocks = structureBlocks(kind, 0, 0, 0, turns);
  const check = placementCheck(kind, world, buildings, data);
  const tops = new Map();
  const topAt = (x, z) => {
    const key = (x - x0) + (z - z0) * (x1 - x0 + 1);
    if (x < x0 || x > x1 || z < z0 || z > z1) return null;
    if (!tops.has(key)) tops.set(key, columnTop(world, x, z));
    return tops.get(key);
  };
  const spots = [];
  for (let x = Math.max(x0, Math.ceil(player.x - REACH)); x <= Math.min(x1, player.x + REACH); x++) {
    for (let z = Math.max(z0, Math.ceil(player.z - REACH)); z <= Math.min(z1, player.z + REACH); z++) {
      if (blocks.some(cell => {
        const distance = across(player, x + cell.x, z + cell.z);
        return distance < 2 || distance > REACH;
      })) continue;

      const top = topAt(x, z);
      if (!top) continue;
      const water = top.kind === 'water';
      const spot = { x, y: placeY(top), z, turns };
      if (!inReach(player, spot) || !base.every(cell => {
        const support = topAt(x + cell.x, z + cell.z);
        return support?.y === top.y && (water ? support.kind === 'water' : BLOCKS[support.kind].solid);
      })) continue;
      if (check(x, spot.y, z, turns) === null && spaceProblem({ buildings, people, kind, ...spot }) === null) {
        spots.push(spot);
      }
    }
  }
  const distance = ({ x, z }) => (x - player.x) ** 2 + (z - player.z) ** 2;
  return spots.sort((a, b) => distance(a) - distance(b) || a.x - b.x || a.z - b.z);
}

export function frontCells(building) {
  const cells = footprint(building);
  const [dx, dz] = front[building.turns];
  const edge = Math.max(...cells.map(({ x, z }) => x * dx + z * dz));
  return cells.filter(({ x, z }) => x * dx + z * dz === edge)
    .map(({ x, y, z }) => ({ x: x + dx, y, z: z + dz }));
}
