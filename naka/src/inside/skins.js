import * as THREE from 'three';
import { FACES, TILES } from '../render/skin-table.js';
import { drawRoadMarking } from '../render/textures.js';

const COLUMNS = 9;
const ROWS = 8;
const SIZE = 192;

function newCanvas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas;
}

function toMap(canvas) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export async function applySkin(materials, isDisposed = () => false) {
  try {
    const sheet = new Image();
    sheet.src = new URL('./textures/blender.webp', import.meta.url).href;
    await sheet.decode();
    if (isDisposed() || sheet.naturalWidth !== COLUMNS * SIZE || sheet.naturalHeight !== ROWS * SIZE) {
      return false;
    }

    const inset = 0.5;
    const tiles = Object.fromEntries(Object.keys(TILES).map((kind, index) => {
      const canvas = newCanvas(SIZE);
      const context = canvas.getContext('2d');
      context.imageSmoothingQuality = 'high';
      context.drawImage(
        sheet, (index % COLUMNS) * SIZE + inset, Math.floor(index / COLUMNS) * SIZE + inset,
        SIZE - inset * 2, SIZE - inset * 2, 0, 0, SIZE, SIZE,
      );
      return [kind, canvas];
    }));

    const roads = new Map();
    for (const [key, faces] of Object.entries(materials)) {
      if (!key.startsWith('road:') || key === 'road:single' || roads.has(faces[2])) continue;
      const [, shape, entries] = key.split(':');
      const canvas = newCanvas(SIZE);
      const context = canvas.getContext('2d');
      context.drawImage(tiles.road, 0, 0);
      const marking = newCanvas(16);
      drawRoadMarking(marking.getContext('2d'), shape, Number(entries));
      context.imageSmoothingEnabled = false;
      context.drawImage(marking, 0, 0, SIZE, SIZE);
      roads.set(faces[2], canvas);
    }

    const maps = Object.fromEntries(Object.entries(tiles).map(([kind, canvas]) => [kind, toMap(canvas)]));
    const previous = new Set();
    const put = (material, map) => {
      if (material.map === map) return;
      previous.add(material.map);
      material.map = map;
    };
    for (const [key, faces] of Object.entries(FACES)) {
      const material = materials[key];
      if (Array.isArray(faces)) faces.forEach((kind, index) => put(material[index], maps[kind]));
      else put(material, maps[faces]);
    }
    put(materials['road:single'][0], maps.curb);
    put(materials['road:single'][2], maps.road);
    for (const [material, canvas] of roads) put(material, toMap(canvas));
    for (const map of previous) map.dispose();
    return true;
  } catch {
    return false;
  }
}
