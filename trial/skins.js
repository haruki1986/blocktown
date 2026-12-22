import * as THREE from 'three';

const TILES = [
  'grass', 'edge', 'soil', 'water',
  'road', 'wall', 'window', 'roof',
  'brick', 'trunk', 'leaves', 'rock',
  'sand', 'door', 'shopWall', 'planks',
];
const SIZE = 128;
const LINE = [0xff, 0xfd, 0xf4];

function newCanvas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas;
}

// もとの道の絵から、白い線だけを取り出す。
function roadLines(source) {
  const canvas = newCanvas(source.width);
  const context = canvas.getContext('2d');
  context.drawImage(source, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < image.data.length; i += 4) {
    const far = LINE.some((value, c) => Math.abs(image.data[i + c] - value) > 40);
    if (far) image.data[i + 3] = 0;
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

export async function applySkin(materials) {
  const sheet = new Image();
  sheet.src = new URL('./textures/a.webp', import.meta.url).href;
  try {
    await sheet.decode();
  } catch {
    return false;
  }
  const cell = sheet.naturalWidth / 4;
  const inset = cell * 0.02;

  const tile = kind => {
    const index = TILES.indexOf(kind);
    const canvas = newCanvas(SIZE);
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      sheet, (index % 4) * cell + inset, Math.floor(index / 4) * cell + inset,
      cell - inset * 2, cell - inset * 2, 0, 0, SIZE, SIZE,
    );
    return canvas;
  };
  const toMap = canvas => {
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  };
  const maps = Object.fromEntries(TILES.map(kind => [kind, toMap(tile(kind))]));
  const put = (material, map) => { material.map = map; };

  const [edge, , grass, soil] = materials.grass;
  put(grass, maps.grass);
  put(edge, maps.edge);
  put(soil, maps.soil);
  put(materials.water, maps.water);
  put(materials.wall, maps.wall);
  put(materials.window[4], maps.window);
  put(materials.door[4], maps.door);
  put(materials.roof, maps.roof);
  put(materials.awning, maps.roof);
  put(materials.trunk, maps.trunk);
  put(materials.leaves, maps.leaves);
  put(materials.sand, maps.sand);
  put(materials.shopWall, maps.shopWall);
  put(materials.bench, maps.planks);
  put(materials.parkGrass, maps.grass);
  for (const material of materials.kilnBrick) put(material, maps.brick);

  put(materials.rock[3], maps.rock);
  const rockEdge = newCanvas(SIZE);
  const rockContext = rockEdge.getContext('2d');
  rockContext.drawImage(maps.rock.image, 0, 0);
  rockContext.drawImage(maps.grass.image, 0, 0, SIZE, SIZE * 0.2, 0, 0, SIZE, SIZE * 0.2);
  put(materials.rock[0], toMap(rockEdge));

  const done = new Set();
  for (const [key, faces] of Object.entries(materials)) {
    if (!key.startsWith('road:') || done.has(faces[2])) continue;
    done.add(faces[2]);
    faces[0].color.set('#8d857b');
    const canvas = newCanvas(SIZE);
    const context = canvas.getContext('2d');
    context.drawImage(maps.road.image, 0, 0);
    context.imageSmoothingEnabled = false;
    context.drawImage(roadLines(faces[2].map.image), 0, 0, SIZE, SIZE);
    put(faces[2], toMap(canvas));
  }
  return true;
}
