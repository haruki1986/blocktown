import { pay } from '../economy/inventory.js';
import { WATER_RANGE } from '../world/water.js';
import { evaluate } from './conditions.js';

export const LEVELS = {
  1: { need: 2, unlock: ['sawmill'] },
  2: { need: 3, unlock: ['quarry', 'claypit', 'kiln', 'shop'] },
  3: { need: 3, unlock: ['sandpit', 'workbench', 'park'], expand: 4 },
  4: { need: 3, unlock: ['tower', 'school'] },
  5: { need: 4 },
  6: { need: 4, unlock: ['farm', 'fishport'] },
  7: { need: 4, unlock: ['ranch'] },
  8: { need: 5, unlock: ['orchard', 'apiary', 'flower'], expand: 4, sea: true },
  9: { need: 4, unlock: ['dig'] },
  10: { need: 4, unlock: ['mine'] },
  11: { need: 5, unlock: ['brickworks', 'glassworks', 'bakery'] },
  12: { need: 5, unlock: ['saltpan'], expand: 4, hill: true },
  13: { need: 4, unlock: ['gomibako', 'collection', 'recycle'] },
  14: { need: 4, unlock: ['busstop', 'signal'] },
  15: { need: 4, unlock: ['levee', 'pond'] },
  16: { need: 4, unlock: ['hospital', 'purifier'] },
  17: { need: 4, unlock: ['thermal', 'solar', 'windmill'] },
};

export function unlockedTools(level) {
  const tools = new Set(['grass', 'road', 'water', 'house', 'tree', 'erase', 'wall', 'window', 'roof', 'kilnBrick']);
  for (const [number, settings] of Object.entries(LEVELS)) {
    if (Number(number) > level) break;
    for (const tool of settings.unlock ?? []) tools.add(tool);
  }
  return tools;
}

function levelQuests(quests, level) {
  return quests.filter(quest => !quest.recur && quest.level === level);
}

function recurringQuestIds(quests) {
  return new Set(quests.filter(quest => quest.recur).map(quest => quest.id));
}

export function refill(town, quests, rand = Math.random) {
  const settings = LEVELS[town.level];
  if (!settings) return;
  const limit = settings.need + 1;
  const tools = unlockedTools(town.level);
  const recurringIds = recurringQuestIds(quests);
  const recurring = town.open.filter(entry => recurringIds.has(entry.questId));
  const open = town.open.filter(entry => !recurringIds.has(entry.questId));
  const eligible = levelQuests(quests, town.level).filter(({ id, condition }) =>
    !town.cleared.includes(id)
    && (condition.target === undefined || tools.has(condition.target)));
  const required = eligible.find(quest => quest.required === true);
  if (required) {
    const index = open.findIndex(entry => entry.questId === required.id);
    if (index > 0) {
      const [entry] = open.splice(index, 1);
      open.unshift(entry);
    } else if (index === -1) {
      if (open.length >= limit) open.splice(limit - 1);
      open.unshift({ questId: required.id, residentId: null });
    }
  }

  const assigned = new Set(open.map(entry => entry.residentId));
  const available = town.residents.filter(resident => !assigned.has(resident.id));
  function assignResident() {
    if (available.length === 0) return null;
    return available.splice(Math.floor(rand() * available.length), 1)[0].id;
  }

  for (const entry of open) {
    if (entry.residentId === null) entry.residentId = assignResident();
  }

  const excluded = new Set(open.map(entry => entry.questId));
  for (const quest of eligible) {
    if (open.length >= limit) break;
    if (excluded.has(quest.id)) continue;
    open.push({ questId: quest.id, residentId: assignResident() });
    excluded.add(quest.id);
  }
  town.open = [...open, ...recurring];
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
  const entry = town.open.find(item => item.questId === questId);
  const quest = quests.find(item => item.id === questId);
  if (!entry || !quest) return [];
  if (!quest.recur && (!settings || quest.level !== town.level || town.cleared.includes(questId))) return [];
  const { type, item, n, deliver } = quest.condition;
  const cached = ctx.questState;
  const changesOutsideWorld = type === 'have' || type === 'made' || type === 'working'
    || type === 'harvest' || type === 'dug' || type === 'found' || type === 'metric' || type === 'flooded';
  const done = !changesOutsideWorld && cached && cached.version === ctx.world.version
    && cached.questId === questId && cached.residentId === entry.residentId
    ? cached.done : evaluateQuest(entry, quest, town, ctx).done;
  if (!done) return [];
  if (type === 'have' && deliver === true && !pay(town, { [item]: n })) return [];

  const events = [{ type: 'claimed', questId }];
  town.open = town.open.filter(item => item.questId !== questId);
  if (quest.recur) {
    town.recur = { open: null, rest: 600 };
    return events;
  }
  town.cleared.push(questId);
  if (quest.required === true && type === 'metric' && town.recur) town.recur.rest = Math.max(town.recur.rest, 600);

  const cleared = new Set(town.cleared);
  const currentQuests = levelQuests(quests, town.level);
  const completed = currentQuests.filter(item => cleared.has(item.id)).length;
  const requiredDone = currentQuests.every(item => item.required !== true || cleared.has(item.id));
  if (completed >= settings.need && requiredDone) {
    town.level++;
    const recurringIds = recurringQuestIds(quests);
    town.open = town.open.filter(entry => recurringIds.has(entry.questId));
    const { unlock = [], expand = 0, sea = false, hill } = LEVELS[town.level] ?? {};
    events.push({ type: 'levelUp', level: town.level, unlock: [...unlock], expand, sea, ...(hill ? { hill } : {}) });
  }
  refill(town, quests, rand);
  return events;
}

