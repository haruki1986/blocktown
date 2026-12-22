import { createTown, moveIn } from '../town/residents.js';
import { Buildings } from './buildings.js';
import { WATER_RANGE } from './water.js';
import { World } from './world.js';

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/** @param {number} seed */
export function createStartTown(seed) {
  const rand = seededRandom(seed);
  const roll = limit => Math.floor(rand() * limit);
  const world = new World({ x0: 0, z0: 0, x1: 31, z1: 31 });
  const buildings = new Buildings(world);
  const riverX = 14 + roll(3);
  const riverWidth = 2 + roll(2);

  for (let z = 0; z <= world.bounds.z1; z++) {
    for (let x = 0; x <= world.bounds.x1; x++) {
      if (x >= riverX && x < riverX + riverWidth) {
        world.set({ x, y: 0, z, kind: 'water', water: { level: WATER_RANGE + 1, source: true } });
      } else {
        const sandyBank = (x === riverX - 1 && z >= 8 && z <= 12)
          || (x === riverX + riverWidth && z >= 3 && z <= 6);
        world.set({ x, y: 0, z, kind: sandyBank ? 'sand' : 'ground' });
      }
    }
  }

  const baseRadius = 6;
  const hillX = Math.min(
    world.bounds.x1 - baseRadius,
    Math.max(24 + roll(3), riverX + riverWidth + baseRadius),
  );
  const hillZ = 10 + roll(12);
  const hillHeight = 4 + roll(2);
  for (let y = 1; y <= hillHeight; y++) {
    const radius = baseRadius - (y - 1);
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.hypot(dx, dz) > radius) continue;
        world.set({ x: hillX + dx, y, z: hillZ + dz, kind: 'rock' });
      }
    }
  }

  // Sample spaced sites without replacement so full tree shapes can fit.
  const forestSites = [];
  for (let z = 3; z <= 28; z += 5) {
    for (const x of [2, 5, 8]) forestSites.push({ x, z });
  }
  const treeCount = 8 + roll(5);
  for (let i = 0; i < treeCount; i++) {
    const [{ x, z }] = forestSites.splice(roll(forestSites.length), 1);
    buildings.place('tree', x, 1, z, roll(4));
  }
  const house = buildings.place('house', 11, 1, 6 + roll(20), roll(4));
  const town = createTown({ x0: riverX, x1: riverX + riverWidth - 1 });
  moveIn(town, house, rand);

  return { world, buildings, town };
}
