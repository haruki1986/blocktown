import { BLOCKS, MAX_HEIGHT } from '../world/blocks.js';
import { roadShape } from '../world/roads.js';

export const RIVER_FLOOR = -0.35;
const directions = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function createSurface(world, turnsOf = () => 0) {
  const shapes = new Map();
  let version = world.version;

  const waterAt = (x, y, z) => world.get(x, y, z)?.kind === 'water';

  function shapeAt(x, y, z) {
    if (version !== world.version) {
      shapes.clear();
      version = world.version;
    }
    // 文字より速い、数の鍵。街は -512〜511 に収まる。
    const key = ((x + 512) * 1024 + z + 512) * 64 + y;
    if (shapes.has(key)) return shapes.get(key);

    const block = world.get(x, y, z);
    if (!block || block.kind === 'water') {
      shapes.set(key, null);
      return null;
    }

    const { width = 1, depth = width, height = 1 } = BLOCKS[block.kind];
    const road = block.kind === 'road' ? roadShape(world, x, y, z) : null;
    const turns = road?.turns ?? (block.building ? turnsOf(block.building) : block.turns ?? 0);
    const rx = (turns % 2 ? depth : width) / 2;
    const rz = (turns % 2 ? width : depth) / 2;
    const bottom = y - 1;
    let rise = null;
    if (road?.shape === 'ramp') {
      const [dx, dz] = directions[road.turns];
      rise = { dx, dz, turning: (road.entries & 0b1010) !== 0 };
    }
    const top = bottom + (rise ? 1.2 : road ? 0.2 : height);
    const shape = { block, x0: x - rx, x1: x + rx, z0: z - rz, z1: z + rz, bottom, top, rise };
    shapes.set(key, shape);
    return shape;
  }

  function topAt(shape, x, z) {
    if (!shape.rise) return shape.top;
    const { dx, dz, turning } = shape.rise;
    const up = dx * (clamp(x, shape.x0, shape.x1) - shape.block.x)
      + dz * (clamp(z, shape.z0, shape.z1) - shape.block.z);
    return shape.bottom + (turning ? 0.2 + 2 * Math.max(0, up) : 0.7 + up);
  }

  function near({ x, y, z }, below = 0, above = 0, matters = () => true) {
    const nearby = [];
    const minY = Math.max(0, Math.floor(y - below));
    const maxY = Math.min(MAX_HEIGHT, y + above + 2);
    for (let bx = Math.ceil(x - 1.15); bx <= Math.floor(x + 1.15); bx++) {
      for (let bz = Math.ceil(z - 1.15); bz <= Math.floor(z + 1.15); bz++) {
        for (let by = minY; by <= maxY; by++) {
          const shape = shapeAt(bx, by, bz);
          if (shape && matters(shape.block)) nearby.push(shape);
        }
      }
    }
    return nearby;
  }

  function floorUnder(x, z, maxY) {
    let floor = waterAt(Math.round(x), 0, Math.round(z)) && RIVER_FLOOR <= maxY
      ? RIVER_FLOOR : -Infinity;
    for (const shape of near({ x, y: 0, z }, 0, Math.ceil(maxY))) {
      if (x < shape.x0 || x > shape.x1 || z < shape.z0 || z > shape.z1) continue;
      const top = topAt(shape, x, z);
      if (top <= maxY) floor = Math.max(floor, top);
    }
    return floor === -Infinity ? RIVER_FLOOR : floor;
  }

  function levels(x, z) {
    const column = [];
    const heights = waterAt(x, 0, z) ? [RIVER_FLOOR] : [];
    for (let y = 0; y <= MAX_HEIGHT; y++) {
      const shape = shapeAt(x, y, z);
      if (!shape) continue;
      const top = topAt(shape, x, z);
      column.push({ bottom: shape.bottom, top });
      heights.push(top);
    }
    return heights.filter(y => !column.some(({ bottom, top }) => bottom - y < 0.8 - 1e-7 && top > y));
  }

  return { waterAt, shapeAt, topAt, near, floorUnder, levels };
}
