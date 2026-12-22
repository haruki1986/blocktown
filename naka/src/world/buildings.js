import { structureBlocks } from './structures.js';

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

  rotate(id) {
    const building = this.#buildings.get(id);
    if (!building) return false;

    const { kind, x, y, z, turns } = building;
    const nextTurns = (turns + 1) % 4;
    const blocks = structureBlocks(kind, x, y, z, nextTurns, { id });
    if (!this.#canPlace(blocks, id)) return false;

    this.#removeBlocks(building);
    this.#putBlocks(id, blocks);
    building.turns = nextTurns;
    return true;
  }

  remove(id) {
    const building = this.#buildings.get(id);
    if (!building) return false;

    this.#removeBlocks(building, true);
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

  #removeBlocks({ id, kind, x, y, z, turns }, restoreFloor = false) {
    for (const block of structureBlocks(kind, x, y, z, turns)) {
      if (this.#world.get(block.x, block.y, block.z)?.building !== id) continue;
      if (restoreFloor && block.y === 0) this.#world.eraseFloor(block.x, block.z);
      else this.#world.remove(block.x, block.y, block.z);
    }
  }
}
