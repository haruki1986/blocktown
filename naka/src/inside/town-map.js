import { toolNames } from '../ui/quests.js';
import { footprint } from '../world/structures.js';

export function mapColumns(world, buildings) {
  const { x0, x1, z0, z1 } = world.bounds;
  const width = x1 - x0 + 1;
  const depth = z1 - z0 + 1;
  const tops = new Array(width * depth).fill(null);
  for (const block of world.all()) {
    const i = (block.z - z0) * width + block.x - x0;
    if (!tops[i] || block.y > tops[i].y) tops[i] = block;
  }
  const kindOf = new Map(buildings.list().map(({ id, kind }) => [id, kind]));
  const kinds = tops.map(block => block?.building ? `building:${kindOf.get(block.building)}` : block?.kind ?? '');
  return { x0, z0, width, depth, kinds };
}

const icons = { broken: '🔧', done: '★', quest: '❗', trouble: '😟' };

export function mapMarks({ buildings, entries, residents, troubled, broken }) {
  const residentById = new Map(residents.map(resident => [resident.id, resident]));
  const quests = new Map();
  for (const entry of entries) {
    const resident = entry.resident ?? residentById.get(entry.residentId);
    if (resident && (!quests.has(resident.home) || (entry.done && !quests.get(resident.home).done))) {
      quests.set(resident.home, { resident, done: entry.done });
    }
  }
  const homeResidents = new Map();
  for (const resident of residents) {
    if (!homeResidents.has(resident.home)) homeResidents.set(resident.home, resident);
  }
  const brokenIds = new Set(broken);
  const troubledIds = new Set(Array.isArray(troubled) ? troubled : troubled.keys());
  const marks = [];
  for (const building of buildings.list()) {
    const { id, kind } = building;
    const quest = quests.get(id);
    let type;
    if (brokenIds.has(id)) type = 'broken';
    else if (quest) type = quest.done ? 'done' : 'quest';
    else if (troubledIds.has(id)) type = 'trouble';
    else continue;
    const resident = quest?.resident ?? homeResidents.get(id);
    const label = type !== 'broken' && resident ? `${resident.name}さんの 家` : toolNames[kind];
    const base = footprint(building);
    const xs = base.map(cell => cell.x);
    const zs = base.map(cell => cell.z);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2;
    const z = (Math.min(...zs) + Math.max(...zs)) / 2;
    marks.push({ id, type, icon: icons[type], label, x, z });
  }
  return marks;
}

export function pickOnMap({ marks, buildings, x, z, near }) {
  const distance = point => Math.hypot(point.x - x, point.z - z);
  let id = null;
  let closest = Infinity;
  for (const mark of marks) {
    const length = distance(mark);
    if (length <= near && length < closest) {
      id = mark.id;
      closest = length;
    }
  }
  if (id !== null) return id;
  for (const building of buildings.list()) {
    if (building.kind === 'tree' || building.kind === 'flower') continue;
    const length = Math.min(...footprint(building).map(distance));
    if (length <= near && length < closest) {
      id = building.id;
      closest = length;
    }
  }
  return id;
}
