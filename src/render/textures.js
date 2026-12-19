import * as THREE from 'three';
import { roadLayout } from '../world/roads.js';

const palettes = {
  grass: ['#66cf43', '#48ad38', '#85de52', '#a4e972'],
  soil: ['#c88e58', '#b3774c', '#dba16c', '#e7ad74'],
  road: ['#5b616a', '#474d55', '#6b727b', '#81868e'],
  water: ['#45bfdf', '#3cadd9', '#67d5ed', '#a9ecf5'],
  wall: ['#ffe1a0', '#efc57b', '#fff0be', '#f7d396'],
  roof: ['#ec7a54', '#d8664d', '#fc936b', '#f5a274'],
  trunk: ['#ae794d', '#99643e', '#c89157', '#d29e64'],
  leaves: ['#57c58a', '#43b178', '#75dba0', '#99e1a0'],
  tower: ['#a9b4ed', '#8c9add', '#c4cdf5', '#dce4fc'],
  shopWall: ['#79ccc4', '#63b6b1', '#9be0d5', '#bcece1'],
  awning: ['#d65a63', '#bb474f', '#ed777a', '#ffc0aa'],
  parkGrass: ['#78bd55', '#5aa343', '#91cb62', '#b0dc79'],
  bench: ['#a67352', '#805038', '#c58b60', '#ddb18a'],
  rock: ['#8b8177', '#72685e', '#a69b8e', '#b9afa2'],
  sand: ['#eac68a', '#d6ad6d', '#f3d69f', '#f9e3b5'],
};

// Unrotated lane markings. The top of the texture faces north (-z).
const roadMarkings = {
  single: [],
  end: [[7, 0, 2, 8]],
  straight: [[7, 0, 2, 16]],
  corner: [],
  tee: [[0, 7, 16, 2], [7, 0, 2, 8]],
  cross: [[0, 7, 16, 2], [7, 0, 2, 16]],
};

function drawRoadMarking(context, detail, entries) {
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

function texture(kind, detail = '', entries = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  const context = canvas.getContext('2d');
  const colors = palettes[kind];
  const fill = (color, x, y, width, height) => {
    context.fillStyle = color;
    context.fillRect(x, y, width, height);
  };

  fill(colors[0], 0, 0, 16, 16);
  let seed = kind.charCodeAt(0);
  const grains = kind === 'grass' || kind === 'road' ? 56 : 24;
  for (let i = 0; i < grains; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const x = (seed >>> 16) & 15;
    const y = (seed >>> 24) & 15;
    fill(colors[1 + i % 3], x, y, i % 4 === 0 ? 2 : 1, 1);
  }

  if (detail === 'grassEdge') {
    fill(palettes.grass[0], 0, 0, 16, 3);
    for (const [x, width, depth] of [[0, 2, 2], [4, 3, 3], [10, 2, 1], [14, 2, 2]]) {
      fill(palettes.grass[0], x, 3, width, depth);
      fill(palettes.grass[1], x, 3 + depth, width, 1);
    }
  }
  if (kind === 'water') {
    fill(colors[3], 2, 4, 4, 1);
    fill(colors[2], 8, 11, 6, 1);
  }
  if (kind === 'road') drawRoadMarking(context, detail, entries);
  if (kind === 'roof') {
    for (const y of [3, 7, 11, 15]) fill(colors[1], 0, y, 16, 1);
  }
  if (detail === 'door') {
    fill('#9c6448', 5, 5, 6, 11);
    fill('#c48057', 6, 6, 4, 10);
    fill('#ffe6a6', 9, 10, 1, 1);
  }
  if (detail === 'window') {
    fill('#fff1c7', 4, 4, 8, 8);
    fill('#64bdd8', 5, 5, 6, 6);
    fill('#dcfaff', 7, 5, 1, 6);
  }
  if (detail === 'towerWindows') {
    for (const x of [2, 9]) {
      fill('#6373b1', x, 3, 5, 9);
      fill('#9fdef4', x + 1, 4, 3, 6);
      fill('#d6f9ff', x + 1, 4, 1, 3);
    }
    fill(colors[2], 0, 14, 16, 2);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  return new THREE.MeshLambertMaterial({ map });
}

export function makeMaterials() {
  const grass = texture('grass');
  const soil = texture('soil');
  const edge = texture('soil', 'grassEdge');
  const roadEdge = new THREE.MeshLambertMaterial({ color: 0x383b40 });
  const roadFaces = top => [roadEdge, roadEdge, top, roadEdge, roadEdge, roadEdge];
  const roads = Object.fromEntries(Object.keys(roadMarkings).map(shape => [
    `road:${shape}`, roadFaces(texture('road', shape)),
  ]));
  roads['road:ramp'] = roads['road:straight'];
  for (const entries of [3, 7, 9, 11, 13, 15]) {
    roads[`road:ramp:${entries}`] = roadFaces(texture('road', '', entries));
  }
  const wall = texture('wall');
  const tower = texture('tower');
  const towerWindows = texture('tower', 'towerWindows');
  const rock = texture('rock');
  const rockEdge = texture('rock', 'grassEdge');
  return {
    ground: [edge, edge, grass, soil, edge, edge],
    grass: [edge, edge, grass, soil, edge, edge],
    soil,
    ...roads,
    water: texture('water'),
    wall,
    door: [wall, wall, wall, wall, texture('wall', 'door'), wall],
    window: [wall, wall, wall, wall, texture('wall', 'window'), wall],
    roof: texture('roof'),
    trunk: texture('trunk'),
    leaves: texture('leaves'),
    tower: [towerWindows, towerWindows, tower, tower, towerWindows, towerWindows],
    towerCap: tower,
    shopWall: texture('shopWall'),
    awning: texture('awning'),
    parkGrass: texture('parkGrass'),
    bench: texture('bench'),
    rock: [rockEdge, rockEdge, grass, rock, rockEdge, rockEdge],
    sand: texture('sand'),
  };
}

