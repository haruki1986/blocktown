const directions = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const cellKey = ({ x, y, z }) => `${x},${y},${z}`;

// The mask uses north, east, south, west in order from the lowest bit.
const layouts = [
  ['single', 0], ['end', 0], ['end', 1], ['corner', 0],
  ['end', 2], ['straight', 0], ['corner', 1], ['tee', 1],
  ['end', 3], ['corner', 3], ['straight', 1], ['tee', 0],
  ['corner', 2], ['tee', 3], ['tee', 2], ['cross', 0],
];

export function roadLayout(mask) {
  return layouts[mask];
}

function rampDirection(world, x, y, z) {
  if (world.get(x, y + 1, z)) return null;
  const index = directions.findIndex(([dx, dz]) => world.get(x + dx, y + 1, z + dz)?.kind === 'road');
  return index === -1 ? null : index;
}

function connects(world, x, y, z, direction, allowLower = true) {
  const [dx, dz] = directions[direction];
  const nx = x + dx;
  const nz = z + dz;
  if (world.get(nx, y, nz)?.kind === 'road') {
    const ramp = rampDirection(world, nx, y, nz);
    // Same-height roads can join a ramp at its low end or either side.
    return ramp !== (direction + 2) % 4;
  }
  return allowLower && world.get(nx, y - 1, nz)?.kind === 'road'
    && rampDirection(world, nx, y - 1, nz) === (direction + 2) % 4;
}

/** Returns the road cells at the ends of this road's markings. */
export function roadNeighbors(world, x, y, z) {
  if (world.get(x, y, z)?.kind !== 'road') return [];

  const ramp = rampDirection(world, x, y, z);
  const neighbors = [];
  for (const [direction, [dx, dz]] of directions.entries()) {
    const nx = x + dx;
    const nz = z + dz;
    if (direction === ramp) {
      neighbors.push({ x: nx, y: y + 1, z: nz });
    } else if (connects(world, x, y, z, direction, ramp === null)) {
      const sameHeight = world.get(nx, y, nz)?.kind === 'road';
      neighbors.push({ x: nx, y: sameHeight ? y : y - 1, z: nz });
    }
  }
  return neighbors;
}

/** Returns the cell keys reachable from the starting road. */
export function roadNetwork(world, start) {
  const visited = new Set();
  if (world.get(start.x, start.y, start.z)?.kind !== 'road') return visited;

  const pending = [start];
  visited.add(cellKey(start));
  while (pending.length) {
    const { x, y, z } = pending.pop();
    for (const neighbor of roadNeighbors(world, x, y, z)) {
      const key = cellKey(neighbor);
      if (visited.has(key)) continue;
      visited.add(key);
      pending.push(neighbor);
    }
  }
  return visited;
}

/** Returns roads along the sides of the building's lowest cells. */
export function frontRoads(world, cells) {
  const roads = new Map();
  for (const { x, y, z } of cells) {
    for (const [direction, [dx, dz]] of directions.entries()) {
      const nx = x + dx;
      const nz = z + dz;
      const sameHeight = world.get(nx, y, nz)?.kind === 'road';
      if (sameHeight || connects(world, x, y, z, direction)) {
        const road = { x: nx, y: sameHeight ? y : y - 1, z: nz };
        roads.set(cellKey(road), road);
      }
      // Buildings on the river stand one level below the banks and bridges.
      if (y === 0 && world.get(nx, 1, nz)?.kind === 'road') {
        const road = { x: nx, y: 1, z: nz };
        roads.set(cellKey(road), road);
      }
    }
  }
  return [...roads.values()];
}

/** Returns the road layout, clockwise quarter turns and ramp-local entries when uphill. */
export function roadShape(world, x, y, z) {
  const ramp = rampDirection(world, x, y, z);
  if (ramp !== null) {
    let entries = 1;
    for (let side = 1; side < directions.length; side++) {
      const direction = (ramp + side) % directions.length;
      if (connects(world, x, y, z, direction, false)) entries |= 1 << side;
    }
    return { shape: 'ramp', turns: ramp, ramp, entries };
  }

  let mask = 0;
  for (let direction = 0; direction < directions.length; direction++) {
    if (connects(world, x, y, z, direction)) mask |= 1 << direction;
  }
  const [shape, turns] = roadLayout(mask);
  return { shape, turns, ramp };
}
