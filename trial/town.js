import { createStartTown } from '../src/world/terrain.js';
import { cadence, residents } from './characters.js';
import { blockBox, overlaps } from './walk.js';

export const spawn = { x: 11, y: 0.2, z: 12, vy: 0, grounded: true };
export const RESIDENT_RADIUS = 0.25;
export const RESIDENT_HEIGHT = 0.95;

// Walking lanes are parallel where they share a road, and end before a crossing.
const walks = {
  baker: { from: [1.05, 9.76], to: [5.9, 9.76], offset: 1.2 },
  carpenter: { from: [5.9, 10.24], to: [1.05, 10.24], offset: 1.5 },
  teacher: { from: [6.55, 10], to: [10.30, 10], offset: 1.7 },
  doctor: { from: [10.76, 9.24], to: [10.76, 5.05], offset: 0.5 },
  postal: { from: [11.7, 9.76], to: [18, 9.76], offset: 2 },
  sailor: { from: [18, 10.24], to: [11.7, 10.24], offset: 1.1 },
  youth: { from: [10.76, 14.95], to: [10.76, 10.76], offset: 0.4 },
};
const stands = {
  farmer: [8.13, 6, 0.8],
  shopkeeper: [11.1, 7, Math.PI / 2],
  grandpa: [1.18, 11.63, Math.PI * 0.85],
  grandma: [2.79, 11.65, Math.PI * 0.9],
  child: [3.44, 12.15, 0.3],
};
const speed = 0.65;
const heading = (dx, dz) => Math.atan2(-dx, -dz);
const turnToward = (facing, target, dt) => {
  const difference = target - facing;
  return facing + Math.atan2(Math.sin(difference), Math.cos(difference)) * (1 - Math.exp(-4 * dt));
};

export function makeTown() {
  const { world, buildings } = createStartTown(42);
  for (let x = 1; x <= 18; x++) {
    const bridge = world.get(x, 0, 10).kind === 'water';
    world.set({ kind: 'road', x, y: 0, z: 10, bridge });
  }
  for (let z = 5; z <= 15; z++) world.set({ kind: 'road', x: 11, y: 0, z });
  for (let x = 1; x <= 3; x++) {
    for (let z = 11; z <= 13; z++) world.remove(x, 0, z);
  }

  for (const [kind, x, y, z, turns] of [
    ['house', 3, 1, 9, 0],
    ['house', 7, 1, 9, 0],
    ['house', 7, 1, 11, 2],
    ['house', 12, 1, 13, 1],
    ['shop', 12, 1, 7, 1],
    ['park', 2, 0, 12, 0],
    ['tree', 9, 1, 6, 1],
  ]) {
    buildings.place(kind, x, y, z, turns);
  }
  return { world, buildings };
}

export function makeResidents(world) {
  const people = [];
  const routes = [];
  const standing = [];
  for (const character of residents) {
    const { id } = character;
    const route = walks[id];
    const person = { id, character, x: 0, y: 0.2, z: 0, facing: 0, phase: 0, amount: 0 };
    people.push(person);
    if (route) {
      const { from, to, offset } = route;
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
      const dx = (to[0] - from[0]) / length;
      const dz = (to[1] - from[1]) / length;
      const facing = heading(dx, dz);
      person.x = from[0] + dx * offset;
      person.z = from[1] + dz * offset;
      person.facing = facing;
      routes.push({ person, from, dx, dz, length, distance: offset, sign: 1, facing });
    } else {
      const [x, z, facing] = stands[id];
      const floor = world.get(Math.round(x), 0, Math.round(z));
      Object.assign(person, { x, y: blockBox(floor).top, z, facing });
      standing.push({ person, facing });
    }
  }

  // Reused for each route. Check both levels that can overlap a figure on a road,
  // including blocks in the neighboring lane.
  const candidate = { x: 0, y: 0.2, z: 0 };
  function blocked(height) {
    const { x, z } = candidate;
    for (let bx = Math.ceil(x - 0.75); bx <= Math.floor(x + 0.75); bx++) {
      for (let bz = Math.ceil(z - 0.75); bz <= Math.floor(z + 0.75); bz++) {
        for (let by = 1; by <= 2; by++) {
          const block = world.get(bx, by, bz);
          if (block && overlaps(candidate, blockBox(block), RESIDENT_RADIUS, height)) return true;
        }
      }
    }
    return false;
  }

  return (dt, player) => {
    const time = Math.max(0, Math.min(dt, 0.1));
    if (!time) return people;
    const ease = 1 - Math.exp(-9 * time);
    for (const route of routes) {
      const { person, from, length, distance, sign, dx, dz, facing } = route;
      const target = facing + (sign < 0 ? Math.PI : 0);
      let amount = 0;
      if (Math.cos(target - person.facing) > 0.85) {
        const next = distance + sign * time * speed;
        candidate.x = from[0] + dx * next;
        candidate.z = from[1] + dz * next;
        if (next > length || next < 0 || blocked(RESIDENT_HEIGHT * person.character.scale)) {
          route.sign *= -1;
        } else {
          route.distance = next;
          person.x = candidate.x;
          person.z = candidate.z;
          person.phase += time * cadence(speed);
          amount = 0.72;
        }
      }
      person.amount += (amount - person.amount) * ease;
      person.facing = turnToward(person.facing, facing + (route.sign < 0 ? Math.PI : 0), time);
    }
    for (const { person, facing } of standing) {
      let target = facing;
      if (player) {
        const dx = player.x - person.x;
        const dz = player.z - person.z;
        const distance = Math.hypot(dx, dz);
        if (distance > 0.01 && distance <= 2.5) target = heading(dx, dz);
      }
      person.facing = turnToward(person.facing, target, time);
    }
    return people;
  };
}
