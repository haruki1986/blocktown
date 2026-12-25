import { isComparison } from '../news/compare.js';
import { isEntry, NOTE_LIMIT } from '../notes/notebook.js';
import { QUIZ_KEY_PREFIX } from '../quiz/history.js';
import { PICK_MAX, PICK_SECONDS } from '../economy/dig.js';
import { FACTORY_SECONDS } from '../economy/factory.js';
import { createRecurringIssue, LOOKS } from '../town/residents.js';
import { createWeather, FORECAST_SECONDS, STORM_SECONDS, YEAR_SECONDS } from '../town/weather.js';
import { isKind } from '../world/blocks.js';
import { Buildings } from '../world/buildings.js';
import { NEW_BUILDING_KINDS } from '../world/structures.js';
import { WATER_RANGE } from '../world/water.js';
import { World } from '../world/world.js';

/** @typedef {{id: string, name: string, age: number, difficulty: 'easy'|'normal'|'hard', createdAt: number, lastPlayedAt: number, lastBackupAt: number|null, playCount?: number}} Profile */
/** @typedef {import('../town/residents.js').Town} Town */
/** @typedef {{version: 3, bounds: {x0: number, z0: number, x1: number, z1: number}, blocks: import('../world/world.js').Block[], buildings: import('../world/buildings.js').Building[], lastTurns: number} & Town} TownSave */

export const SAVE_VERSION = 3;
export const PROFILE_LIMIT = 6;
export const PROFILES_KEY = 'blocktown:profiles';
export const TOWN_KEY_PREFIX = 'blocktown:town:';
export const KEPT_KEY_PREFIX = 'blocktown:kept:';
export const OLD_TOWN_KEY_PREFIX = 'blocktown:oldtown:';
const difficulties = new Set(['easy', 'normal', 'hard']);
const legacyBuildingKinds = new Set(['house', 'tree', 'tower', 'shop', 'park']);
const buildingKinds = new Set([...legacyBuildingKinds, ...NEW_BUILDING_KINDS]);
// Keep these IDs in sync with economy/finds.json so saves can be read synchronously.
const findIds = new Set([
  'ammonite', 'trilobite', 'crystal', 'sharktooth', 'fern', 'pyrite',
  'fishfossil', 'amethyst', 'footprint', 'amber', 'garnet', 'dinobone',
]);
export const FIND_IDS = [...findIds];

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

function validCounts(counts, limit = Infinity) {
  return isRecord(counts) && Object.entries(counts).every(([id, n]) =>
    isId(id) && Number.isSafeInteger(n) && n >= 0 && n <= limit);
}

const nonNegative = value => Number.isFinite(value) && value >= 0;
const recurringIssues = new Set([null, 'trash', 'traffic', 'flood', 'sick', 'power']);

function copyNotebook(notebook) {
  if (!Array.isArray(notebook)) return [];
  return notebook.filter(isEntry).slice(-NOTE_LIMIT).map(entry => entry.type === 'reply' ? { ...entry } : ({
    ...entry, metrics: { ...entry.metrics }, fun: [...entry.fun], trouble: [...entry.trouble],
  }));
}

function copyNewsSeen(newsSeen) {
  return Array.isArray(newsSeen) ? newsSeen.filter(id => typeof id === 'string') : [];
}

function copyComparisons(comparisons) {
  if (!Array.isArray(comparisons)) return [];
  return comparisons.filter(isComparison).map(record => ({
    ...record, kinds: [...record.kinds], view: { ...record.view },
  }));
}

function copyLastSession(session) {
  return isRecord(session) && nonNegative(session.played) && typeof session.asked === 'boolean'
    ? { played: session.played, asked: session.asked }
    : null;
}

function validRecurringIssue(recur) {
  return isRecord(recur) && recurringIssues.has(recur.open) && nonNegative(recur.rest);
}

const weatherKinds = new Set(['sunny', 'cloudy', 'rain', 'snow', 'heavy', 'typhoon']);

function validStorm(storm, duration) {
  return storm === null || (isRecord(storm) && (storm.kind === 'heavy' || storm.kind === 'typhoon')
    && Number.isFinite(storm.left) && storm.left > 0 && storm.left <= duration);
}

function validWeather(weather) {
  return isRecord(weather) && nonNegative(weather.clock) && weather.clock <= YEAR_SECONDS - 1
    && weatherKinds.has(weather.today) && validStorm(weather.forecast, FORECAST_SECONDS)
    && validStorm(weather.storm, STORM_SECONDS)
    && Array.isArray(weather.flooded) && weather.flooded.every(isId)
    && (weather.lastFlooded === null || (Number.isSafeInteger(weather.lastFlooded) && weather.lastFlooded >= 0));
}

function copyWeather(weather) {
  return {
    ...weather,
    forecast: weather.forecast && { ...weather.forecast },
    storm: weather.storm && { ...weather.storm },
    flooded: [...weather.flooded],
  };
}

