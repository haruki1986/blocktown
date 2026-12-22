import { addItem } from './inventory.js';

export function growFarms(town, buildings, data, seconds, working) {
  if (!Number.isFinite(seconds) || seconds <= 0) return [];
  const events = [];
  for (const building of buildings.list()) {
    const { id, kind } = building;
    const crop = data[kind]?.harvest;
    if (!crop || !working.has(id) || isRipe(town, building, data)) continue;
    const elapsed = Object.hasOwn(town.growth, id) ? town.growth[id] : 0;
    const next = Math.min(elapsed + seconds, crop.seconds);
    Object.defineProperty(town.growth, id, { value: next, writable: true, enumerable: true, configurable: true });
    if (next === crop.seconds) events.push({ type: 'ripe', buildingId: id });
  }
  return events;
}

export function isRipe(town, building, data) {
  const crop = data[building.kind]?.harvest;
  return Boolean(crop && Object.hasOwn(town.growth, building.id) && town.growth[building.id] >= crop.seconds);
}

export function growthStage(town, building, data) {
  const crop = data[building.kind]?.harvest;
  if (!crop || !Object.hasOwn(town.growth, building.id)) return 0;
  return Math.min(2, Math.floor(3 * town.growth[building.id] / crop.seconds));
}

export function harvest(town, building, data) {
  if (!isRipe(town, building, data)) return null;
  const { bonus } = data[building.kind].harvest;
  const added = Object.fromEntries(Object.entries(bonus).map(([item, n]) => [item, addItem(town, item, n)]));
  town.growth[building.id] = 0;
  town.harvested++;
  return added;
}

export function forgetBuilding(town, buildingId) {
  delete town.growth[buildingId];
}
