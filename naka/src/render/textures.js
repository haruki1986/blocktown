import * as THREE from 'three';
import { roadLayout } from '../world/roads.js';
import { FACES, TILES } from './skin-table.js';

// Unrotated lane markings. The top of the texture faces north (-z).
const roadMarkings = {
  single: [],
  end: [[7, 0, 2, 8]],
  straight: [[7, 0, 2, 16]],
  corner: [],
  tee: [[0, 7, 16, 2], [7, 0, 2, 8]],
  cross: [[0, 7, 16, 2], [7, 0, 2, 16]],
};

export function drawRoadMarking(context, detail, entries) {
  const [shape, turns] = entries ? roadLayout(entries) : [detail, 0];
  context.save();
  if (turns) {
    context.translate(8, 8);
    context.rotate(turns * Math.PI / 2);
    context.translate(-8, -8);
  }
  const white = '#fffdf4';
  context.fillStyle = white;
  for (const rect of roadMarkings[shape]) context.fillRect(...rect);
  if (shape === 'corner') {
    context.strokeStyle = white;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(8, 0);
    if (entries) {
      // Turn at the center crease so the side entry meets the flat road.
      context.lineTo(8, 8);
      context.lineTo(16, 8);
    } else {
      context.quadraticCurveTo(8, 8, 16, 8);
    }
    context.stroke();
  }
  context.restore();
}

function flatMaterial(color) {
  const rgb = Number.parseInt(color.slice(1), 16);
  const data = new Uint8Array([rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255]);
  const map = new THREE.DataTexture(data, 1, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  return new THREE.MeshLambertMaterial({ map });
}

export function makeMaterials() {
  const tiles = Object.fromEntries(Object.entries(TILES).map(([key, color]) => [key, flatMaterial(color)]));
  const materials = Object.fromEntries(Object.entries(FACES).map(([key, faces]) => [
    key, Array.isArray(faces) ? faces.map(face => tiles[face]) : tiles[faces],
  ]));
  const { road, curb } = tiles;
  const roadFaces = top => [curb, curb, top, curb, curb, curb];
  materials['road:single'] = roadFaces(road);
  for (const shape of Object.keys(roadMarkings)) {
    if (shape !== 'single') materials[`road:${shape}`] = roadFaces(road.clone());
  }
  materials['road:ramp'] = materials['road:straight'];
  for (const entries of [3, 7, 9, 11, 13, 15]) {
    materials[`road:ramp:${entries}`] = roadFaces(road.clone());
  }
  materials.windRotor = new THREE.MeshLambertMaterial({ color: 0xf4faf8, side: THREE.DoubleSide });
  return materials;
}
