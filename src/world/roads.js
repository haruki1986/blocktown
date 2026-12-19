const directions = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// The mask uses north, east, south, west in order from the lowest bit.
const layouts = [
  ['single', 0], ['end', 0], ['end', 1], ['corner', 0],
  ['end', 2], ['straight', 0], ['corner', 1], ['tee', 1],
  ['end', 3], ['corner', 3], ['straight', 1], ['tee', 0],
  ['corner', 2], ['tee', 3], ['tee', 2], ['cross', 0],
];

/** Returns the road layout and clockwise quarter turns from its base orientation. */
export function roadShape(world, x, y, z) {
  let mask = 0;
  for (const [index, [dx, dz]] of directions.entries()) {
    if (world.get(x + dx, y, z + dz)?.kind === 'road') mask |= 1 << index;
  }
  const [shape, turns] = layouts[mask];
  return { shape, turns };
}
