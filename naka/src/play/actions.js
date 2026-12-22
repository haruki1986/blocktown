import { BLOCKS, STACK_LIMIT, isKind } from '../world/blocks.js';
import { NEW_BUILDING_KINDS } from '../world/structures.js';
import { canDig } from '../economy/dig.js';

const buildingTools = new Set(['house', 'tree', 'tower', 'shop', 'park', ...NEW_BUILDING_KINDS]);

export const QUIZ_SCENES = { recycle: 'garbage', hospital: 'health', thermal: 'energy' };

export function needsQuiz(kind) {
  return kind === 'tower' || Object.hasOwn(QUIZ_SCENES, kind);
}

export function decideAction({ tool, hit, world, buildings, turnButtonOpen, lastTurns, unlocked }) {
  if (turnButtonOpen) return { type: 'closeTurn' };
  if (!hit) return { type: 'none' };

  const { x, y, z, normal: [nx, ny, nz] } = hit;
  const target = world.get(x, y, z);
  if (!target) return { type: 'none' };

  if (tool === 'dig') {
    if (!canDig(world, x, y, z)) return { type: 'none' };
    if (unlocked && !unlocked.has(tool)) return { type: 'locked', tool };
    return { type: 'dig', x, y, z };
  }

  if (tool === 'erase') {
    if (target.kind === 'rock') return { type: 'none' };
    if (y === 0 && (target.kind === 'ground' || target.kind === 'water' || target.kind === 'sand')) return { type: 'none' };
    const building = buildings.at(x, y, z);
    if (building) return { type: 'eraseBuilding', id: building.id };
    return { type: y === 0 ? 'eraseFloor' : 'eraseBlock', x, y, z };
  }

  if (target.kind === 'road' && ny === 1) return { type: 'none' };

  const onWater = target.kind === 'water';
  if (buildingTools.has(tool)) {
    const building = buildings.at(x, y, z);
    if (building) return { type: 'showTurn', id: building.id };
    if (!onWater && ny !== 1) return { type: 'none' };
    if (unlocked && !unlocked.has(tool)) return { type: 'locked', tool };
    return { type: 'placeBuilding', kind: tool, x, y: onWater ? y : y + 1, z, turns: lastTurns };
  }

  if (!isKind(tool) || !BLOCKS[tool].placeable) return { type: 'none' };
  // A road over the river is a bridge at the height of the banks. The water stays below.
  const bridge = onWater && y === 0 && tool === 'road';
  const next = bridge ? { x, y: 1, z } : onWater ? { x, y, z } : { x: x + nx, y: y + ny, z: z + nz };
  if (next.y > STACK_LIMIT || !world.inBounds(next.x, next.y, next.z)) return { type: 'none' };
  if ((bridge || !onWater) && world.get(next.x, next.y, next.z)) return { type: 'none' };
  if (world.get(next.x, next.y - 1, next.z)?.kind === 'road') return { type: 'none' };
  return { type: 'placeBlock', ...next, kind: tool };
}
