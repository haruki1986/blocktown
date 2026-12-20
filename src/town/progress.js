import { pay } from '../economy/inventory.js';
import { WATER_RANGE } from '../world/water.js';
import { evaluate } from './conditions.js';

export const LEVELS = {
  1: { need: 2, unlock: ['sawmill'] },
  2: { need: 3, unlock: ['quarry', 'claypit', 'kiln', 'shop'] },
  3: { need: 3, unlock: ['sandpit', 'workbench', 'park'], expand: 4 },
  4: { need: 3, unlock: ['tower', 'school'] },
  5: { need: 4 },
};

export function unlockedTools(level) {
  const tools = new Set(['grass', 'road', 'water', 'house', 'tree', 'erase']);
  for (const [number, settings] of Object.entries(LEVELS)) {
    if (Number(number) > level) break;
    for (const tool of settings.unlock ?? []) tools.add(tool);
  }
  return tools;
}

export function refill(town, quests, rand = Math.random) {
  const settings = LEVELS[town.level];
  if (!settings) return;
  const limit = settings.need + 1;
  const tools = unlockedTools(town.level);
  const eligible = quests.filter(({ id, level, condition }) =>
    level === town.level && !town.cleared.includes(id)
    && (condition.target === undefined || tools.has(condition.target)));
  const required = eligible.find(quest => quest.required === true);
  if (required) {
    const index = town.open.findIndex(entry => entry.questId === required.id);
    if (index > 0) {
      const [entry] = town.open.splice(index, 1);
      town.open.unshift(entry);
    } else if (index === -1) {
      if (town.open.length >= limit) town.open.splice(limit - 1);
      town.open.unshift({ questId: required.id, residentId: null });
    }
  }

  const assigned = new Set(town.open.map(entry => entry.residentId));
  const available = town.residents.filter(resident => !assigned.has(resident.id));
  function assignResident() {
    if (available.length === 0) return null;
    return available.splice(Math.floor(rand() * available.length), 1)[0].id;
  }

  for (const entry of town.open) {
    if (entry.residentId === null) entry.residentId = assignResident();
  }

  const excluded = new Set(town.open.map(entry => entry.questId));
  for (const quest of eligible) {
    if (town.open.length >= limit) break;
    if (excluded.has(quest.id)) continue;
    town.open.push({ questId: quest.id, residentId: assignResident() });
    excluded.add(quest.id);
  }
}

function evaluateQuest(entry, quest, town, ctx) {
  const resident = town.residents.find(person => person.id === entry.residentId) ?? null;
  return evaluate(quest.condition, { ...ctx, town, resident });
}

export function questStates(town, quests, ctx) {
  const byId = new Map(quests.map(quest => [quest.id, quest]));
  const states = [];
  for (const entry of town.open) {
    const quest = byId.get(entry.questId);
    if (quest) states.push({ ...entry, ...evaluateQuest(entry, quest, town, ctx) });
  }
  return states;
}

export function claim(town, quests, questId, ctx, rand = Math.random) {
  const settings = LEVELS[town.level];
  if (!settings || town.cleared.includes(questId)) return [];

  const entry = town.open.find(item => item.questId === questId);
  const quest = quests.find(item => item.id === questId && item.level === town.level);
  if (!entry || !quest) return [];
  const { type, item, n, deliver } = quest.condition;
  const cached = ctx.questState;
  const changesOutsideWorld = type === 'have' || type === 'made' || type === 'working';
  const done = !changesOutsideWorld && cached && cached.version === ctx.world.version
    && cached.questId === questId && cached.residentId === entry.residentId
    ? cached.done : evaluateQuest(entry, quest, town, ctx).done;
  if (!done) return [];
  if (type === 'have' && deliver === true && !pay(town, { [item]: n })) return [];

  const events = [{ type: 'claimed', questId }];
  town.cleared.push(questId);
  town.open = town.open.filter(item => item.questId !== questId);

  const cleared = new Set(town.cleared);
  const currentQuests = quests.filter(item => item.level === town.level);
  const completed = currentQuests.filter(item => cleared.has(item.id)).length;
  const requiredDone = currentQuests.every(item => item.required !== true || cleared.has(item.id));
  if (completed >= settings.need && requiredDone) {
    town.level++;
    town.open = [];
    const { unlock = [], expand = 0 } = LEVELS[town.level] ?? {};
    events.push({ type: 'levelUp', level: town.level, unlock: [...unlock], expand });
  }
  refill(town, quests, rand);
  return events;
}

export function itemLevel(item, buildings, recipes) {
  const levels = new Map();
  const levelOf = id => levels.get(id) ?? Infinity;
  const materialsLevel = materials => Math.max(1, ...Object.keys(materials ?? {})
    .filter(id => id !== 'money').map(levelOf));
  const buildingLevel = building => building
    ? Math.max(building.level, materialsLevel(building.cost)) : Infinity;

  let changed;
  function recordOutputs(outputs, level) {
    for (const [id, quantity] of Object.entries(outputs ?? {})) {
      if (quantity > 0 && level < levelOf(id)) {
        levels.set(id, level);
        changed = true;
      }
    }
  }

  // Repeat until earlier sources stop lowering levels, regardless of recipe order.
  do {
    changed = false;
    for (const building of Object.values(buildings)) {
      recordOutputs(building.produce, buildingLevel(building));
    }
    for (const recipe of recipes) {
      const level = Math.max(buildingLevel(buildings[recipe.station]), materialsLevel(recipe.in));
      recordOutputs(recipe.out, level);
    }
  } while (changed);
  return levelOf(item);
}

export function expandTown(world, river, n) {
  const { z0, z1 } = world.bounds;
  world.expand(n);
  if (!river || n === 0) return;

  for (let z = world.bounds.z0; z <= world.bounds.z1; z++) {
    if (z >= z0 && z <= z1) continue;
    for (let x = river.x0; x <= river.x1; x++) {
      world.set({ x, y: 0, z, kind: 'water', water: { level: WATER_RANGE + 1, source: true } });
    }
  }
}
