const directions = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// The mask uses north, east, south, west in order from the lowest bit.
const layouts = [
  ['single', 0], ['end', 0], ['end', 1], ['corner', 0],
  ['end', 2], ['straight', 0], ['corner', 1], ['tee', 1],
  ['end', 3], ['corner', 3], ['straight', 1], ['tee', 0],
  ['corner', 2], ['tee', 3], ['tee', 2], ['cross', 0],
];

function rampDirection(world, x, y, z) {
  if (world.get(x, y + 1, z)) return null;
  const index = directions.findIndex(([dx, dz]) => world.get(x + dx, y + 1, z + dz)?.kind === 'road');
  return index === -1 ? null : index;
}

function connects(world, x, y, z, direction) {
  const [dx, dz] = directions[direction];
  const nx = x + dx;
  const nz = z + dz;
  if (world.get(nx, y, nz)?.kind === 'road') {
    const ramp = rampDirection(world, nx, y, nz);
    // A same-height road can join a ramp at its low end.
    return ramp === null || ramp === direction;
  }
  return world.get(nx, y - 1, nz)?.kind === 'road'
    && rampDirection(world, nx, y - 1, nz) === (direction + 2) % 4;
}

/** Returns the road layout, clockwise quarter turns and uphill direction. */
export function roadShape(world, x, y, z) {
  const ramp = rampDirection(world, x, y, z);
  if (ramp !== null) return { shape: 'ramp', turns: ramp, ramp };

  let mask = 0;
  for (let direction = 0; direction < directions.length; direction++) {
    if (connects(world, x, y, z, direction)) mask |= 1 << direction;
  }
  const [shape, turns] = layouts[mask];
  return { shape, turns, ramp };
}
