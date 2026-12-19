import { frontRoads, roadNeighbors } from '../world/roads.js';
import { footprint } from '../world/structures.js';

const front = [[0, 1], [-1, 0], [0, -1], [1, 0]];
const walkRadius = 8;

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
