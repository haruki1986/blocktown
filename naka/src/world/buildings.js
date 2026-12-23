import { footprint, structureBlocks } from './structures.js';

function footprintBounds(building) {
  const cells = footprint(building);
  const xs = cells.map(cell => cell.x);
  const zs = cells.map(cell => cell.z);
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

/**
 * @typedef {object} Building
 * @property {string} id
 * @property {import('./structures.js').BuildingKind} kind
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} turns
 */

export class Buildings {
  /** @type {Map<string, Building>} */
  #buildings = new Map();
  #nextId = 1;
  #world;

  constructor(world) {
    this.#world = world;
  }

  list() {
    return [...this.#buildings.values()];
  }

  canPlace(kind, x, y, z, turns) {
    return this.#canPlace(structureBlocks(kind, x, y, z, turns));
  }

  place(kind, x, y, z, turns) {
    const id = 'b' + this.#nextId;
    const blocks = structureBlocks(kind, x, y, z, turns, { id });
    if (!this.#canPlace(blocks)) return null;

    this.#nextId++;
    const building = { id, kind, x, y, z, turns };
    this.#putBlocks(id, blocks);
    this.#buildings.set(id, building);
    return building;
  }

  turn(id, problemOf = () => null) {
    const building = this.#buildings.get(id);
    if (!building) return null;

    const { kind, x, y, z, turns } = building;
    const before = { kind, x, y, z, turns };
    const current = footprintBounds(before);
    const order = turns % 2 === 0 ? 1 : -1;
    let problem = null;
    for (let step = 1; step <= 3; step++) {
      const nextTurns = (turns + step) % 4;
      const next = footprintBounds({ kind, x: 0, y, z: 0, turns: nextTurns });
      const left = current.x0 - next.x0;
      const right = current.x1 - next.x1;
      const front = current.z0 - next.z0;
      const back = current.z1 - next.z1;
      const candidates = [];
      for (let x = Math.min(left, right); x <= Math.max(left, right); x++) {
        for (let z = Math.min(front, back); z <= Math.max(front, back); z++) {
          const distance = (2 * x - left - right) ** 2 + (2 * z - front - back) ** 2;
          candidates.push({ x, z, distance });
        }
      }
      candidates.sort((a, b) => a.distance - b.distance || order * (a.x - b.x || a.z - b.z));
      for (const { x, z } of candidates) {
        const blocks = structureBlocks(kind, x, y, z, nextTurns, { id });
        if (!this.#canPlace(blocks, id)) continue;
        const after = { kind, x, y, z, turns: nextTurns };
        const reason = problemOf({ id, ...after });
        if (reason !== null) {
          problem ??= reason;
          continue;
        }

        this.#removeBlocks(building, blocks);
        this.#putBlocks(id, blocks);
        Object.assign(building, after);
        return { before, after };
      }
    }
    return { problem: problem ?? 'まわりに ものが あって まわせないよ' };
  }

  remove(id) {
    const building = this.#buildings.get(id);
    if (!building) return false;

    this.#removeBlocks(building);
    return this.#buildings.delete(id);
  }

  at(x, y, z) {
    return this.#buildings.get(this.#world.get(x, y, z)?.building);
  }

  /** Registers the building records for an already restored world. */
  load(list) {
    this.#buildings.clear();
    this.#nextId = 1;
    for (const building of list) {
      this.#buildings.set(building.id, { ...building });
      if (/^b\d+$/.test(building.id)) {
        this.#nextId = Math.max(this.#nextId, Number(building.id.slice(1)) + 1);
      }
    }
  }

  #canPlace(blocks, id) {
    return blocks.every(({ x, y, z }) => {
      if (!this.#world.inBounds(x, y, z)) return false;
      const existing = this.#world.get(x, y, z);
      if (id !== undefined && existing?.building === id) return true;
      return (!existing || existing.kind === 'water') && this.#world.get(x, y - 1, z)?.kind !== 'road';
    });
  }

  #putBlocks(id, blocks) {
    for (const block of blocks) this.#world.set({ ...block, building: id });
  }

  #removeBlocks({ id, kind, x, y, z, turns }, kept = []) {
    const blocks = structureBlocks(kind, x, y, z, turns);
    // 1マスずつ決めると、外す順番で水が地面に変わるので、先に全体で決める。
    const wet = y === 0 && (blocks.some(block => block.y === 0 && this.#world.besideWater(block.x, block.z))
      || kept.some(block => this.#world.get(block.x, block.y, block.z)?.kind === 'water'));
    for (const block of blocks) {
      if (this.#world.get(block.x, block.y, block.z)?.building !== id) continue;
      if (kept.some(({ x, y, z }) => x === block.x && y === block.y && z === block.z)) continue;
      if (block.y === 0) this.#world.eraseFloor(block.x, block.z, wet);
      else this.#world.remove(block.x, block.y, block.z);
    }
  }
}
