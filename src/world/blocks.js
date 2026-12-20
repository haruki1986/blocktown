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
  millDeck: { label: '木の台', solid: true, placeable: false },
  millWall: { label: '木のかべ', solid: true, placeable: false },
  millRoof: { label: '木の屋根', solid: true, placeable: false, height: 0.35 },
  logStack: { label: '丸太の山', solid: true, placeable: false, height: 0.7 },
  quarryBase: { label: '石の台', solid: true, placeable: false },
  cranePost: { label: 'クレーンのはしら', solid: true, placeable: false, width: 0.3 },
  craneArm: { label: 'クレーンのうで', solid: true, placeable: false, height: 0.25, depth: 0.35 },
  clayRim: { label: 'ねん土のふち', solid: true, placeable: false, height: 0.45 },
  clayBasin: { label: 'ねん土のあな', solid: true, placeable: false, height: 0.15 },
  sandBed: { label: 'すなの台', solid: true, placeable: false, height: 0.25 },
  sandPile: { label: 'すなの山', solid: true, placeable: false, height: 0.8, width: 0.85 },
  kilnBrick: { label: 'れんがのかまど', solid: true, placeable: false },
  kilnFlue: { label: 'えんとつ', solid: true, placeable: false, height: 0.6, width: 0.45 },
  workTable: { label: '作業台', solid: true, placeable: false, height: 0.75 },
  schoolWall: { label: '学校のかべ', solid: true, placeable: false },
  schoolDoor: { label: '学校のドア', solid: true, placeable: false },
  schoolWindow: { label: '学校のまど', solid: true, placeable: false },
  schoolClock: { label: '時計', solid: true, placeable: false },
  schoolRoof: { label: '学校の屋根', solid: true, placeable: false, height: 0.4 },
};

export const MAX_HEIGHT = 18;
export const STACK_LIMIT = 8;

export function isKind(kind) {
  return typeof kind === 'string' && Object.hasOwn(BLOCKS, kind);
}
