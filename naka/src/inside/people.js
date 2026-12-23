import { cadence, residents } from './characters.js';

const limit = 12;
// 街の住民は1秒に1マス歩く。
const pace = cadence(1);

export function characterFor(residentId) {
  return residents[Number(residentId.slice(1)) % limit] ?? residents[0];
}

export function createCrowd(surface, shirtOf = () => undefined) {
  const poses = new Map();

  function update(walkers, player, dt) {
    const time = Math.max(0, Math.min(dt, 0.1));
    const ease = 1 - Math.exp(-9 * time);
    const turn = 1 - Math.exp(-4 * time);
    const present = new Set();
    const nearby = [];
    for (const { id, from, to, t, turns = 0 } of walkers) {
      present.add(id);
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const x = from.x + dx * t;
      const z = from.z + dz * t;
      const distance = (x - player.x) ** 2 + (z - player.z) ** 2;
      nearby.push({ id, from, to, t, turns, x, z, dx, dz, distance });
    }
    for (const id of poses.keys()) {
      if (!present.has(id)) poses.delete(id);
    }
    nearby.sort((a, b) => a.distance - b.distance);
    return nearby.slice(0, limit).map(({ id, from, to, t, turns, x, z, dx, dz }) => {
      const heading = dx || dz ? Math.atan2(-dx, -dz) : null;
      let pose = poses.get(id);
      if (!pose) {
        // 家の前に立つ人は、ドアを背にする。
        pose = { facing: heading ?? Math.PI - turns * Math.PI / 2, phase: 0, amount: 0 };
        poses.set(id, pose);
      }
      if (heading !== null) {
        const difference = heading - pose.facing;
        pose.facing += Math.atan2(Math.sin(difference), Math.cos(difference)) * turn;
      }
      const moving = heading !== null && t < 1;
      if (moving) pose.phase += time * pace;
      pose.amount += ((moving ? 0.72 : 0) - pose.amount) * ease;
      const y = surface.floorUnder(x, z, Math.max(from.y, to.y) + 0.3);
      return { id, character: characterFor(id), shirt: shirtOf(id), x, y, z, ...pose };
    });
  }

  return { update };
}
