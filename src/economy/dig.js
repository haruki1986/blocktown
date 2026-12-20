import { addItem } from './inventory.js';

export const PICK_MAX = 10;
export const PICK_SECONDS = 20;
export const FIND_EVERY = 5;
export const ORE_EVERY = 3;

export function canDig(world, x, y, z) {
  return y >= 1 && world.get(x, y, z)?.kind === 'rock';
}

export function dig(town, world, x, y, z, finds) {
  if (town.pick === 0) return { ok: false, reason: 'tired' };
  if (!canDig(world, x, y, z)) return { ok: false, reason: 'notRock' };

  world.remove(x, y, z);
  town.pick--;
  town.dug++;
  const items = {};
  if (addItem(town, 'stone', 1)) items.stone = 1;
  if (town.dug % ORE_EVERY === 0 && addItem(town, 'ironore', 1)) items.ironore = 1;

  const found = town.dug % FIND_EVERY === 0
    ? finds.find(({ id }) => !town.found.includes(id))?.id ?? null
    : null;
  if (found !== null) town.found.push(found);
  return { ok: true, items, found };
}

export function restPick(town, seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return false;
  if (town.pick === PICK_MAX) {
    town.pickClock = 0;
    return false;
  }
  const clock = town.pickClock + seconds;
  const recovered = Math.min(PICK_MAX - town.pick, Math.floor(clock / PICK_SECONDS));
  town.pick += recovered;
  town.pickClock = town.pick === PICK_MAX ? 0 : clock % PICK_SECONDS;
  return recovered > 0;
}
