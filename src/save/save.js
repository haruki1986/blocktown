import { QUIZ_KEY_PREFIX } from '../quiz/history.js';
import { createTown, LOOKS, moveIn } from '../town/residents.js';
import { isKind } from '../world/blocks.js';
import { Buildings } from '../world/buildings.js';
import { WATER_RANGE } from '../world/water.js';
import { World } from '../world/world.js';

/** @typedef {{id: string, name: string, age: number, difficulty: 'easy'|'normal'|'hard', createdAt: number, lastPlayedAt: number, lastBackupAt: number|null, playCount?: number}} Profile */
/** @typedef {import('../town/residents.js').Town} Town */
/** @typedef {{version: 2, bounds: {x0: number, z0: number, x1: number, z1: number}, blocks: import('../world/world.js').Block[], buildings: import('../world/buildings.js').Building[], lastTurns: number} & Town} TownSave */

export const SAVE_VERSION = 2;
const PROFILES_KEY = 'blocktown:profiles';
const TOWN_KEY_PREFIX = 'blocktown:town:';
const PROFILE_LIMIT = 3;
const difficulties = new Set(['easy', 'normal', 'hard']);
const buildingKinds = new Set(['house', 'tree', 'tower', 'shop', 'park']);

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isTurns(value) {
  return Number.isInteger(value) && value >= 0 && value <= 3;
}

/** @internal */
export function isProfile(value) {
  return isRecord(value) && typeof value.id === 'string' && value.id.length > 0
    && typeof value.name === 'string' && Number.isFinite(value.age)
    && difficulties.has(value.difficulty) && Number.isFinite(value.createdAt)
    && Number.isFinite(value.lastPlayedAt)
    && (value.lastBackupAt === null || Number.isFinite(value.lastBackupAt))
    && (value.playCount === undefined || (Number.isSafeInteger(value.playCount) && value.playCount >= 0));
}

/** @param {number} age */
export function recommendedDifficulty(age) {
  if (age < 9) return 'easy';
  if (age < 11) return 'normal';
  return 'hard';
}

function validBounds(bounds) {
  return isRecord(bounds) && [bounds.x0, bounds.x1, bounds.z0, bounds.z1].every(Number.isSafeInteger)
    && bounds.x0 <= bounds.x1 && bounds.z0 <= bounds.z1;
}

function validWater(water) {
  return isRecord(water) && Number.isInteger(water.level) && water.level >= 1
    && water.level <= WATER_RANGE + 1 && typeof water.source === 'boolean';
}

function isId(value) {
  return typeof value === 'string' && value.length > 0;
}

function validResident(resident) {
  if (!isRecord(resident) || !isId(resident.id) || !isId(resident.name) || !isId(resident.home)
    || !isRecord(resident.look)) return false;
  const { shirt, hair } = resident.look;
  return Number.isInteger(shirt) && shirt >= 0 && shirt < LOOKS.shirt
    && Number.isInteger(hair) && hair >= 0 && hair < LOOKS.hair;
}

function validTown({ level, cleared, open, residents, nextResidentId, river, guideShown, bounds }) {
  return Number.isSafeInteger(level) && level >= 1
    && Array.isArray(cleared) && cleared.every(isId)
    && Array.isArray(open) && open.every(quest => isRecord(quest) && isId(quest.questId)
      && (quest.residentId === null || isId(quest.residentId)))
    && Array.isArray(residents) && residents.every(validResident)
    && new Set(residents.map(resident => resident.id)).size === residents.length
    && Number.isSafeInteger(nextResidentId) && nextResidentId >= 1
    && (river === null || (isRecord(river) && Number.isSafeInteger(river.x0)
      && Number.isSafeInteger(river.x1) && bounds.x0 <= river.x0
      && river.x0 <= river.x1 && river.x1 <= bounds.x1))
    && typeof guideShown === 'boolean';
}

function inferRiver(blocks) {
  let x0 = Infinity;
  let x1 = -Infinity;
  for (const { x, y, kind, water } of blocks) {
    if (y !== 0 || kind === 'ground' || (kind === 'water' && !water?.source)) continue;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
  }
  return x0 <= x1 ? { x0, x1 } : null;
}

/** @param {unknown} data @returns {TownSave|null} */
export function migrate(data) {
  if (!isRecord(data) || (data.version !== 1 && data.version !== SAVE_VERSION) || !validBounds(data.bounds)
    || !Array.isArray(data.blocks) || !Array.isArray(data.buildings) || !isTurns(data.lastTurns)) {
    return null;
  }

  const world = new World(data.bounds);
  const buildingIds = new Set();
  for (const building of data.buildings) {
    if (!isRecord(building) || typeof building.id !== 'string' || building.id.length === 0
      || buildingIds.has(building.id) || !buildingKinds.has(building.kind) || !isTurns(building.turns)
      || !world.inBounds(building.x, building.y, building.z)) return null;
    buildingIds.add(building.id);
  }

  const cells = new Set();
  for (const block of data.blocks) {
    if (!isRecord(block) || !world.inBounds(block.x, block.y, block.z) || !isKind(block.kind)
      || (block.building !== undefined && !buildingIds.has(block.building))
      || (block.water !== undefined && (block.kind !== 'water' || !validWater(block.water)))) return null;
    const cell = `${block.x},${block.y},${block.z}`;
    if (cells.has(cell)) return null;
    cells.add(cell);
  }

  const houses = data.buildings.filter(building => building.kind === 'house');
  if (data.version === 1) {
    const town = createTown(inferRiver(data.blocks));
    for (const house of houses) moveIn(town, house);
    return { ...data, ...town, version: SAVE_VERSION };
  }
  if (!validTown(data)) return null;

  const houseIds = new Set(houses.map(house => house.id));
  const residents = data.residents.filter(resident => houseIds.has(resident.home));
  const residentIds = new Set(residents.map(resident => resident.id));
  const open = data.open.map(quest => residentIds.has(quest.residentId)
    ? quest
    : { ...quest, residentId: null });
  return { ...data, residents, open };
}

