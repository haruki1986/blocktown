import { ITEM_LIMIT, addItem, missing, pay } from './inventory.js';

export const FACTORY_SECONDS = 10;

export function runFactories(town, buildings, data, recipes, seconds, working) {
  if (!Number.isFinite(seconds) || seconds <= 0) return [];
  const clock = (town.factoryClock ?? 0) + seconds;
  if (clock > Number.MAX_SAFE_INTEGER) return [];
  const cycles = Math.floor(clock / FACTORY_SECONDS);
  town.factoryClock = clock % FACTORY_SECONDS;
  if (cycles === 0 || working.size === 0) return [];

  const byId = new Map(recipes.map(recipe => [recipe.id, recipe]));
  const factories = [];
  for (const { id, kind } of buildings.list()) {
    const recipe = byId.get(data[kind]?.auto);
    if (recipe && working.has(id)) factories.push({ buildingId: id, recipe });
  }
  if (factories.length === 0) return [];

  const events = [];
  for (let cycle = 0; cycle < cycles; cycle++) {
    for (const { buildingId, recipe } of factories) {
      const output = Object.entries(recipe.out);
      if (output.some(([item, n]) => (town.items[item] ?? 0) + n > ITEM_LIMIT)) {
        events.push({ type: 'full', buildingId });
      } else if (!pay(town, recipe.in)) {
        events.push({ type: 'waiting', buildingId, missing: missing(town, recipe.in) });
      } else {
        for (const [item, n] of output) {
          addItem(town, item, n);
          town.made[item] = (town.made[item] ?? 0) + n;
        }
        events.push({ type: 'made', buildingId, recipeId: recipe.id });
      }
    }
  }
  return events;
}
