import { BLOCKS, MAX_HEIGHT, isKind } from './blocks.js';
import { WATER_RANGE } from './water.js';

/**
 * @typedef {object} Block
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {string} kind
 * @property {string} [building]
 * @property {{level: number, source: boolean}} [water]
 */

const key = (x, y, z) => `${x},${y},${z}`;
const floorNeighbors = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export class World {
  /** @type {Map<string, Block>} */
  #blocks = new Map();
  version = 0;

  constructor(bounds) {
    this.bounds = { ...bounds };
  }

  inBounds(x, y, z) {
    const { x0, z0, x1, z1 } = this.bounds;
    return Number.isInteger(x) && x >= x0 && x <= x1
      && Number.isInteger(y) && y >= 0 && y <= MAX_HEIGHT
      && Number.isInteger(z) && z >= z0 && z <= z1;
  }

  get(x, y, z) {
    return this.#blocks.get(key(x, y, z));
  }

  /** @param {Block} block */
  set(block) {
    const { x, y, z, kind } = block;
    if (!this.inBounds(x, y, z)) {
      throw new RangeError(`Block is outside the world: ${key(x, y, z)}`);
    }
    if (!isKind(kind)) {
      throw new TypeError(`Unknown block kind: ${kind}`);
    }
    this.#blocks.set(key(x, y, z), block);
    this.version++;
  }

  remove(x, y, z) {
    const cell = key(x, y, z);
    const block = this.#blocks.get(cell);
    if (this.#blocks.delete(cell)) {
      this.version++;
    }
    return block;
  }

  besideWater(x, z) {
    return floorNeighbors.some(([dx, dz]) => this.get(x + dx, 0, z + dz)?.kind === 'water');
  }

  eraseFloor(x, z, wet = this.besideWater(x, z)) {
    const block = this.get(x, 0, z);
    if (!block || block.kind === 'ground' || block.kind === 'water') return;
    this.set(wet
      ? { x, y: 0, z, kind: 'water', water: { level: WATER_RANGE + 1, source: true } }
      : { x, y: 0, z, kind: 'ground' });
    return block;
  }

  all() {
    return [...this.#blocks.values()];
  }

  topY(x, z) {
    for (let y = MAX_HEIGHT; y >= 0; y--) {
      const block = this.get(x, y, z);
      if (block && BLOCKS[block.kind].solid) {
        return y;
      }
    }
    return -1;
  }

  expand(n) {
    if (!Number.isSafeInteger(n) || n < 0) {
      throw new RangeError('Expansion must be a non-negative integer');
    }
    if (n === 0) return;

    const { x0, z0, x1, z1 } = this.bounds;
    for (let z = z0 - n; z <= z1 + n; z++) {
      for (let x = x0 - n; x <= x1 + n; x++) {
        if (x >= x0 && x <= x1 && z >= z0 && z <= z1) continue;
        this.#blocks.set(key(x, 0, z), { x, y: 0, z, kind: 'ground' });
      }
    }
    this.bounds = { x0: x0 - n, z0: z0 - n, x1: x1 + n, z1: z1 + n };
    this.version++;
  }
}
