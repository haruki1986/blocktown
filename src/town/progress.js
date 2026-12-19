import { WATER_RANGE } from '../world/water.js';
import { evaluate } from './conditions.js';

export const LEVELS = {
  1: { need: 2 },
  2: { need: 3, unlock: ['tower'] },
  3: { need: 3, expand: 4 },
  4: { need: 4, unlock: ['shop'] },
  5: { need: 4, unlock: ['park'], expand: 4 },
  6: { need: 4 },
  7: { need: 5, expand: 4 },
  8: { need: 5 },
  9: { need: 5 },
  10: { need: 6 },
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
  const assigned = new Set(town.open.map(entry => entry.residentId));
  const available = town.residents.filter(resident => !assigned.has(resident.id));
  function assignResident() {
    if (available.length === 0) return null;
    return available.splice(Math.floor(rand() * available.length), 1)[0].id;
  }

  for (const entry of town.open) {
    if (entry.residentId === null) entry.residentId = assignResident();
  }

  const settings = LEVELS[town.level];
  if (!settings) return;
  const tools = unlockedTools(town.level);
  const excluded = new Set([...town.cleared, ...town.open.map(entry => entry.questId)]);
  for (const quest of quests) {
    if (town.open.length >= settings.need + 1) break;
    if (quest.level !== town.level || excluded.has(quest.id)) continue;
    const { target } = quest.condition;
    if (target !== undefined && !tools.has(target)) continue;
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
  const cached = ctx.questState;
  const done = cached && cached.version === ctx.world.version
    && cached.questId === questId && cached.residentId === entry.residentId
    ? cached.done : evaluateQuest(entry, quest, town, ctx).done;
  if (!done) return [];

  const events = [{ type: 'claimed', questId }];
  town.cleared.push(questId);
  town.open = town.open.filter(item => item.questId !== questId);

  const cleared = new Set(town.cleared);
  const completed = quests.filter(item => item.level === town.level && cleared.has(item.id)).length;
  if (completed >= settings.need) {
    town.level++;
    town.open = [];
    const { unlock = [], expand = 0 } = LEVELS[town.level] ?? {};
    events.push({ type: 'levelUp', level: town.level, unlock: [...unlock], expand });
  }
  refill(town, quests, rand);
  return events;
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
