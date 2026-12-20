const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const towerFloors = 5;
export const NEW_BUILDING_KINDS = Object.freeze(/** @type {const} */ (
  ['sawmill', 'quarry', 'claypit', 'sandpit', 'kiln', 'workbench', 'school',
    'farm', 'fishport', 'ranch', 'orchard', 'apiary', 'flower',
    'mine', 'brickworks', 'glassworks', 'bakery', 'saltpan',
    'gomibako', 'collection', 'recycle', 'busstop', 'signal', 'levee', 'pond',
    'hospital', 'purifier', 'thermal', 'solar', 'windmill']
));

const farmCrops = ['farmSprout', 'farmLeaf', 'farmRipe'];
const flowerColors = ['flowerPink', 'flowerGold', 'flowerBlue'];
const factoryRoofs = { brickworks: 'brickworksRoof', glassworks: 'glassworksRoof', bakery: 'bakeryRoof' };

function flowerKind(id) {
  let color = 0;
  for (const char of id) color = (color + char.codePointAt(0)) % flowerColors.length;
  return flowerColors[color];
}

/** @typedef {'house'|'tree'|'tower'|'shop'|'park'|typeof NEW_BUILDING_KINDS[number]} BuildingKind */

/**
 * @param {BuildingKind} kind
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} turns
 * @param {{id?: string, stage?: 0|1|2}} [options]
 * @returns {import('./world.js').Block[]}
 */