function validEconomy({ money, items, crafts, made, clock, growth = {}, harvested = 0, mealClock = 0, workCarry = {} }) {
  return Number.isSafeInteger(money) && money >= 0 && validCounts(items, 200) && validCounts(made)
    && nonNegative(clock) && nonNegative(harvested) && nonNegative(mealClock)
    && isRecord(growth) && Object.entries(growth).every(([id, seconds]) => isId(id) && nonNegative(seconds))
    && isRecord(workCarry) && Object.entries(workCarry).every(([id, amount]) => isId(id) && nonNegative(amount))
    && Array.isArray(crafts) && crafts.every(craft => isRecord(craft)
      && isId(craft.buildingId) && isId(craft.recipeId) && Number.isFinite(craft.left) && craft.left > 0)
    && new Set(crafts.map(craft => craft.buildingId)).size === crafts.length;
}

function validExploration({ pick = PICK_MAX, pickClock = 0, dug = 0, found = [], factoryClock = 0 }) {
  return Number.isInteger(pick) && pick >= 0 && pick <= PICK_MAX
    && nonNegative(pickClock) && pickClock < PICK_SECONDS
    && Number.isSafeInteger(dug) && dug >= 0
    && Array.isArray(found) && found.every(id => findIds.has(id)) && new Set(found).size === found.length
    && nonNegative(factoryClock) && factoryClock < FACTORY_SECONDS;
}

function validWorld(data) {
  if (!isRecord(data) || !validBounds(data.bounds)
    || !Array.isArray(data.blocks) || !Array.isArray(data.buildings) || !isTurns(data.lastTurns)) {
    return false;
  }

  const world = new World(data.bounds);
  const kinds = data.version === SAVE_VERSION ? buildingKinds : legacyBuildingKinds;
  const buildingIds = new Set();
  for (const building of data.buildings) {
    if (!isRecord(building) || typeof building.id !== 'string' || building.id.length === 0
      || buildingIds.has(building.id) || !kinds.has(building.kind) || !isTurns(building.turns)
      || !world.inBounds(building.x, building.y, building.z)) return false;
    buildingIds.add(building.id);
  }

  const cells = new Set();
  for (const block of data.blocks) {
    if (!isRecord(block) || !world.inBounds(block.x, block.y, block.z) || !isKind(block.kind)
      || (block.building !== undefined && !buildingIds.has(block.building))
      || (block.water !== undefined && (block.kind !== 'water' || !validWater(block.water)))) return false;
    const cell = `${block.x},${block.y},${block.z}`;
    if (cells.has(cell)) return false;
    cells.add(cell);
  }

  return true;
}

/** @param {unknown} data @returns {TownSave|null} */
export function migrate(data) {
  if (data?.version !== SAVE_VERSION || !validWorld(data) || !validTown(data)
    || !validEconomy(data) || !validExploration(data)
    || (data.recur !== undefined && !validRecurringIssue(data.recur))
    || (data.weather !== undefined && !validWeather(data.weather))
    || (data.broken !== undefined && (!Array.isArray(data.broken) || !data.broken.every(isId)))) return null;
  const houses = data.buildings.filter(building => building.kind === 'house');
  const houseIds = new Set(houses.map(house => house.id));
  const residents = data.residents.filter(resident => houseIds.has(resident.home));
  const residentIds = new Set(residents.map(resident => resident.id));
  const open = data.open.map(quest => residentIds.has(quest.residentId)
    ? quest
    : { ...quest, residentId: null });
  const buildingIds = new Set(data.buildings.map(building => building.id));
  const growth = Object.fromEntries(Object.entries(data.growth ?? {}).filter(([id]) => buildingIds.has(id)));
  const crafts = data.crafts.filter(craft => buildingIds.has(craft.buildingId));
  return {
    ...data, residents, open, crafts, growth, harvested: data.harvested ?? 0, mealClock: data.mealClock ?? 0,
    pick: data.pick ?? PICK_MAX, pickClock: data.pickClock ?? 0, dug: data.dug ?? 0,
    found: [...(data.found ?? [])], factoryClock: data.factoryClock ?? 0,
    recur: data.recur === undefined ? createRecurringIssue() : { ...data.recur },
    weather: data.weather === undefined ? createWeather() : copyWeather(data.weather),
    broken: [...(data.broken ?? [])],
    newsSeen: copyNewsSeen(data.newsSeen),
    comparisons: copyComparisons(data.comparisons),
    notebook: copyNotebook(data.notebook),
    lastSession: copyLastSession(data.lastSession),
    workCarry: Object.fromEntries(Object.entries(data.workCarry ?? {}).filter(([id]) => buildingIds.has(id))),
  };
}

/** @internal */
export function readTown(data) {
  if (Number.isInteger(data?.version) && data.version > SAVE_VERSION) {
    return { ok: false, reason: 'newer' };
  }
  if ((data?.version === 1 || data?.version === 2) && validWorld(data)
    && (data.version === 1 || validTown(data))) return { ok: false, reason: 'old', old: data };
  const town = migrate(data);
  return town ? { ok: true, town } : { ok: false, reason: 'broken' };
}

