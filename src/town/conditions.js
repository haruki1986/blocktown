import { frontRoads, roadNetwork } from '../world/roads.js';
import { footprint } from '../world/structures.js';

const blockTargets = new Set(['grass', 'road', 'water']);
const cellKey = ({ x, y, z }) => `${x},${y},${z}`;

function result(current, target) {
  return { done: current >= target, current, target };
}

function reachesRoad(world, starts, ends) {
  const visited = new Set();
  for (const start of starts) {
    if (visited.has(cellKey(start))) continue;
    for (const key of roadNetwork(world, start)) {
      if (ends.has(key)) return true;
      visited.add(key);
    }
  }
  return false;
}

function bridge(world, river) {
  if (!river) return false;

  const west = [];
  const east = new Set();
  for (const block of world.all()) {
    if (block.kind !== 'road') continue;
    if (block.x < river.x0) west.push(block);
    if (block.x > river.x1) east.add(cellKey(block));
  }
  return east.size > 0 && reachesRoad(world, west, east);
}

function connected(world, home, candidates) {
  const starts = frontRoads(world, footprint(home));
  if (starts.length === 0) return false;

  const ends = new Set();
  for (const building of candidates) {
    for (const road of frontRoads(world, footprint(building))) ends.add(cellKey(road));
  }
  return ends.size > 0 && reachesRoad(world, starts, ends);
}

function countNear(home, candidates, radius) {
  const homeCells = footprint(home);
  return candidates.filter(building => footprint(building).some(cell => homeCells.some(origin =>
    Math.max(Math.abs(cell.x - origin.x), Math.abs(cell.z - origin.z)) <= radius))).length;
}

export function evaluate(condition, { world, buildings, town, resident, working, metrics }) {
  const { type, target, n, radius, item } = condition;
  switch (type) {
    case 'count': {
      const items = blockTargets.has(target) ? world.all() : buildings.list();
      return result(items.filter(item => item.kind === target).length, n);
    }
    case 'population':
      return result(town.residents.length, n);
    case 'metric': {
      const { name, below } = condition;
      const current = metrics?.[name] ?? null;
      return { done: current !== null && current < below, current, target: below };
    }
    case 'flooded': {
      const { most } = condition;
      const current = town.weather?.lastFlooded ?? null;
      return { done: current !== null && current <= most, current, target: most };
    }
    case 'harvest':
      return result(town.harvested ?? 0, n);
    case 'dug':
      return result(town.dug ?? 0, n);
    case 'found':
      return result(town.found?.length ?? 0, n);
    case 'have':
      return result(Object.hasOwn(town.items ?? {}, item) ? town.items[item] : 0, n);
    case 'made':
      return result(Object.hasOwn(town.made ?? {}, item) ? town.made[item] : 0, n);
    case 'working': {
      const current = working
        ? buildings.list().filter(building => building.kind === target && working.has(building.id)).length
        : 0;
      return result(current, n);
    }
    case 'bridge':
      return result(Number(bridge(world, town.river)), 1);
    case 'connected':
    case 'near': {
      const required = type === 'near' ? n : 1;
      if (!resident) return result(0, required);

      const list = buildings.list();
      const home = list.find(building => building.id === resident.home && building.kind === 'house');
      if (!home) return result(0, required);

      const candidates = list.filter(building => building.kind === target && building.id !== home.id);
      const current = type === 'near'
        ? countNear(home, candidates, radius)
        : Number(connected(world, home, candidates));
      return result(current, required);
    }
    default:
      throw new TypeError(`Unknown quest condition: ${type}`);
  }
}
