import { addItem, missing, pay, refund } from './inventory.js';
import { LEVELS } from '../town/progress.js';

export function recipesFor(station, level, recipes, buildings) {
  const unlockedAt = Object.keys(LEVELS).find(key => LEVELS[key].unlock?.includes(station));
  const stationLevel = buildings?.[station]?.level ?? Number(unlockedAt ?? Infinity);
  return recipes.filter(recipe => recipe.station === station && (recipe.level ?? stationLevel) <= level);
}

/** @param {Record<string,string>} [names] 素材の id → 画面に出す名前（ふりがなの書き方を外したもの） */
export function startCraft(town, buildingId, recipe, names = {}) {
  if (town.crafts.some(craft => craft.buildingId === buildingId)) return 'いま 作って いるよ';
  const [shortage] = missing(town, recipe.in);
  if (shortage) return `${names[shortage.item] ?? shortage.item}が たりないよ`;
  pay(town, recipe.in);
  town.crafts.push({ buildingId, recipeId: recipe.id, left: recipe.seconds });
  return null;
}

export function tickCraft(town, recipes, seconds, working) {
  if (!Number.isFinite(seconds) || seconds <= 0) return [];
  const events = [];
  town.crafts = town.crafts.filter(craft => {
    if (working && !working.has(craft.buildingId)) return true;
    craft.left -= seconds;
    if (craft.left > 0) return true;

    const recipe = recipes.find(({ id }) => id === craft.recipeId);
    if (!recipe) return false;
    for (const [item, n] of Object.entries(recipe.out)) {
      addItem(town, item, n);
      town.made[item] = (town.made[item] ?? 0) + n;
    }
    events.push({ type: 'crafted', buildingId: craft.buildingId, recipeId: craft.recipeId });
    return false;
  });
  return events;
}

export function cancelCrafts(town, buildingId, recipes) {
  town.crafts = town.crafts.filter(craft => {
    if (craft.buildingId !== buildingId) return true;
    const recipe = recipes.find(({ id }) => id === craft.recipeId);
    if (recipe) refund(town, recipe.in);
    return false;
  });
}
