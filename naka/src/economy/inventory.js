export const ITEM_LIMIT = 200;

function itemCount(town, item) {
  return Object.hasOwn(town.items, item) ? town.items[item] : 0;
}

export function missing(town, cost) {
  const shortages = [];
  for (const [item, n] of Object.entries(cost)) {
    const count = item === 'money' ? town.money : itemCount(town, item);
    if (count < n) shortages.push({ item, need: n - count });
  }
  return shortages;
}

export function canAfford(town, cost) {
  return missing(town, cost).length === 0;
}

export function pay(town, cost) {
  if (!canAfford(town, cost)) return false;
  for (const [item, n] of Object.entries(cost)) {
    if (item === 'money') town.money -= n;
    else if (n > 0) town.items[item] -= n;
  }
  return true;
}

export function addItem(town, item, n) {
  const count = itemCount(town, item);
  const added = Math.min(n, ITEM_LIMIT - count);
  if (added > 0) Object.defineProperty(town.items, item, {
    value: count + added, writable: true, enumerable: true, configurable: true,
  });
  return Math.max(0, added);
}

export function refund(town, cost) {
  for (const [item, n] of Object.entries(cost)) {
    if (item === 'money') town.money += n;
    else addItem(town, item, n);
  }
}