/** @internal */
export function readTown(data) {
  if (Number.isInteger(data?.version) && data.version > SAVE_VERSION) {
    return { ok: false, reason: 'newer' };
  }
  const town = migrate(data);
  return town ? { ok: true, town } : { ok: false, reason: 'broken' };
}

function copyBlock(block) {
  return block.water ? { ...block, water: { ...block.water } } : { ...block };
}

/** @param {Town} town @returns {Town} */
function copyTown({ level, cleared, open, residents, nextResidentId, river, guideShown }) {
  return {
    level,
    cleared: [...cleared],
    open: open.map(quest => ({ ...quest })),
    residents: residents.map(resident => ({ ...resident, look: { ...resident.look } })),
    nextResidentId,
    river: river && { ...river },
    guideShown,
  };
}

/** @param {World} world @param {Buildings} buildings @param {number} lastTurns @param {Town} town @returns {TownSave} */
export function toTownSave(world, buildings, lastTurns, town) {
  return {
    version: SAVE_VERSION,
    bounds: { ...world.bounds },
    blocks: world.all().map(copyBlock),
    buildings: buildings.list().map(building => ({ ...building })),
    lastTurns,
    ...copyTown(town),
  };
}

/** @param {TownSave} save */
export function fromTownSave(save) {
  const world = new World(save.bounds);
  for (const block of save.blocks) world.set(copyBlock(block));
  const buildings = new Buildings(world);
  buildings.load(save.buildings);
  return { world, buildings, lastTurns: save.lastTurns, town: copyTown(save) };
}

export class SaveStore {
  #storage;
  #profiles = [];
  #profilesInMemory = false;

  constructor(storage) {
    this.#storage = storage;
  }

  available() {
    const key = 'blocktown:probe';
    try {
      this.#storage.setItem(key, '1');
      const readable = this.#storage.getItem(key) === '1';
      this.#storage.removeItem(key);
      return readable;
    } catch {
      return false;
    }
  }

  /** @returns {Profile[]} */
  listProfiles() {
    if (!this.#profilesInMemory) {
      try {
        const profiles = JSON.parse(this.#storage.getItem(PROFILES_KEY) ?? '[]');
        this.#profiles = Array.isArray(profiles) ? profiles.filter(isProfile) : [];
      } catch {
        // An unreadable list must never be overwritten by this session.
        this.#profilesInMemory = true;
      }
    }
    return this.#profiles.map(profile => ({ ...profile }));
  }

  /** @returns {Profile} */
  createProfile({ name, age, difficulty }) {
    const profiles = this.listProfiles();
    if (profiles.length >= PROFILE_LIMIT) throw new RangeError('Only three profiles are allowed');

    const now = Date.now();
    const random = globalThis.crypto.getRandomValues(new Uint32Array(2));
    const id = `${now.toString(36)}-${random[0].toString(36)}-${random[1].toString(36)}`;
    const profile = { id, name, age, difficulty, createdAt: now, lastPlayedAt: now, lastBackupAt: null };
    this.#writeProfiles([...profiles, profile]);
    return profile;
  }

  /** @param {Profile} profile */
  updateProfile(profile) {
    const profiles = this.listProfiles();
    const index = profiles.findIndex(current => current.id === profile.id);
    if (index === -1) return;
    profiles[index] = { ...profile };
    this.#writeProfiles(profiles);
  }

  deleteProfile(id) {
    const profiles = this.listProfiles().filter(profile => profile.id !== id);
    if (!this.#writeProfiles(profiles)) return;
    for (const prefix of [TOWN_KEY_PREFIX, QUIZ_KEY_PREFIX]) {
      try {
        this.#storage.removeItem(prefix + id);
      } catch {
        // Attempt to remove each item even if one removal fails.
      }
    }
  }

  loadTown(id) {
    try {
      const text = this.#storage.getItem(TOWN_KEY_PREFIX + id);
      if (text == null) return { ok: false, reason: 'missing' };
      return readTown(JSON.parse(text));
    } catch {
      return { ok: false, reason: 'broken' };
    }
  }

  /** @param {string} id @param {TownSave} town */
  saveTown(id, town) {
    try {
      this.#storage.setItem(TOWN_KEY_PREFIX + id, JSON.stringify(town));
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  #writeProfiles(profiles) {
    this.#profiles = profiles.map(profile => ({ ...profile }));
    if (this.#profilesInMemory) return false;
    try {
      this.#storage.setItem(PROFILES_KEY, JSON.stringify(profiles));
      return true;
    } catch {
      // Allow a session to start even when profiles cannot be persisted.
      this.#profilesInMemory = true;
      return false;
    }
  }
}
