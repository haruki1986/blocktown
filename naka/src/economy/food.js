import { moveIn } from '../town/residents.js';
import { unlockedTools } from '../town/progress.js';

export const HOUSE_LIMIT_FED = 4;
export const MEAL_INTERVAL = 30;
const moveInNotified = new WeakSet();

export function foodCount(town, items) {
  let total = 0;
  for (const { id, food } of items.values()) {
    if (food) total += town.items[id] ?? 0;
  }
  return total;
}

export function eat(town, items) {
  const foodIds = [];
  for (const { id, food } of items.values()) {
    if (food) foodIds.push(id);
  }
  const portions = Math.ceil(town.residents.length / 5);
  let ate = 0;
  while (ate < portions) {
    let most;
    let count = 0;
    for (const id of foodIds) {
      const available = town.items[id] ?? 0;
      if (available > count) {
        most = id;
        count = available;
      }
    }
    if (count === 0) break;
    town.items[most]--;
    ate++;
  }
  return { ate, fed: foodCount(town, items) > 0 };
}

export function tickFood(town, buildings, items, seconds, rand = Math.random, { blocked = false, unusable = new Set() } = {}) {
  if (!Number.isFinite(seconds) || seconds <= 0) return [];
  const elapsed = town.mealClock + seconds;
  if (elapsed > Number.MAX_SAFE_INTEGER) return [];
  town.mealClock = elapsed % MEAL_INTERVAL;
  const events = [];
  const meals = Math.floor(elapsed / MEAL_INTERVAL);
  if (meals === 0) return events;
  const houses = buildings.list().filter(building => building.kind === 'house' && !unusable.has(building.id));
  if (houses.length === 0 && town.residents.length === 0) return events;
  const occupancy = new Map();
  for (const { home } of town.residents) occupancy.set(home, (occupancy.get(home) ?? 0) + 1);
  for (let i = 0; i < meals; i++) {
    const { ate, fed } = eat(town, items);
    if (ate > 0) events.push({ type: 'ate', n: ate });
    if (!fed) break;
    const available = houses.filter(({ id }) => (occupancy.get(id) ?? 0) < HOUSE_LIMIT_FED);
    if (available.length === 0) continue;
    if (blocked) {
      if (!moveInNotified.has(town)) {
        moveInNotified.add(town);
        events.push({ type: 'waitingToMoveIn' });
      }
      continue;
    }
    const house = available[Math.floor(rand() * available.length)];
    const arrivals = moveIn(town, house, rand, 1);
    occupancy.set(house.id, (occupancy.get(house.id) ?? 0) + arrivals.length);
    events.push({ type: 'movedIn', buildingId: house.id, residentIds: arrivals.map(({ id }) => id) });
  }
  return events;
}

/** 食べものを作れる（畑か漁港が使える）レベルになってから、食べものの数を出す */
export function foodVisible(town) {
  const tools = unlockedTools(town.level);
  return tools.has('farm') || tools.has('fishport');
}
