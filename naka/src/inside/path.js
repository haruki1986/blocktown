import { BODY_RADIUS, STEP_HEIGHT, fits, inWater } from './walk.js';

const directions = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const EPS = 1e-7;

export function findPath(surface, bounds, from, to, { limit = 6000 } = {}) {
  const columns = new Map();
  const tx = Math.round(to.x);
  const tz = Math.round(to.z);
  const distance = ({ x, y, z }) => (x - to.x) ** 2 + (y - to.y) ** 2 + (z - to.z) ** 2;

  function nodesAt(x, z) {
    if (x < bounds.x0 || x > bounds.x1 || z < bounds.z0 || z > bounds.z1) return [];
    const key = `${x},${z}`;
    if (!columns.has(key)) {
      const nodes = [];
      for (const y of surface.levels(x, z)) {
        const point = { x, y, z };
        if (!fits(surface, bounds, point)) continue;
        const shape = surface.shapeAt(x, Math.floor(y) + 1, z);
        const ramp = shape?.rise && surface.topAt(shape, x, z) === y ? shape : null;
        const h = Math.abs(x - tx) + Math.abs(z - tz);
        nodes.push({ point, ramp, h, cost: inWater(surface, point) ? 3 : 1, g: Infinity, prev: null, done: false });
      }
      columns.set(key, nodes);
    }
    return columns.get(key);
  }

  const heightAt = ({ point, ramp }, x, z) => ramp ? surface.topAt(ramp, x, z) : point.y;

  function closestLevel({ x, y, z }) {
    let best;
    let gap = Infinity;
    for (const node of nodesAt(Math.round(x), Math.round(z))) {
      const dy = Math.abs(heightAt(node, x, z) - y);
      if (dy < gap) {
        best = node;
        gap = dy;
      }
    }
    return gap <= STEP_HEIGHT + EPS ? best : null;
  }

  const start = closestLevel(from);
  if (!start) return { points: [], reached: false };
  const goal = closestLevel(to);
  start.g = 0;
  // 道のりの見つもりは整数なので、見つもりごとの箱に入れ、小さい箱から出す。
  const boxes = [];
  const add = node => (boxes[node.g + node.h] ??= []).push(node);
  add(start);
  let best = start;
  let bestDistance = distance(start.point);
  let reached = false;

  for (let box = start.h, visited = 0; visited < limit && box < boxes.length;) {
    const current = boxes[box]?.pop();
    if (!current) {
      box++;
      continue;
    }
    if (current.done) continue;
    current.done = true;
    visited++;
    if (current === goal) {
      best = current;
      reached = true;
      break;
    }
    const { x, z } = current.point;
    for (const [dx, dz] of directions) {
      const mx = x + dx / 2;
      const mz = z + dz / 2;
      const height = heightAt(current, mx, mz);
      for (const next of nodesAt(x + dx, z + dz)) {
        const g = current.g + next.cost;
        if (next.done || g >= next.g || Math.abs(height - heightAt(next, mx, mz)) > STEP_HEIGHT + EPS) continue;
        if ([-BODY_RADIUS, 0, BODY_RADIUS].some(offset => {
          const x = mx + dx * offset;
          const z = mz + dz * offset;
          const y = Math.max(heightAt(current, x, z), heightAt(next, x, z));
          return !fits(surface, bounds, { x, y, z });
        })) continue;
        next.g = g;
        next.prev = current;
        add(next);
        const remaining = distance(next.point);
        if (remaining < bestDistance) {
          best = next;
          bestDistance = remaining;
        }
      }
    }
  }

  const points = [];
  for (let node = best; node; node = node.prev) points.push(node.point);
  return { points: points.reverse(), reached };
}
