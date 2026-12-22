import { frontRoads, roadNeighbors } from '../world/roads.js';
import { footprint } from '../world/structures.js';
import { DAY_SECONDS } from './weather.js';

const front = [[0, 1], [-1, 0], [0, -1], [1, 0]];
const walkRadius = 8;
const cellKey = ({ x, y, z }) => `${x},${y},${z}`;

export function startCell(world, home) {
  const [road] = frontRoads(world, footprint(home));
  if (road) return road;
  const [dx, dz] = front[home.turns];
  return { x: home.x + dx, y: home.y, z: home.z + dz };
}

export function nextCell(world, cell, home, rand = Math.random) {
  const neighbors = roadNeighbors(world, cell.x, cell.y, cell.z);
  if (!neighbors.length) return cell;
  const base = footprint(home);
  const nearby = neighbors.filter(({ x, z }) => base.some(origin =>
    Math.max(Math.abs(x - origin.x), Math.abs(z - origin.z)) <= walkRadius));
  return nearby.length ? nearby[Math.floor(rand() * nearby.length)] : cell;
}

export function commuteRoute(world, home, workplace) {
  const starts = frontRoads(world, footprint(home));
  const targets = new Set(frontRoads(world, footprint(workplace)).map(cellKey));
  if (!starts.length || !targets.size) return null;

  const pending = starts.map(cell => ({ cell, previous: null }));
  const visited = new Set(starts.map(cellKey));
  for (let i = 0; i < pending.length; i++) {
    const current = pending[i];
    const { x, y, z } = current.cell;
    if (targets.has(cellKey(current.cell))) {
      const route = [];
      for (let step = current; step; step = step.previous) route.push(step.cell);
      return route.reverse();
    }
    for (const cell of roadNeighbors(world, x, y, z)) {
      const key = cellKey(cell);
      if (visited.has(key)) continue;
      // A commute uses the same road in both directions.
      if (!roadNeighbors(world, cell.x, cell.y, cell.z).some(neighbor => cellKey(neighbor) === cellKey(current.cell))) continue;
      visited.add(key);
      pending.push({ cell, previous: current });
    }
  }
  return null;
}

export function commuteStep(index, length, clock) {
  return clock % DAY_SECONDS < DAY_SECONDS / 2 ? Math.min(index + 1, length - 1) : Math.max(index - 1, 0);
}
