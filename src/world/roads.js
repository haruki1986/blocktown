const directions = [[0, -1], [1, 0], [0, 1], [-1, 0]];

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
