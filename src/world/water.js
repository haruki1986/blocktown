import { BLOCKS } from './blocks.js';

export const WATER_RANGE = 6;
export const WATER_BUDGET = 96;
export const WATER_INTERVAL_MS = 250;

const sourceLevel = WATER_RANGE + 1;
const drainLimit = 8;
const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const cellKey = (x, y, z) => `${x},${y},${z}`;

export class WaterSim {
  #world;
  #job;

  constructor(world) {
    this.#world = world;
    this.wake();
  }

  get busy() {
    return this.#job !== undefined;
  }

  wake() {
    const frontier = [];
    const reached = new Map();
    const oldFlow = [];
    for (const block of this.#world.all()) {
      if (block.kind !== 'water') continue;
      if (block.water?.source === false) {
        oldFlow.push(block);
      } else {
        frontier.push(block);
        reached.set(cellKey(block.x, block.y, block.z), sourceLevel);
      }
    }

    this.#job = frontier.length || oldFlow.length
      ? { frontier, reached, oldFlow, cursor: 0, waveEnd: frontier.length, drainCursor: 0 }
      : undefined;
  }

  /** @returns {{changed: import('./world.js').Block[]}} */
  step() {
    const job = this.#job;
    if (!job) return { changed: [] };

    const changed = new Map();
    if (job.cursor < job.waveEnd) {
      let remaining = WATER_BUDGET;
      // Reserve room for the current cell, the cell below it and four neighbors.
      while (remaining >= 2 + directions.length && job.cursor < job.waveEnd) {
        const block = job.frontier[job.cursor++];
        remaining -= this.#advance(job, block, changed);
      }
      // Water added in this wave can only spread in the next wave.
      if (job.cursor === job.waveEnd) job.waveEnd = job.frontier.length;
    } else {
      // Trace from all surviving sources before removing disconnected water.
      for (let checked = 0; checked < WATER_BUDGET && changed.size < drainLimit
        && job.drainCursor < job.oldFlow.length; checked++) {
        const { x, y, z } = job.oldFlow[job.drainCursor++];
        const key = cellKey(x, y, z);
        if (job.reached.has(key)) continue;
        const removed = this.#world.remove(x, y, z);
        if (removed) changed.set(key, removed);
      }
    }

    if (job.cursor === job.frontier.length && job.drainCursor === job.oldFlow.length) {
      this.#job = undefined;
    }
    return { changed: [...changed.values()] };
  }

  #advance(job, block, changed) {
    const { x, y, z } = block;
    const key = cellKey(x, y, z);
    const source = block.water?.source !== false;
    const level = source ? sourceLevel : block.water.level;
    if (level < job.reached.get(key)) return 1;

    if (source && (block.water?.level !== sourceLevel || block.water?.source !== true)) {
      const normalized = { ...block, water: { level: sourceLevel, source: true } };
      this.#world.set(normalized);
      changed.set(key, normalized);
    }

    if (y > 0) {
      const below = this.#world.get(x, y - 1, z);
      const reachedBelow = job.reached.get(cellKey(x, y - 1, z));
      // Keep tracing a waterfall through its own falling water after wake().
      if (!below || (below.kind === 'water' && below.water?.source === false
        && (reachedBelow === undefined || reachedBelow === sourceLevel))) {
        this.#flowInto(job, x, y - 1, z, sourceLevel, below, changed);
        return 2;
      }
    }

    if (level === 1) return 2;
    for (const [dx, dz] of directions) {
      const nextX = x + dx;
      const nextZ = z + dz;
      if (!this.#world.inBounds(nextX, y, nextZ)) continue;
      const target = this.#world.get(nextX, y, nextZ);
      this.#flowInto(job, nextX, y, nextZ, level - 1, target, changed);
    }
    return 2 + directions.length;
  }

  #flowInto(job, x, y, z, level, target, changed) {
    if (target && BLOCKS[target.kind].solid) return;
    const key = cellKey(x, y, z);
    if ((job.reached.get(key) ?? 0) >= level) return;

    const block = { x, y, z, kind: 'water', water: { level, source: false } };
    job.reached.set(key, level);
    if (target?.water?.level !== level) {
      this.#world.set(block);
      changed.set(key, block);
    }
    job.frontier.push(block);
  }
}
