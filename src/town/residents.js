import { NAMES } from './names.js';
import { createWeather } from './weather.js';
import { PICK_MAX } from '../economy/dig.js';

export const LOOKS = { shirt: 6, hair: 4 };

/** @typedef {{id: string, name: string, look: {shirt: number, hair: number}, home: string}} Resident */
/** @typedef {{buildingId: string, recipeId: string, left: number}} Craft */
/** @typedef {{open: null|'trash'|'traffic'|'flood'|'sick'|'power', rest: number}} RecurringIssue */
/** @typedef {import('./weather.js').Weather} Weather */
/** @typedef {{level: number, cleared: string[], open: {questId: string, residentId: string|null}[], residents: Resident[], nextResidentId: number, river: {x0: number, x1: number}|null, guideShown: boolean, money: number, items: Record<string, number>, crafts: Craft[], made: Record<string, number>, clock: number, growth: Record<string, number>, harvested: number, mealClock: number, pick: number, pickClock: number, dug: number, found: string[], factoryClock: number, recur: RecurringIssue, weather: Weather, broken: string[], workCarry: Record<string, number>, notebook: import('../notes/notebook.js').Entry[], lastSession: import('../notes/notebook.js').LastSession|null, newsSeen: string[], comparisons: import('../news/compare.js').Comparison[]}} Town */

/** @returns {RecurringIssue} */
export function createRecurringIssue() {
  return { open: null, rest: 0 };
}

/** @returns {Town} */
export function createTown(river = null) {
  return {
    level: 1, cleared: [], open: [], residents: [], nextResidentId: 1, river, guideShown: false,
    money: 50, items: {}, crafts: [], made: {}, clock: 0,
    growth: {}, harvested: 0, mealClock: 0,
    pick: PICK_MAX, pickClock: 0, dug: 0, found: [], factoryClock: 0,
    recur: createRecurringIssue(), weather: createWeather(), broken: [], workCarry: {},
    notebook: [], lastSession: null, newsSeen: [], comparisons: [],
  };
}

export function moveIn(town, building, rand = Math.random, count) {
  if (building.kind !== 'house') return [];

  const roll = limit => Math.floor(rand() * limit);
  const arrivalsCount = count ?? 2 + roll(2);
  const usedNames = new Set(town.residents.map(resident => resident.name));
  const usedIds = new Set(town.residents.map(resident => resident.id));
  const available = NAMES.filter(name => !usedNames.has(name));
  const arrivals = [];
  for (let i = 0; i < arrivalsCount; i++) {
    const name = available.length ? available.splice(roll(available.length), 1)[0] : NAMES[roll(NAMES.length)];
    while (usedIds.has('r' + town.nextResidentId)) town.nextResidentId++;
    arrivals.push({
      id: 'r' + town.nextResidentId++,
      name,
      look: { shirt: roll(LOOKS.shirt), hair: roll(LOOKS.hair) },
      home: building.id,
    });
  }
  town.residents.push(...arrivals);
  return arrivals;
}

export function moveOut(town, buildingId) {
  const leaving = town.residents.filter(resident => resident.home === buildingId);
  if (leaving.length === 0) return leaving;

  const ids = new Set(leaving.map(resident => resident.id));
  town.residents = town.residents.filter(resident => !ids.has(resident.id));
  for (const quest of town.open) {
    if (ids.has(quest.residentId)) quest.residentId = null;
  }
  return leaving;
}
