import { isFacility } from '../economy/industry.js';
import { frontRoads } from '../world/roads.js';
import { footprint } from '../world/structures.js';
import { floodRisk } from './disaster.js';

export const METRIC_TARGET = 30;

function within(cells, sites, radius) {
  return sites.some(site => cells.some(cell => site.some(other =>
    Math.max(Math.abs(cell.x - other.x), Math.abs(cell.y - other.y), Math.abs(cell.z - other.z)) <= radius)));
}

const roadKey = (x, y, z) => `${x},${y},${z}`;

function roadCapacity(world, roads) {
  const wide = new Set();
  for (const { x, y, z } of roads) {
    const neighbors = [[x + 1, y, z], [x, y, z + 1], [x + 1, y, z + 1]];
    if (neighbors.every(cell => world.get(...cell)?.kind === 'road')) {
      wide.add(roadKey(x, y, z));
      for (const cell of neighbors) wide.add(roadKey(...cell));
    }
  }
  return roads.length + 2 * wide.size;
}

function generatedPower(power, building, weather, water) {
  const weatherOutput = weather === 'sunny' ? power.sunny : weather === 'cloudy' ? power.cloudy : undefined;
  const highOutput = power.high && (building.y >= 3 || within([building], [water], 3)) ? power.high : 0;
  return ((weatherOutput ?? power.base) + highOutput) * (weather === 'typhoon' ? power.typhoon ?? 1 : 1);
}

/** Fills the optional sources object with the contributions before countermeasures. */
export function computeMetrics(world, buildings, town, data, working, sources = {}, flood = floodRisk(world, buildings)) {
  const list = buildings.list();
  const blocks = world.all();
  const roads = blocks.filter(block => block.kind === 'road');
  const water = blocks.filter(block => block.kind === 'water');
  const weather = town.weather?.today ?? 'sunny';
  const population = town.residents.length;
  const residentsByHome = new Map();
  for (const { home } of town.residents) {
    residentsByHome.set(home, (residentsByHome.get(home) ?? 0) + 1);
  }
  const bins = list.filter(({ kind }) => kind === 'gomibako').map(footprint);
  const depots = list.filter(({ kind, id }) => kind === 'collection' && working.has(id)).map(footprint);
  const recycling = list.some(({ kind, id }) => kind === 'recycle' && working.has(id));

  let trash = 0;
  let parks = 0;
  let hospitals = 0;
  let cleanWater = 0;
  let need = 0;
  let made = 0;
  sources.trash = { people: 0, shops: 0, production: 0, smoke: 0 };
  sources.traffic = { people: population, facilities: 0, noRoad: 0 };
  let busStops = 0;
  let signals = 0;
  for (const building of list) {
    const { id, kind } = building;
    if (kind === 'busstop') busStops++;
    if (kind === 'signal') signals++;

    if (kind === 'park') parks++;

    const config = data[kind];
    const { produce, auto, power } = config ?? {};
    if (working.has(id)) {
      if (kind === 'hospital') hospitals++;
      cleanWater += config?.water ?? 0;
      if (power) made += generatedPower(power, building, weather, water);
    }
    const shop = kind === 'shop';
    const home = kind === 'house';
    const facility = shop || isFacility(config);
    if (!home && !facility) continue;

    if (home) need++;
    if (facility && !power) need += 2;
    let cells;
    const people = home ? residentsByHome.get(id) ?? 0 : 0;
    const shops = shop ? 3 : 0;
    const production = produce || auto ? 2 : 0;
    const smoke = power?.smoke ?? 0;
    const waste = people + shops + production + smoke;
    sources.trash.people += people;
    sources.trash.shops += shops;
    sources.trash.production += production;
    sources.trash.smoke += smoke;
    if (waste > 0) {
      if (depots.length || bins.length) cells = footprint(building);
      const factor = depots.length && within(cells, depots, 8) ? 0.2
        : bins.length && within(cells, bins, 2) ? 0.5 : 1;
      trash += waste * factor;
    }
    if (facility) sources.traffic.facilities += 2;
    if (roads.length === 0 || frontRoads(world, cells ?? footprint(building)).length === 0) sources.traffic.noRoad += 3;
  }

  const capacity = roadCapacity(world, roads) + busStops * Math.min(20, 0.2 * population) + 5 * Math.min(4, signals);
  const demand = Object.values(sources.traffic).reduce((total, value) => total + value, 0);
  const traffic = Math.min(100, Math.round(50 * demand / Math.max(1, capacity)));
  sources.flood = { low: flood.ids.size };
  trash = Math.min(100, Math.round(trash * (recycling ? 0.7 : 1)));
  const sickness = {
    people: 0.5 * population,
    trash: 0.3 * trash,
    water: 0.5 * Math.max(0, population - cleanWater),
    parks: 2 * Math.min(parks, 10),
  };
  sources.sick = sickness;
  sources.power = { need, made };
  const hospitalFactor = hospitals >= 2 ? 0.4 : hospitals === 1 ? 0.6 : 1;
  const sick = Math.round((sickness.people + sickness.trash + sickness.water - sickness.parks) * hospitalFactor);
  return {
    trash,
    traffic: weather === 'snow' ? Math.min(100, Math.round(traffic * 1.1)) : traffic,
    flood: Math.min(100, flood.ids.size * 10),
    sick: Math.min(100, Math.max(0, sick)),
    power: need === 0 ? 0 : Math.min(100, Math.round(100 * Math.max(0, need - made) / need)),
  };
}

export function troubledCount(town, metrics, visible) {
  if (visible.length === 0) return 0;
  const troubled = visible.filter(name => metrics[name] >= METRIC_TARGET).length;
  return Math.floor(town.residents.length * troubled / visible.length);
}

export function movingInBlocked(town, metrics, visible) {
  return troubledCount(town, metrics, visible) > town.residents.length / 2;
}
