import { BLOCKS, STACK_LIMIT } from '../world/blocks.js';
import { checkPlace } from './place.js';

export const ROAD_LINE = 8;

function canUse(world, x, y, z) {
  if (y > STACK_LIMIT || !world.inBounds(x, y, z)) return false;
  for (let below = y - 1; below >= 0; below--) {
    if (world.get(x, below, z)?.building) return false;
  }
  const block = world.get(x, y, z);
  if (block) return block.kind === 'road';
  const below = world.get(x, y - 1, z);
  if (!below || below.kind === 'road') return false;
  if (below.kind === 'water') return y === 1;
  return BLOCKS[below.kind].solid;
}

function follow(from, to, xFirst, limit, existing, nextHeight) {
  let { x, y, z } = from;
  const cells = [];
  let walked = 0;

  while (true) {
    if (!existing(x, y, z)) {
      if (cells.length >= limit) break;
      cells.push({ x, y, z });
    }
    walked++;
    if (x === to.x && z === to.z) return { cells, reached: true, walked };

    if (z === to.z || (xFirst && x !== to.x)) {
      x += Math.sign(to.x - x);
    } else {
      z += Math.sign(to.z - z);
    }

    const nextY = nextHeight(x, y, z);
    if (nextY === undefined) break;
    y = nextY;
  }

  return { cells, reached: false, walked };
}

export function roadLine(world, from, to) {
  const { x, y, z } = from;
  const startY = y === 0 && world.get(x, y, z)?.kind === 'water' ? 1 : y;
  if (!canUse(world, x, startY, z)) return { cells: [], reached: false };
  const existing = (x, y, z) => world.get(x, y, z)?.kind === 'road';
  const nextHeight = (x, y, z) => [y, y + 1, y - 1].find(height => canUse(world, x, height, z));
  return line({ x, y: startY, z }, to, ROAD_LINE, existing, nextHeight);
}

export function buildingLine({ world, buildings, data, people, kind, from, to, limit = ROAD_LINE }) {
  const existing = (x, y, z) => buildings.at(x, y, z)?.kind === kind;
  const canPlace = (x, y, z) => existing(x, y, z)
    || checkPlace({ world, buildings, data, people, kind, x, y, z, turns: 0 }) === null;
  if (!canPlace(from.x, from.y, from.z)) return { cells: [], reached: false };
  const nextHeight = (x, y, z) => canPlace(x, y, z) ? y : undefined;
  return line(from, to, Math.min(ROAD_LINE, limit), existing, nextHeight);
}

function line(from, to, limit, existing, nextHeight) {
  const { x, z } = from;
  const dx = Math.abs(to.x - x);
  const dz = Math.abs(to.z - z);
  const xFirst = dx >= dz;
  let best = follow(from, to, xFirst, limit, existing, nextHeight);
  if (!best.reached && dx && dz) {
    const other = follow(from, to, !xFirst, limit, existing, nextHeight);
    if (other.walked > best.walked) best = other;
  }
  return { cells: best.cells, reached: best.reached };
}
