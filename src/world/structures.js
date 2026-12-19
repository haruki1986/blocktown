const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const towerFloors = 5;

/**
 * @param {'house'|'tree'|'tower'|'shop'|'park'} kind
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} turns
 * @returns {import('./world.js').Block[]}
 */
export function structureBlocks(kind, x, y, z, turns) {
  if (!Number.isInteger(turns) || turns < 0 || turns > 3) {
    throw new RangeError('Turns must be an integer from 0 to 3');
  }

  const blocks = [];
  const [cos, sin] = directions[turns];
  const add = (dx, dy, dz, blockKind) => {
    blocks.push({
      x: x + cos * dx - sin * dz,
      y: y + dy,
      z: z + sin * dx + cos * dz,
      kind: blockKind,
    });
  };

  switch (kind) {
    case 'house':
      for (const dz of [0, -1]) {
        const front = dz === 0;
        add(-1, 0, dz, front ? 'window' : 'wall');
        add(0, 0, dz, front ? 'door' : 'wall');
        add(1, 0, dz, front ? 'window' : 'wall');
        for (const dx of [-1, 0, 1]) add(dx, 1, dz, 'roof');
        add(0, 2, dz, 'roof');
      }
      break;
    case 'tree':
      add(0, 0, 0, 'trunk');
      add(0, 1, 0, 'trunk');
      add(0, 2, 0, 'leaves');
      add(0, 3, -1, 'leaves');
      for (const [dx, dz] of directions) add(dx, 2, dz, 'leaves');
      break;
    case 'tower':
      for (let dy = 0; dy < towerFloors; dy++) {
        for (const dz of [0, -1]) {
          for (const dx of [0, 1]) add(dx, dy, dz, 'tower');
        }
      }
      add(0, towerFloors, -1, 'towerCap');
      break;
    case 'shop':
      add(0, 0, 0, 'door');
      for (const dx of [-1, 1]) add(dx, 0, 0, 'window');
      for (const dx of [-1, 0, 1]) {
        add(dx, 0, -1, 'shopWall');
        add(dx, 1, -1, 'shopWall');
        add(dx, 1, 0, 'awning');
        add(dx, 2, -1, 'shopWall');
        add(dx, 2, 0, 'shopWall');
      }
      break;
    case 'park':
      for (const dz of [-1, 0, 1]) {
        for (const dx of [-1, 0, 1]) add(dx, 0, dz, 'parkGrass');
      }
      add(0, 1, 0, 'trunk');
      add(0, 2, 0, 'leaves');
      add(0, 3, 0, 'leaves');
      for (const [dx, dz] of directions) add(dx, 2, dz, 'leaves');
      add(1, 1, 1, 'bench');
      break;
    default:
      throw new TypeError(`Unknown structure kind: ${kind}`);
  }

  return blocks;
}

/** Returns the cells on the building's lowest layer. */
export function footprint({ kind, x, y, z, turns }) {
  return structureBlocks(kind, x, y, z, turns)
    .filter(block => block.y === y)
    .map(({ x, y, z }) => ({ x, y, z }));
}
