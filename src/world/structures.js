const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const towerFloors = 5;

/**
 * @param {'house'|'tree'|'tower'} kind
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
    default:
      throw new TypeError(`Unknown structure kind: ${kind}`);
  }

  return blocks;
}