export function structureBlocks(kind, x, y, z, turns, { id = '', stage = 0 } = {}) {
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
    case 'sawmill':
      add(0, 0, 0, 'millDeck');
      add(1, 0, 0, 'logStack');
      for (const dx of [0, 1]) {
        add(dx, 0, -1, 'millWall');
        add(dx, 1, -1, 'millRoof');
      }
      break;
    case 'quarry':
      for (const dz of [0, -1]) {
        for (const dx of [0, 1]) add(dx, 0, dz, 'quarryBase');
      }
      add(1, 1, -1, 'cranePost');
      add(1, 2, -1, 'craneArm');
      break;
    case 'claypit':
      add(0, 0, 0, 'clayRim');
      add(1, 0, 0, 'clayBasin');
      add(0, 0, -1, 'clayRim');
      add(1, 0, -1, 'clayRim');
      break;
    case 'sandpit':
      add(0, 0, 0, 'sandBed');
      add(1, 0, 0, 'sandBed');
      add(0, 0, -1, 'sandBed');
      add(1, 0, -1, 'sandPile');
      break;
    case 'kiln':
      add(0, 0, 0, 'kilnBrick');
      add(0, 1, 0, 'kilnFlue');
      break;
    case 'workbench':
      add(0, 0, 0, 'workTable');
      break;
    case 'school':
      for (const dz of [0, -1, -2]) {
        for (const dx of [-1, 0, 1, 2]) {
          const entrance = dz === 0 && dx === 0;
          add(dx, 0, dz, entrance ? 'schoolDoor' : 'schoolWall');
          add(dx, 1, dz, entrance ? 'schoolClock' : 'schoolWindow');
          if (dz === -1) add(dx, 2, dz, 'schoolRoof');
        }
      }
      break;
    case 'farm':
      for (const dz of [-1, 0, 1]) {
        for (const dx of [-1, 0, 1]) add(dx, 0, dz, dx === 0 ? 'farmSoil' : farmCrops[stage]);
      }
      break;
    case 'fishport':
      for (const dx of [0, 1]) {
        add(dx, 0, 0, 'portDeck');
        add(dx, 0, -1, 'portHut');
        add(dx, 1, -1, 'portRoof');
      }
      break;
    case 'ranch': {
      const rails = turns % 2 === 0 ? ['ranchRailX', 'ranchRailZ'] : ['ranchRailZ', 'ranchRailX'];
      add(0, 0, 0, 'ranchGrass');
      for (const side of [-1, 1]) {
        add(0, 0, side, rails[0]);
        add(side, 0, 0, rails[1]);
        for (const dz of [-1, 1]) add(side, 0, dz, 'ranchPost');
      }
      break;
    }
    case 'orchard':
      for (const dz of [0, -1]) {
        for (const dx of [0, 1]) {
          add(dx, 0, dz, 'orchardSoil');
          if (dx + dz !== 0) continue;
          add(dx, 1, dz, 'orchardTrunk');
          add(dx, 2, dz, 'orchardFruit');
        }
      }
      break;
    case 'apiary':
      add(0, 0, 0, 'beeBox');
      break;
    case 'flower':
      add(0, 0, 0, flowerKind(id));
      break;
    case 'mine':
      add(0, 0, 0, 'mineTrack');
      add(1, 0, 0, 'mineCart');
      add(0, 0, -1, 'minePortal');
      add(1, 0, -1, 'millWall');
      add(0, 1, -1, 'mineCap');
      add(1, 1, -1, 'mineCap');
      break;
    case 'brickworks':
    case 'glassworks':
    case 'bakery':
      for (const dz of [0, -1]) {
        for (const dx of [-1, 0, 1]) {
          add(dx, 0, dz, dz === 0 && dx === 0 ? 'factoryDoor' : 'factoryWall');
          add(dx, 1, dz, dz === 0 ? 'factoryWindow' : 'factoryWall');
          add(dx, 2, dz, factoryRoofs[kind]);
        }
      }
      add(1, 3, -1, 'factoryChimney');
      break;
    case 'saltpan':
      for (const dz of [-1, 0, 1]) {
        for (const dx of [-1, 0, 1]) {
          add(dx, 0, dz, dx === 0 && dz === 0 ? 'saltBasin' : 'saltRim');
        }
      }
      break;
    case 'gomibako':
      add(0, 0, 0, 'binBody');
      break;
    case 'collection':
      for (const dz of [0, -1]) {
        for (const dx of [0, 1]) {
          add(dx, 0, dz, dz === 0 ? 'collectionGarage' : 'collectionWall');
          add(dx, 1, dz, 'collectionRoof');
        }
      }
      break;
    case 'recycle':
      for (const dz of [0, -1]) {
        for (const dx of [0, 1, 2]) {
          add(dx, 0, dz, dz === 0 && dx === 1 ? 'recycleDoor' : 'recycleWall');
          add(dx, 1, dz, dz === 0 && dx === 1 ? 'recycleSign' : 'recycleRoof');
        }
      }
      break;
    case 'busstop':
      add(0, 0, 0, 'trafficPost');
      add(0, 1, 0, 'busstopRoof');
      break;
    case 'signal':
      add(0, 0, 0, 'trafficPost');
      add(0, 1, 0, 'signalBox');
      break;
    case 'levee':
      add(0, 0, 0, 'leveeBank');
      break;
    case 'pond':
      for (const dz of [-1, 0, 1]) {
        for (const dx of [-1, 0, 1]) {
          add(dx, 0, dz, dx === 0 && dz === 0 ? 'pondWater' : 'pondRim');
        }
      }
      break;
    case 'hospital':
      for (const dz of [0, -1]) {
        for (const dx of [-1, 0, 1]) {
          add(dx, 0, dz, dz === 0 && dx === 0 ? 'hospitalDoor' : 'hospitalWall');
          add(dx, 1, dz, dz === 0 && dx === 0 ? 'hospitalSign' : 'hospitalRoof');
        }
      }
      break;
    case 'purifier':
      add(0, 0, 0, 'purifierTank');
      add(1, 0, 0, 'purifierBase');
      add(0, 0, -1, 'purifierBase');
      add(1, 0, -1, 'purifierHut');
      add(1, 1, -1, 'hospitalRoof');
      break;
    case 'thermal':
      for (const dz of [-1, 0, 1]) {
        for (const dx of [-1, 0, 1]) {
          add(dx, 0, dz, 'thermalWall');
          add(dx, 1, dz, dx === 1 && dz === -1 ? 'thermalChimneyBase' : 'thermalRoof');
        }
      }
      add(1, 2, -1, 'thermalChimneyBase');
      add(1, 3, -1, 'thermalChimney');
      break;
    case 'solar':
      add(0, 0, 0, 'solarPanel');
      break;
    case 'windmill':
      for (let dy = 0; dy < 3; dy++) add(0, dy, 0, 'windPost');
      add(0, 3, 0, 'windRotor');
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