/** そのレベルで、あといくつ解決するとレベルが上がるか。最後のレベルのあとは null */
export function remainingQuests(town, quests) {
  const settings = LEVELS[town.level];
  if (!settings) return null;
  const cleared = new Set(town.cleared);
  const current = levelQuests(quests, town.level);
  const left = Math.max(0, settings.need - current.filter(quest => cleared.has(quest.id)).length);
  const requiredLeft = current.some(quest => quest.required === true && !cleared.has(quest.id));
  return requiredLeft ? Math.max(1, left) : left;
}

export function itemLevel(item, buildings, recipes) {
  const digLevel = Object.keys(LEVELS).find(level => LEVELS[level].unlock?.includes('dig'));
  const levels = new Map([['ironore', Number(digLevel ?? Infinity)]]);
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
      const level = Math.max(recipe.level ?? 1, buildingLevel(buildings[recipe.station]), materialsLevel(recipe.in));
      recordOutputs(recipe.out, level);
    }
  } while (changed);
  return levelOf(item);
}

export function expandTown(world, river, n, { sea = false, hill = false, seaExists = false } = {}) {
  const { x0, x1, z0, z1 } = world.bounds;
  world.expand(n);
  if (n === 0) return;

  const waterAt = (x, z) => world.set({
    x, y: 0, z, kind: 'water', water: { level: WATER_RANGE + 1, source: true },
  });
  const bounds = world.bounds;
  let seaStart = z1 + 1;
  for (let z = z1; z >= z0; z--) {
    let x = x0;
    while (x <= x1 && world.get(x, 0, z)?.kind === 'water') x++;
    if (x <= x1) break;
    seaStart = z;
  }
  // レベル8で作った海（南の2行）は、上に何か置かれていても海として続ける
  if (seaExists) seaStart = Math.min(seaStart, z1 - 1);
  if (seaStart <= z1) {
    if (seaExists) {
      for (let x = bounds.x0; x <= bounds.x1; x++) {
        if (x < x0 || x > x1) world.set({ x, y: 0, z: seaStart - 1, kind: 'sand' });
      }
    }
    for (let z = seaStart; z <= bounds.z1; z++) {
      for (let x = bounds.x0; x <= bounds.x1; x++) {
        if (z > z1 || x < x0 || x > x1) waterAt(x, z);
      }
    }
  } else if (sea) {
    const shore = bounds.z1 - 2;
    for (let z = Math.max(z1 + 1, shore); z <= bounds.z1; z++) {
      for (let x = bounds.x0; x <= bounds.x1; x++) {
        if (z > shore) waterAt(x, z);
        else world.set({ x, y: 0, z, kind: 'sand' });
      }
    }
  }
  if (river) {
    for (let z = bounds.z0; z <= bounds.z1; z++) {
      if (z >= z0 && z <= z1) continue;
      if (z > z1 && (seaStart <= z1 || (sea && z > bounds.z1 - 2))) continue;
      for (let x = river.x0; x <= river.x1; x++) waterAt(x, z);
    }
  }
  if (hill) {
    const centerX = bounds.x0 + Math.floor(n / 2);
    const centerZ = Math.floor((z0 + z1) / 2);
    for (let x = Math.max(bounds.x0, centerX - 2); x < x0 && x <= centerX + 2; x++) {
      for (let z = centerZ - 2; z <= centerZ + 2; z++) {
        if (world.get(x, 0, z)?.kind !== 'ground' || world.topY(x, z) !== 0) continue;
        for (let y = 1; y <= 3 - Math.ceil(Math.hypot(x - centerX, z - centerZ)); y++) {
          world.set({ x, y, z, kind: 'rock' });
        }
      }
    }
  }
}
