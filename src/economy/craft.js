import { addItem, missing, pay, refund } from './inventory.js';

/** @param {Record<string,string>} [names] 素材の id → 画面に出す名前（ふりがなの書き方を外したもの） */
export function startCraft(town, buildingId, recipe, names = {}) {
  if (town.crafts.some(craft => craft.buildingId === buildingId)) return 'いま 作って いるよ';
  const [shortage] = missing(town, recipe.in);
  if (shortage) return `${names[shortage.item] ?? shortage.item}が たりないよ`;
  pay(town, recipe.in);
  town.crafts.push({ buildingId, recipeId: recipe.id, left: recipe.seconds });
  return null;
}

export function tickCraft(town, recipes, seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return [];
  const events = [];
  town.crafts = town.crafts.filter(craft => {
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
