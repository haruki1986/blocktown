import { BLOCKS, STACK_LIMIT } from '../world/blocks.js';

export const ROAD_LINE = 8;

function canUse(world, x, y, z) {
  if (y > STACK_LIMIT || !world.inBounds(x, y, z)) return false;
  const block = world.get(x, y, z);
  if (block) return block.kind === 'road';
  const below = world.get(x, y - 1, z);
  if (!below || below.kind === 'road') return false;
  if (below.kind === 'water') return y === 1;
  return BLOCKS[below.kind].solid;
}

function follow(world, from, to, xFirst) {
  let { x, y, z } = from;
  const cells = [];
  let walked = 0;

  while (true) {
    if (world.get(x, y, z)?.kind !== 'road') {
      if (cells.length === ROAD_LINE) break;
      cells.push({ x, y, z });
    }
    walked++;
    if (x === to.x && z === to.z) return { cells, reached: true, walked };

    if (z === to.z || (xFirst && x !== to.x)) {
      x += Math.sign(to.x - x);
    } else {
      z += Math.sign(to.z - z);
    }

    const nextY = [y, y + 1, y - 1].find(height => canUse(world, x, height, z));
    if (nextY === undefined) break;
    y = nextY;
  }

  return { cells, reached: false, walked };
}

export function roadLine(world, from, to) {
  const { x, y, z } = from;
  const startY = y === 0 && world.get(x, y, z)?.kind === 'water' ? 1 : y;
  if (!canUse(world, x, startY, z)) return { cells: [], reached: false };
  const start = { x, y: startY, z };
  const dx = Math.abs(to.x - x);
  const dz = Math.abs(to.z - z);
  const xFirst = dx >= dz;
  let best = follow(world, start, to, xFirst);
  if (!best.reached && dx && dz) {
    const other = follow(world, start, to, !xFirst);
    if (other.walked > best.walked) best = other;
  }
  return { cells: best.cells, reached: best.reached };
}
