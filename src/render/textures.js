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
  mill: ['#b58152', '#88562f', '#d39b63', '#e3b374'],
  millRoof: ['#4b8b7d', '#386a60', '#5eaa98', '#87bf9c'],
  quarry: ['#9ea8aa', '#78888e', '#b3c1bf', '#cbd3cb'],
  crane: ['#e3ae3c', '#b88731', '#f9cb58', '#f9df91'],
  clay: ['#a76b56', '#805445', '#bc7d63', '#d2896d'],
  sandPile: ['#ebc063', '#d4a347', '#f6d57c', '#ffe59b'],
  kiln: ['#c76c49', '#9e4d3d', '#e08059', '#f1a274'],
  school: ['#f2d3a7', '#dab68d', '#ffebbf', '#ffdfad'],
  schoolRoof: ['#438f9c', '#347482', '#60a8af', '#80bbc0'],
  furrow: ['#9b6043', '#70442f', '#ac6e4a', '#bb815c'],
  port: ['#527e89', '#39636d', '#7098a0', '#99b6b9'],
  fence: ['#b87d55', '#955c3c', '#ca9165', '#e4ac7a'],
  beeBox: ['#f3eedc', '#ccc5ac', '#fffaec', '#f1c65a'],
  flowerPink: ['#cf6293', '#ae4678', '#ee87b0', '#ffc7d7'],
  flowerGold: ['#dda643', '#b58230', '#f5c757', '#ffe1a0'],
  flowerBlue: ['#7279c1', '#525aa2', '#959bdf', '#c6c9f4'],
  oreCart: ['#7b6357', '#50433e', '#aa8271', '#d6aa86'],
  factory: ['#d4c2ae', '#bba58f', '#e5d5c0', '#f3e8d6'],
  brickworks: ['#bc5b44', '#954736', '#d77958', '#f39e72'],
  glassworks: ['#69adbf', '#478a9e', '#8acce0', '#baebee'],
  bakery: ['#cb934e', '#aa713b', '#e0b56c', '#f5d897'],
  salt: ['#f1efe0', '#d2d9cc', '#fbf9ec', '#ffffff'],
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
  if (detail === 'boards') {
    for (const y of [3, 8, 13]) fill(colors[1], 0, y, 16, 1);
  }
  if (detail === 'logs') {
    for (const [x, y] of [[1, 8], [8, 8], [4, 1]]) {
      fill(colors[1], x + 1, y, 5, 7);
      fill(colors[1], x, y + 1, 7, 5);
      fill(colors[3], x + 1, y + 1, 5, 5);
      fill(colors[2], x + 2, y + 2, 3, 3);
      fill(colors[1], x + 3, y + 3, 1, 1);
    }
  }
  if (detail === 'pit') {
    fill(colors[1], 1, 1, 14, 14);
    fill('#694638', 3, 3, 10, 10);
  }
  if (detail === 'brick' || detail === 'firebox') {
    for (const [row, y] of [3, 7, 11, 15].entries()) {
      fill(colors[3], 0, y, 16, 1);
      for (let x = row % 2 ? 3 : 0; x < 16; x += 6) fill(colors[3], x, y - 3, 1, 3);
    }
  }
  if (detail === 'firebox') {
    fill('#693b30', 3, 8, 10, 8);
    fill('#693b30', 5, 6, 6, 2);
    fill('#efa649', 5, 13, 6, 2);
    fill('#ffe58d', 7, 11, 2, 3);
  }
  if (detail === 'clock') {
    context.fillStyle = '#276773';
    context.beginPath();
    context.arc(8, 8, 6, 0, 2 * Math.PI);
    context.fill();
    context.fillStyle = '#fff6dc';
    context.beginPath();
    context.arc(8, 8, 5, 0, 2 * Math.PI);
    context.fill();
    fill('#276773', 7, 4, 1, 5);
    fill('#276773', 7, 8, 4, 1);
  }
  if (kind === 'furrow') {
    for (const x of [1, 7, 13]) fill(colors[1], x, 0, 2, 16);
    if (detail) {
      for (const [x, y] of [[4, 3], [10, 4], [4, 11], [10, 12]]) {
        fill('#73b64e', x, y, 2, 3);
        if (detail !== 'sprout') fill('#428e54', x - 1, y + 1, 4, 2);
        if (detail === 'ripe') fill('#f2c45c', x, y - 1, 2, 3);
      }
    }
  }
  if (detail === 'fruit') {
    for (const [x, y] of [[2, 5], [9, 3], [11, 10], [5, 12]]) {
      fill('#d4544c', x, y, 3, 3);
      fill('#f29264', x, y, 1, 1);
    }
  }
  if (detail === 'hive') {
    for (const y of [3, 7, 11]) fill(colors[1], 0, y, 16, 1);
    fill(colors[3], 0, 0, 16, 2);
    fill('#756847', 5, 12, 6, 2);
  }
  if (detail === 'blossom') {
    fill(colors[2], 5, 3, 6, 10);
    fill(colors[2], 3, 5, 10, 6);
    fill('#fff1a4', 6, 6, 4, 4);
  }
  if (detail === 'minePortal') {
    fill('#9d693e', 2, 3, 12, 13);
    fill('#664f41', 4, 5, 8, 11);
    fill('#e9ac54', 2, 3, 12, 2);
    fill('#ffe5a0', 12, 7, 2, 3);
  }
  if (detail === 'mineTrack') {
    for (const y of [2, 7, 12]) fill('#815d43', 2, y, 12, 2);
    for (const x of [4, 10]) fill('#d4d9d9', x, 0, 2, 16);
  }
  if (detail === 'oreCart') {
    fill(colors[1], 2, 0, 12, 9);
    fill(colors[3], 4, 3, 4, 3);
    fill(colors[3], 9, 4, 3, 2);
    for (const x of [2, 11]) fill(colors[1], x, 12, 3, 4);
  }
  if (detail === 'factoryRoof') {
    for (const y of [1, 8, 15]) fill(colors[1], 0, y, 16, 1);
  }
  if (detail === 'chimneyTop') {
    fill(colors[3], 1, 1, 14, 14);
    fill(colors[1], 3, 3, 10, 10);
  }
  if (detail === 'saltBasin') {
    fill('#8bc8cb', 0, 0, 16, 16);
    fill('#a9dfe0', 2, 2, 12, 12);
    for (const [x, y] of [[3, 4], [10, 5], [6, 10], [12, 12]]) fill(colors[3], x, y, 3, 1);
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
  const mill = texture('mill', 'boards');
  const logs = texture('mill', 'logs');
  const kiln = texture('kiln', 'brick');
  const school = texture('school');
  const schoolWindow = texture('school', 'window');
  const fence = texture('fence', 'boards');
  const furrow = texture('furrow');
  const crop = detail => [furrow, furrow, texture('furrow', detail), furrow, furrow, furrow];
  const factory = texture('factory');
  const chimney = texture('brickworks', 'brick');
  const saltRim = texture('salt');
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
    millDeck: mill,
    millWall: mill,
    millRoof: texture('millRoof', 'boards'),
    logStack: [mill, mill, mill, mill, logs, logs],
    quarryBase: texture('quarry'),
    cranePost: texture('crane'),
    craneArm: texture('crane', 'boards'),
    clayRim: texture('clay'),
    clayBasin: texture('clay', 'pit'),
    sandBed: texture('sand'),
    sandPile: texture('sandPile'),
    kilnBrick: [kiln, kiln, kiln, kiln, texture('kiln', 'firebox'), kiln],
    kilnFlue: kiln,
    workTable: texture('mill', 'boards'),
    schoolWall: school,
    schoolDoor: [school, school, school, school, texture('school', 'door'), school],
    schoolWindow: [schoolWindow, schoolWindow, school, school, schoolWindow, schoolWindow],
    schoolClock: [school, school, school, school, texture('school', 'clock'), school],
    schoolRoof: texture('schoolRoof', 'boards'),
    farmSoil: furrow,
    farmSprout: crop('sprout'),
    farmLeaf: crop('leaf'),
    farmRipe: crop('ripe'),
    portDeck: mill,
    portHut: texture('port', 'boards'),
    portRoof: texture('port', 'window'),
    ranchGrass: grass,
    ranchPost: fence,
    ranchRailX: fence,
    ranchRailZ: fence,
    orchardSoil: texture('parkGrass'),
    orchardTrunk: texture('trunk'),
    orchardFruit: texture('leaves', 'fruit'),
    beeBox: texture('beeBox', 'hive'),
    flowerPink: texture('flowerPink', 'blossom'),
    flowerGold: texture('flowerGold', 'blossom'),
    flowerBlue: texture('flowerBlue', 'blossom'),
    mineTrack: [mill, mill, texture('quarry', 'mineTrack'), mill, mill, mill],
    mineCart: texture('oreCart', 'oreCart'),
    minePortal: [mill, mill, mill, mill, texture('mill', 'minePortal'), mill],
    mineCap: texture('quarry', 'boards'),
    factoryWall: factory,
    factoryDoor: [factory, factory, factory, factory, texture('factory', 'door'), factory],
    factoryWindow: [factory, factory, factory, factory, texture('factory', 'window'), factory],
    brickworksRoof: texture('brickworks', 'factoryRoof'),
    glassworksRoof: texture('glassworks', 'factoryRoof'),
    bakeryRoof: texture('bakery', 'factoryRoof'),
    factoryChimney: [chimney, chimney, texture('brickworks', 'chimneyTop'), chimney, chimney, chimney],
    saltRim,
    saltBasin: [saltRim, saltRim, texture('salt', 'saltBasin'), saltRim, saltRim, saltRim],
  };
}

