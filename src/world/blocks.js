export const BLOCKS = {
  ground: { label: '地面', solid: true, placeable: false },
  grass: { label: '草', solid: true, placeable: true },
  soil: { label: '土', solid: true, placeable: false },
  road: { label: '道', solid: true, placeable: true },
  water: { label: '水', solid: false, placeable: true },
  wall: { label: 'かべ', solid: true, placeable: false },
  window: { label: 'まど', solid: true, placeable: false },
  door: { label: 'ドア', solid: true, placeable: false },
  roof: { label: '屋根', solid: true, placeable: false },
  trunk: { label: '木のみき', solid: true, placeable: false },
  leaves: { label: '葉', solid: true, placeable: false },
  tower: { label: 'ビル', solid: true, placeable: false },
  towerCap: { label: 'ビルの屋上', solid: true, placeable: false },
  shopWall: { label: 'お店のかべ', solid: true, placeable: false },
  awning: { label: 'お店ののき', solid: true, placeable: false },
  parkGrass: { label: '公園の草', solid: true, placeable: false },
  bench: { label: 'ベンチ', solid: true, placeable: false },
  rock: { label: '岩', solid: true, placeable: false },
  sand: { label: 'すな', solid: true, placeable: false },
};

export const MAX_HEIGHT = 18;
export const STACK_LIMIT = 8;

export function isKind(kind) {
  return typeof kind === 'string' && Object.hasOwn(BLOCKS, kind);
}
