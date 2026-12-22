import { isFacility } from '../economy/industry.js';
import { footprint } from '../world/structures.js';
import { unusableIds } from './disaster.js';

export const JOB_LIMIT = 3;
const NO_JOBS = new Set(['solar', 'windmill']);

const idOrder = new Intl.Collator('ja', { numeric: true });
const byId = (a, b) => idOrder.compare(a.id, b.id);

function distanceBetween(home, facility) {
  let distance = Infinity;
  for (const cell of home) {
    for (const other of facility) {
      distance = Math.min(distance,
        Math.max(Math.abs(cell.x - other.x), Math.abs(cell.y - other.y), Math.abs(cell.z - other.z)));
    }
  }
  return distance;
}

export function assignJobs(buildings, town, data, working) {
  const list = buildings.list();
  const homes = new Map(list.filter(({ kind }) => kind === 'house').map(home => [home.id, footprint(home)]));
  const unusable = unusableIds(town);
  const facilities = list.filter(({ id, kind }) => working.has(id) && !unusable.has(id) && !NO_JOBS.has(kind)
    && (kind === 'shop' || isFacility(data[kind]))).sort(byId)
    .map(building => ({ id: building.id, cells: footprint(building), workers: 0 }));
  const jobs = new Map();
  for (const { id, home } of [...town.residents].sort(byId)) {
    const cells = homes.get(home);
    let closest = null;
    let distance = Infinity;
    if (cells) {
      for (const facility of facilities) {
        if (facility.workers === JOB_LIMIT) continue;
        const next = distanceBetween(cells, facility.cells);
        if (next >= distance) continue;
        closest = facility;
        distance = next;
      }
    }
    if (closest) closest.workers++;
    jobs.set(id, closest?.id ?? null);
  }
  return jobs;
}

export function workerCounts(jobs) {
  const counts = new Map();
  for (const id of jobs.values()) {
    if (id !== null) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}
