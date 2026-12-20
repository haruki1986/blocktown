import { frontRoads, roadNetwork } from '../world/roads.js';
import { footprint } from '../world/structures.js';
import { ITEM_LIMIT, addItem } from './inventory.js';

const placementMessages = {
  tree: '森の 近くに たててね',
  rock: '岩山の 近くに たててね',
  water: '水の 近くに たててね',
  sand: '砂の 近くに たててね',
};
const roadKey = ({ x, y, z }) => `${x},${y},${z}`;
const productionInterval = 10;
const incomeInterval = 20;

export function placementProblem(kind, world, buildings, x, y, z, turns, data) {
  const near = data[kind]?.near;
  if (!near) return null;
  const cells = footprint({ kind, x, y, z, turns });
  const resources = near.kind === 'tree'
    ? buildings.list().filter(building => building.kind === 'tree').flatMap(footprint)
    : world.all().filter(block => block.kind === near.kind);
  const close = cells.some(cell => resources.some(resource =>
    Math.max(Math.abs(cell.x - resource.x), Math.abs(cell.y - resource.y), Math.abs(cell.z - resource.z)) <= near.radius));
  return close ? null : placementMessages[near.kind];
}

export function workingSet(world, buildings, data) {
  const list = buildings.list();
  const connectedRoads = new Set();
  for (const home of list.filter(building => building.kind === 'house')) {
    for (const road of frontRoads(world, footprint(home))) {
      if (connectedRoads.has(roadKey(road))) continue;
      for (const key of roadNetwork(world, road)) connectedRoads.add(key);
    }
  }
  if (connectedRoads.size === 0) return new Set();
  return new Set(list.filter(building => {
    const facility = data[building.kind];
    return (facility?.produce || facility?.station)
      && frontRoads(world, footprint(building)).some(road => connectedRoads.has(roadKey(road)));
  }).map(building => building.id));
}

export function tick(town, world, buildings, data, seconds, working) {
  if (!Number.isFinite(seconds) || seconds <= 0) return [];
  const nextClock = town.clock + seconds;
  if (nextClock > Number.MAX_SAFE_INTEGER) return [];
  const first = Math.floor(town.clock / productionInterval) + 1;
  const last = Math.floor(nextClock / productionInterval);
  town.clock = nextClock;
  const events = [];
  if (first > last) return events;

  const producers = buildings.list().filter(({ id, kind }) => working.has(id) && data[kind]?.produce);
  const income = Math.floor(3 * Math.sqrt(town.residents.length));
  for (let period = first; period <= last; period++) {
    for (const { id: buildingId, kind } of producers) {
      let full = false;
      for (const [item, quantity] of Object.entries(data[kind].produce)) {
        const n = addItem(town, item, quantity);
        if (n > 0) events.push({ type: 'produced', buildingId, item, n });
        if (town.items[item] === ITEM_LIMIT) full = true;
      }
      if (full) events.push({ type: 'full', buildingId });
    }
    if (income > 0 && period % (incomeInterval / productionInterval) === 0) {
      town.money += income;
      events.push({ type: 'income', n: income });
    }
  }
  return events;
}
