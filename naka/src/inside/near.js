import { footprint } from '../world/structures.js';

export function buildingActions({ kind, broken, usable, ripe, station }) {
  const actions = [];
  if (broken) actions.push('repair');
  if (usable && ripe) actions.push('harvest');
  if (usable && station) actions.push('craft');
  if (kind !== 'tree' && kind !== 'flower') actions.push('turn');
  return actions;
}

export function buildingAhead({ player, yaw, buildings, actionsOf }) {
  const dx = Math.sin(yaw);
  const dz = -Math.cos(yaw);
  let nearest = null;
  let nearestDistance = Infinity;
  for (const building of buildings.list()) {
    if (Math.abs(building.y - 1 - player.y) > 3) continue;
    let distance = Infinity;
    let direction = -Infinity;
    for (const { x, z } of footprint(building)) {
      const px = x - player.x;
      const pz = z - player.z;
      const length = Math.hypot(px, pz);
      const forward = px * dx + pz * dz;
      if (length < distance || (length === distance && forward > direction)) {
        distance = length;
        direction = forward;
      }
    }
    if (distance > 3 || distance >= nearestDistance) continue;
    if (distance > 1.5 && direction < distance * 0.5 - 1e-7) continue;
    if (!actionsOf(building).some(action => action !== 'turn')) continue;
    nearest = building;
    nearestDistance = distance;
  }
  return nearest;
}
