const radius = 0.45;
const height = 1.5;

export function pickPerson({ origin, direction }, people, blockDistance = Infinity) {
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (!length) return null;
  const dx = direction.x / length;
  const dy = direction.y / length;
  const dz = direction.z / length;
  const across = dx * dx + dz * dz;
  let nearest = blockDistance + 0.5;
  let id = null;

  for (const person of people) {
    const x = origin.x - person.x;
    const y = origin.y - person.y;
    const z = origin.z - person.z;
    const offset = x * x + z * z - radius * radius;
    let start = 0;
    let end = nearest;
    if (across > 0) {
      const along = x * dx + z * dz;
      const square = along * along - across * offset;
      if (square < 0) continue;
      const root = Math.sqrt(square);
      start = Math.max(start, (-along - root) / across);
      end = Math.min(end, (-along + root) / across);
    } else if (offset > 0) continue;

    if (dy !== 0) {
      const bottom = -y / dy;
      const top = (height - y) / dy;
      start = Math.max(start, Math.min(bottom, top));
      end = Math.min(end, Math.max(bottom, top));
    } else if (y < 0 || y > height) continue;

    if (start > end || (id !== null && start === nearest)) continue;
    nearest = start;
    id = person.id;
  }
  return id;
}