export function readKept(text, id) {
  if (text === null) return { ok: false, reason: 'missing' };
  try {
    const kept = JSON.parse(text);
    if (isProfile(kept?.profile) && kept.profile.id === id && typeof kept.town === 'string'
      && (kept.quiz === null || typeof kept.quiz === 'string')) {
      const result = readTown(JSON.parse(kept.town));
      if (result.ok) return { ...result, kept };
    }
  } catch {
    return { ok: false, reason: 'broken' };
  }
  return { ok: false, reason: 'broken' };
}

function copyBlock(block) {
  return block.water ? { ...block, water: { ...block.water } } : { ...block };
}

/** @param {Town} town @returns {Town} */
function copyTown({
  level, cleared, open, residents, nextResidentId, river, guideShown, money, items, crafts, made, clock,
  growth = {}, harvested = 0, mealClock = 0, pick = PICK_MAX, pickClock = 0, dug = 0, found = [], factoryClock = 0,
  recur = createRecurringIssue(), weather = createWeather(), broken = [], workCarry = {}, notebook, lastSession, newsSeen, comparisons,
}) {
  return {
    level,
    cleared: [...cleared],
    open: open.map(quest => ({ ...quest })),
    residents: residents.map(resident => ({ ...resident, look: { ...resident.look } })),
    nextResidentId,
    river: river && { ...river },
    guideShown,
    money,
    items: { ...items },
    crafts: crafts.map(craft => ({ ...craft })),
    made: { ...made },
    clock,
    growth: { ...growth },
    harvested,
    mealClock,
    pick,
    pickClock,
    dug,
    found: [...found],
    factoryClock,
    recur: { ...recur },
    weather: copyWeather(weather),
    broken: [...broken],
    workCarry: { ...workCarry },
    newsSeen: copyNewsSeen(newsSeen),
    comparisons: copyComparisons(comparisons),
    notebook: copyNotebook(notebook),
    lastSession: copyLastSession(lastSession),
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

/** 前は、川に置いた道が川底にできた。岸と同じ高さの橋に直し、下に川を戻す。 */
function raiseSunkenRoads(world) {
  for (const { x, y, z, kind } of world.all()) {
    if (y !== 0 || kind !== 'road') continue;
    const above = world.get(x, 1, z);
    if (above && above.kind !== 'water') continue;
    world.set({ x, y: 0, z, kind: 'water', water: { level: WATER_RANGE + 1, source: true } });
    world.set({ x, y: 1, z, kind: 'road' });
  }
}

/** @param {TownSave} save */
export function fromTownSave(save) {
  const world = new World(save.bounds);
  for (const block of save.blocks) world.set(copyBlock(block));
  raiseSunkenRoads(world);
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

  forgetProfile(id) {
    this.#profiles = this.#profiles.filter(profile => profile.id !== id);
  }

  reloadProfiles(id) {
    if (!this.#profilesInMemory) return;
    const remembered = this.#profiles;
    this.#profilesInMemory = false;
    const saved = this.listProfiles();
    if (this.#profilesInMemory) return;
    for (const profile of remembered) {
      if (profile.id === id) continue;
      const index = this.#profiles.findIndex(player => player.id === profile.id);
      if (index < 0) this.#profiles.push(profile);
      else this.#profiles[index] = profile;
    }
    this.#profilesInMemory = JSON.stringify(this.#profiles) !== JSON.stringify(saved);
  }

  /** @returns {Profile} */
  createProfile({ name, age, difficulty }) {
    const profiles = this.listProfiles();
    if (profiles.length >= PROFILE_LIMIT) throw new RangeError(`Only ${PROFILE_LIMIT} profiles are allowed`);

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
    for (const prefix of [TOWN_KEY_PREFIX, QUIZ_KEY_PREFIX, OLD_TOWN_KEY_PREFIX, KEPT_KEY_PREFIX]) {
      try {
        this.#storage.removeItem(prefix + id);
      } catch {
        // Attempt to remove each item even if one removal fails.
      }
    }
  }

  keepOldTown(id, data) {
    try {
      // 写しは1つだけ。すでにあれば、子ども自身の前の街を守るために上書きしない
      if (this.#storage.getItem(OLD_TOWN_KEY_PREFIX + id) != null) return true;
      this.#storage.setItem(OLD_TOWN_KEY_PREFIX + id, JSON.stringify(data));
      return true;
    } catch {
      return false;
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

  loadKept(id) {
    try {
      return readKept(this.#storage?.getItem(KEPT_KEY_PREFIX + id) ?? null, id);
    } catch {
      return { ok: false, reason: 'broken' };
    }
  }

  /** @param {string} id @param {TownSave} town */
  saveTown(id, town) {
    try {
      this.#storage.setItem(TOWN_KEY_PREFIX + id, JSON.stringify(town));
      return { ok: true };
    } catch (error) {
      return error?.name === 'QuotaExceededError' ? { ok: false, quotaExceeded: true } : { ok: false };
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
