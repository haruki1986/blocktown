import { frontRoads, roadNetwork } from '../world/roads.js';
import { footprint } from '../world/structures.js';
import { ITEM_LIMIT, addItem, pay } from './inventory.js';

const placementMessages = {
  tree: '森の 近くに たててね',
  rock: '岩山の 近くに たててね',
  water: '水の 近くに たててね',
  sand: 'すなの 近くに たててね',
  road: '道の そばに たててね',
};
export const roadNeeded = '道で つないでね';
const roadKey = ({ x, y, z }) => `${x},${y},${z}`;
const productionInterval = 10;
const incomeInterval = 20;

export function placementProblem(kind, world, buildings, x, y, z, turns, data) {
  return placementCheck(kind, world, buildings, data)(x, y, z, turns);
}

export function placementCheck(kind, world, buildings, data) {
  const near = data[kind]?.near;
  const floodBarrier = kind === 'levee' || kind === 'pond';
  if (!near && !floodBarrier) return () => null;
  const resources = near ? resourcesOf(near.kind, world, buildings) : [];
  return (x, y, z, turns) => {
    const cells = footprint({ kind, x, y, z, turns });
    if (floodBarrier && cells.some(({ x, y, z }) =>
      world.get(x, y, z)?.kind === 'water' || world.get(x, y - 1, z)?.kind === 'water')) {
      return '地面の 上に たててね';
    }
    if (!near || within(cells, resources, near.radius)) return null;
    return kind === 'purifier' ? '水の そばに たててね' : placementMessages[near.kind];
  };
}

function resourcesOf(kind, world, buildings) {
  return kind === 'tree'
    ? buildings.list().filter(building => building.kind === 'tree').flatMap(footprint)
    : world.all().filter(block => block.kind === kind);
}

function within(cells, resources, radius) {
  return cells.some(cell => resources.some(resource =>
    Math.max(Math.abs(cell.x - resource.x), Math.abs(cell.y - resource.y), Math.abs(cell.z - resource.z)) <= radius));
}

function addOutputs(outputs, extra, times = 1) {
  for (const [item, n] of Object.entries(extra)) outputs[item] = (outputs[item] ?? 0) + n * times;
}

function productionPlans(world, buildings, data, working) {
  const list = buildings.list();
  const flowers = list.filter(({ kind }) => kind === 'flower' || kind === 'park').map(footprint);
  const resources = new Map();
  return list.filter(({ id, kind }) => working.has(id) && (data[kind]?.produce || data[kind]?.recovery)).map(building => {
    const { produce, recovery, bonusNear, flowers: flowerBonus, feed } = data[building.kind];
    const outputs = { ...produce };
    if (recovery) addOutputs(outputs, recovery);
    if (bonusNear) {
      if (!resources.has(bonusNear.kind)) resources.set(bonusNear.kind, resourcesOf(bonusNear.kind, world, buildings));
      if (within(footprint(building), resources.get(bonusNear.kind), bonusNear.radius)) addOutputs(outputs, bonusNear.extra);
    }
    if (flowerBonus) {
      const cells = footprint(building);
      const count = flowers.filter(flower => within(cells, flower, flowerBonus.radius)).length;
      const times = Math.min(flowerBonus.max, Math.floor(count / flowerBonus.per));
      if (times > 0) addOutputs(outputs, flowerBonus.extra, times);
    }
    return { buildingId: building.id, outputs, feed, produces: Boolean(produce) };
  });
}

/** 道でつなぐ施設（産出・作る台・工場・ゴミや道の対策の建物） */
export function isFacility(facility) {
  return Boolean(facility?.produce || facility?.station || facility?.auto || facility?.service);
}

export function workingSet(world, buildings, data, unusable = new Set()) {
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
    if (unusable.has(building.id)) return false;
    const facility = data[building.kind];
    return (building.kind === 'shop' || isFacility(facility))
      && frontRoads(world, footprint(building)).some(road => connectedRoads.has(roadKey(road)));
  }).map(building => building.id));
}

export function tick(town, world, buildings, data, seconds, working, workers = new Map()) {
  if (!Number.isFinite(seconds) || seconds <= 0) return [];
  const nextClock = town.clock + seconds;
  if (nextClock > Number.MAX_SAFE_INTEGER) return [];
  const first = Math.floor(town.clock / productionInterval) + 1;
  const last = Math.floor(nextClock / productionInterval);
  town.clock = nextClock;
  const events = [];
  if (first > last) return events;

  const producers = productionPlans(world, buildings, data, working);
  const income = Math.floor(3 * Math.sqrt(town.residents.length));
  for (let period = first; period <= last; period++) {
    for (const { buildingId, outputs, feed, produces } of producers) {
      const quantities = { ...outputs };
      if (feed && Object.keys(feed.extra).some(item => (town.items[item] ?? 0) + (outputs[item] ?? 0) < ITEM_LIMIT)
        && pay(town, feed.in)) addOutputs(quantities, feed.extra);
      const count = produces ? workers.get(buildingId) ?? 0 : 0;
      let full = false;
      for (const [item, quantity] of Object.entries(quantities)) {
        let extra = 0;
        if (count > 0) {
          const carry = Object.hasOwn(town.workCarry, buildingId) ? town.workCarry[buildingId] : 0;
          const total = Number((carry + count * quantity / 10).toFixed(10));
          extra = Math.floor(total);
          town.workCarry[buildingId] = Number((total - extra).toFixed(10));
        }
        const n = addItem(town, item, quantity + extra);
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
