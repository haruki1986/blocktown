import * as THREE from 'three';
import { createCars } from './cars.js';
import { cameraPosition } from '../play/camera.js';
import { BLOCKS, MAX_HEIGHT } from '../world/blocks.js';
import { roadShape } from '../world/roads.js';
import { WATER_RANGE } from '../world/water.js';
import { makeMaterials } from './textures.js';
import { createAnimals } from './animals.js';
import { createTownMarkers } from './town-markers.js';
import { CUT, fieldOfView, HIDE, isCut, makeBoom, SOFT } from '../inside/camera.js';
import { cadence } from '../inside/characters.js';
import { createFigures, loadModels, portrait, releaseModels } from '../inside/figures.js';
import { applySkin } from '../inside/skins.js';
import { cameraRoom } from '../inside/walk.js';

const animationTime = 150;
const baseFov = 52;
const roadHeight = 0.2;
const rampHeight = roadHeight + 1;
// Instance colors multiply the texture in linear RGB.
const lowerRockColor = new THREE.Color(0.78, 0.83, 0.72);
const upperRockColor = new THREE.Color(2, 1.15, 0.6);
const cellKey = ({ x, y, z }) => `${x},${y},${z}`;
const faces = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
const shineInterval = 500;
const shineBrightness = 1.3;
const leafTints = {
  spring: [2.3, 1.5, 0.9], summer: [0.85, 0.95, 0.8],
  autumn: [5.2, 0.61, 0.2], winter: [4.6, 1.9, 6],
};

export function makeRampGeometry(flatApproach = false) {
  const geometry = new THREE.BoxGeometry(1, 1, 1, 1, 1, flatApproach ? 2 : 1);
  const positions = geometry.getAttribute('position');
  // Lower the south edge and, if present, the center row of top vertices.
  for (let i = 0; i < positions.count; i++) {
    if (positions.getY(i) > 0 && positions.getZ(i) >= 0) {
      positions.setY(i, roadHeight / rampHeight - 0.5);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

function makeWindRotor() {
  const shape = new THREE.Shape();
  const blade = [[0.09, -0.07], [0.48, -0.09], [0.45, 0.12], [0.10, 0.10]];
  for (let i = 0; i < 3; i++) {
    const angle = Math.PI * (0.5 + 2 * i / 3);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (const [j, [x, y]] of blade.entries()) {
      const px = x * cos - y * sin;
      const py = x * sin + y * cos;
      if (i === 0 && j === 0) shape.moveTo(px, py);
      else shape.lineTo(px, py);
    }
  }
  shape.closePath();
  // Align the hub with the top of the post in the cell below.
  return new THREE.ShapeGeometry(shape).translate(0, -0.5, 0);
}

export function captureTownPicture(canvas, picture, drawCapture, restore) {
  try {
    const { width, height } = canvas;
    if (!width || !height) return null;
    picture.width = 240;
    picture.height = 180;
    const context = picture.getContext('2d');
    if (!context) return null;
    const cropWidth = Math.min(width, height * 4 / 3);
    const cropHeight = Math.min(height, width * 3 / 4);
    context.fillStyle = '#ade3fa';
    context.fillRect(0, 0, picture.width, picture.height);
    try {
      drawCapture();
      context.drawImage(canvas, (width - cropWidth) / 2, (height - cropHeight) / 2, cropWidth, cropHeight,
        0, 0, picture.width, picture.height);
      const image = picture.toDataURL('image/jpeg', 0.6);
      return image.startsWith('data:image/jpeg;base64,') ? image : null;
    } finally {
      restore();
    }
  } catch {
    return null;
  }
}

function seeThrough(material, cut) {
  material.onBeforeCompile = shader => {
    shader.uniforms.cut = cut;
    shader.fragmentShader = `uniform vec3 cut;\n${shader.fragmentShader}`.replace('void main() {', `void main() {
      float cutLength = dot(cut, cut);
      if (cutLength > 0.0) {
        vec3 seen = -vViewPosition;
        float along = dot(seen, cut) / cutLength;
        bool between = along > 0.0 && length(seen - cut * along) < ${CUT.radius.toFixed(2)};
        if (along < ${CUT.until.toFixed(2)}) {
          vec2 dots = mod(floor(gl_FragCoord.xy / 2.0), 4.0);
          if (length(seen) < ${CUT.near.toFixed(2)} || (between && dots.x + dots.y > 0.5)) discard;
        }
      }`);
  };
  material.customProgramCacheKey = () => 'see-through';
}

function aimFromAbove(camera, pose) {
  const { x, y, z } = cameraPosition(pose);
  camera.position.set(x, y, z);
  camera.lookAt(pose.target.x, 0, pose.target.z);
  camera.updateMatrixWorld();
}

export function createView(canvas, world, { surface }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(baseFov, 1, 0.035, 55);
  const captureCamera = new THREE.PerspectiveCamera(baseFov, 1, 0.1, 160);
  const sky = new THREE.Color('#b8e4f5');
  const fog = new THREE.Fog(sky, 13, 34);
  scene.background = sky;
  scene.fog = fog;
  const geometry = new THREE.BoxGeometry();
  const rampGeometry = makeRampGeometry();
  const turningRampGeometry = makeRampGeometry(true);
  const shapedBlocks = {
    purifierTank: new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
    solarPanel: new THREE.BoxGeometry(1, 0.12, 1).rotateX(Math.PI / 6).scale(1, 1.64, 1),
    windRotor: makeWindRotor(),
  };
  const materials = makeMaterials();
  const cut = { value: new THREE.Vector3() };
  for (const kind of SOFT) {
    for (const material of [materials[kind]].flat()) seeThrough(material, cut);
  }
  const materialSet = new Set(Object.values(materials).flat());
  const originalMaps = new Set([...materialSet].map(material => material.map));
  let disposed = false;
  const ready = Promise.allSettled([loadModels(), applySkin(materials).finally(() => {
    const maps = new Set([...materialSet].map(material => material.map));
    for (const map of originalMaps) if (!maps.has(map)) map?.dispose();
    if (disposed) for (const map of maps) if (!originalMaps.has(map)) map?.dispose();
  })]).then(() => {});
  const batches = new Map();
  const appearing = new Map();
  const removed = new Map();
  const matrix = new THREE.Matrix4();
  const instanceScale = new THREE.Vector3();
  const rockColor = new THREE.Color();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const point = new THREE.Vector3();
  const figures = createFigures(scene);
  const figureList = [];
  const avatar = { character: null, x: 0, y: 0, z: 0, facing: 0, phase: 0, amount: 0 };
  const eye = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const aim = new THREE.Vector3();
  let boom;
  let wasFirst;
  let back = 0;
  let lastX, lastZ;
  const animals = createAnimals(scene);
  const cars = createCars(scene, world, roadHeight);
  const markers = createTownMarkers(scene);
  const floodGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const floodMaterial = new THREE.MeshBasicMaterial({
    color: 0x94dff7, opacity: 0.42, transparent: true, depthWrite: false,
  });
  const brokenColor = new THREE.Color(0.7, 0.7, 0.7);
  const regularColor = new THREE.Color(1, 1, 1);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let floodMesh;
  let broken = new Set();
  let digHighlight = false;
  let digHighlightStart = 0;
  let rocksLit = false;
  let exposedRocks = [];
  let width = 0;
  let height = 0;
  let pixelRatio = 0;

  scene.add(new THREE.AmbientLight(0xffffff, 1));
  const sun = new THREE.DirectionalLight(0xfff3d7, 1.4);
  sun.position.set(-9, 18, 10);
  scene.add(sun);

  function resize() {
    const nextWidth = canvas.clientWidth;
    const nextHeight = canvas.clientHeight;
    const nextRatio = Math.min(window.devicePixelRatio || 1, 2);
    if (!nextWidth || !nextHeight) return;
    if (width === nextWidth && height === nextHeight && pixelRatio === nextRatio) return;
    width = nextWidth;
    height = nextHeight;
    pixelRatio = nextRatio;
    captureCamera.aspect = camera.aspect = width / height;
    // Keep the whole town in view when the shorter side is the width.
    const halfFov = Math.tan(THREE.MathUtils.degToRad(baseFov / 2));
    captureCamera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfFov / Math.min(1, camera.aspect)));
    captureCamera.updateProjectionMatrix();
    camera.fov = fieldOfView(back, camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
  }

  function setInside({ player, shownY, yaw, pitch, first = false, hero, people, dt }) {
    resize();
    eye.set(player.x, shownY + 0.66, player.z);
    if (!cameraRoom(surface, eye, 0.05)) eye.y = player.y + 0.66;
    const forwardX = Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    if (!boom || first !== wasFirst) boom = makeBoom();
    wasFirst = first;
    const { distance, tilt } = boom(surface, eye, yaw, pitch, dt, first);
    back = distance;
    camera.fov = fieldOfView(back, camera.aspect);
    camera.updateProjectionMatrix();
    direction.set(forwardX * Math.cos(tilt), Math.sin(tilt), forwardZ * Math.cos(tilt));
    camera.position.copy(eye).addScaledVector(direction, -back);
    camera.lookAt(aim.copy(camera.position).add(direction));
    camera.updateMatrixWorld();
    if (back >= HIDE) cut.value.copy(eye).applyMatrix4(camera.matrixWorldInverse);
    else cut.value.set(0, 0, 0);

    if (lastX === undefined) avatar.facing = -yaw;
    const dx = player.x - (lastX ?? player.x);
    const dz = player.z - (lastZ ?? player.z);
    lastX = player.x;
    lastZ = player.z;
    const moved = Math.hypot(dx, dz);
    if (moved > 0.002) {
      const turn = Math.atan2(-dx, -dz) - avatar.facing;
      avatar.facing += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-14 * dt));
    }
    avatar.character = hero;
    avatar.x = player.x;
    avatar.y = shownY;
    avatar.z = player.z;
    if (dt) avatar.phase += cadence(moved / dt) * dt;
    const strength = dt ? Math.min(1, moved / (3 * dt)) : 0;
    avatar.amount += (strength - avatar.amount) * (1 - Math.exp(-10 * dt));
    figureList.length = 0;
    const near = back < HIDE ? 0.45 : back * Math.cos(tilt) - 0.3;
    for (const resident of people) {
      const x = resident.x - camera.position.x;
      const z = resident.z - camera.position.z;
      if (x * x + z * z < 0.8) continue;
      const ahead = x * forwardX + z * forwardZ;
      const side = x * forwardZ - z * forwardX;
      if (ahead < near && ahead > -0.5 && Math.abs(side) < 0.55) continue;
      figureList.push(resident);
    }
    if (back >= HIDE && hero) figureList.push(avatar);
    figures.set(figureList);
  }

  function resetCamera() {
    boom = undefined;
    avatar.phase = avatar.amount = 0;
    lastX = lastZ = undefined;
  }

  function setSky(weather) {
    sky.set(weather === 'sunny' ? '#b8e4f5' : '#c3d2da');
    fog.color.copy(sky);
  }

  function setSeason(season) {
    materials.leaves.color.setRGB(...leafTints[season]);
    materials.grass[2].color.setRGB(...(season === 'winter' ? [5.6, 2.45, 15] : [1, 1, 1]));
  }

  function setFlood(cells) {
    if (!cells.size) {
      if (floodMesh) floodMesh.count = 0;
      return;
    }
    if (!floodMesh || floodMesh.instanceMatrix.count < cells.size) {
      if (floodMesh) {
        scene.remove(floodMesh);
        floodMesh.dispose();
      }
      floodMesh = new THREE.InstancedMesh(floodGeometry, floodMaterial, cells.size);
      scene.add(floodMesh);
    }
    floodMesh.count = cells.size;
    let index = 0;
    for (const cell of cells) {
      const [x, z] = cell.split(',').map(Number);
      floodMesh.setMatrixAt(index++, matrix.makeTranslation(x, roadHeight + 0.025, z));
    }
    floodMesh.instanceMatrix.needsUpdate = true;
    floodMesh.computeBoundingSphere();
  }

  function updateBrokenColors({ mesh, entries }) {
    if (!mesh.instanceColor && !entries.some(({ block }) => broken.has(block.building))) return;
    for (const { block, index } of entries) {
      mesh.setColorAt(index, broken.has(block.building) ? brokenColor : regularColor);
    }
    mesh.instanceColor.needsUpdate = true;
  }

  function setBroken(ids) {
    broken = new Set(ids);
    for (const [kind, batch] of batches) {
      if (kind !== 'rock') updateBrokenColors(batch);
    }
  }

  function blockHeight(block) {
    if (block.kind === 'road') return roadHeight;
    if (block.kind !== 'water' || world.get(block.x, block.y + 1, block.z)?.kind === 'water') {
      return BLOCKS[block.kind].height ?? 1;
    }
    const level = block.water?.level ?? WATER_RANGE + 1;
    return 0.88 - (WATER_RANGE + 1 - level) * 0.11;
  }

  function exposedRock({ block, ghost }) {
    return !ghost && block.y >= 1 && faces.some(([dx, dy, dz]) => {
      const neighbor = world.get(block.x + dx, block.y + dy, block.z + dz);
      if (!neighbor) return true;
      const { width = 1, depth = width } = BLOCKS[neighbor.kind];
      return width < 1 || depth < 1 || (dy !== 1 && blockHeight(neighbor) < 1);
    });
  }

  function writeRockColor(entry, lit) {
    rockColor.lerpColors(lowerRockColor, upperRockColor, entry.rockShade);
    if (lit) rockColor.multiplyScalar(shineBrightness);
    entry.mesh.setColorAt(entry.index, rockColor);
  }

  function updateRockLight(now) {
    const phase = Math.floor(Math.max(0, now - digHighlightStart) / shineInterval);
    const lit = digHighlight && (reducedMotion.matches || phase % 2 === 0);
    if (lit === rocksLit) return;
    rocksLit = lit;
    if (!exposedRocks.length) return;
    for (const entry of exposedRocks) writeRockColor(entry, lit);
    exposedRocks[0].mesh.instanceColor.needsUpdate = true;
  }

  function setDigHighlight(enabled) {
    if (enabled === digHighlight) return;
    digHighlight = enabled;
    const now = performance.now();
    if (enabled) {
      digHighlightStart = now;
      exposedRocks = batches.get('rock')?.entries.filter(exposedRock) ?? [];
    }
    updateRockLight(now);
    if (!enabled) exposedRocks = [];
  }

  function setInstance({ block, mesh, index, turns, height: blockSize }, scale) {
    const { width = 1, depth = width } = BLOCKS[block.kind];
    matrix.makeRotationY(-turns * Math.PI / 2);
    matrix.scale(instanceScale.set(width * scale, blockSize * scale, depth * scale));
    matrix.setPosition(block.x, block.y - 1 + blockSize / 2, block.z);
    mesh.setMatrixAt(index, matrix);
    mesh.instanceMatrix.needsUpdate = true;
  }

  function sync(changedBlocks) {
    if (changedBlocks?.length === 0) return false;
    const roads = [];
    for (const batch of batches.values()) batch.entries.length = 0;
    const add = (block, effect, ghost = false) => {
      const road = block.kind === 'road' ? roadShape(world, block.x, block.y, block.z) : null;
      if (road && !ghost) {
        roads.push({ key: cellKey(block), block, road, covered: Boolean(world.get(block.x, block.y + 1, block.z)) });
      }
      const isRamp = road?.shape === 'ramp';
      const hasSideEntries = isRamp && (road.entries & 0b1010) !== 0;
      let materialKey = road ? `road:${road.shape}` : block.kind;
      if (hasSideEntries) materialKey += `:${road.entries}`;
      if (!batches.has(materialKey)) {
        let batchGeometry = isRamp ? rampGeometry : (shapedBlocks[block.kind] ?? geometry);
        if (hasSideEntries) batchGeometry = turningRampGeometry;
        batches.set(materialKey, { entries: [], geometry: batchGeometry });
      }
      const { entries } = batches.get(materialKey);
      const turns = road?.turns ?? block.turns ?? 0;
      const height = isRamp ? rampHeight : blockHeight(block);
      const entry = { block, height, index: entries.length, ghost, turns };
      entries.push(entry);
      if (effect) effect.entry = entry;
    };
    for (const effect of appearing.values()) effect.entry = undefined;
    // Road shapes also depend on blocks one level above and below each road.
    for (const block of world.all()) add(block, appearing.get(cellKey(block)));
    for (const effect of removed.values()) add(effect.block, effect, true);

    const { x0, x1, z0, z1 } = world.bounds;
    const center = new THREE.Vector3((x0 + x1) / 2, MAX_HEIGHT / 2, (z0 + z1) / 2);
    const radius = Math.hypot((x1 - x0) / 2 + 1, MAX_HEIGHT / 2 + 2, (z1 - z0) / 2 + 1);
    for (const [materialKey, batch] of batches) {
      const { entries } = batch;
      const capacity = batch.mesh?.instanceMatrix.count ?? 0;
      if (capacity < entries.length) {
        if (batch.mesh) {
          scene.remove(batch.mesh);
          batch.mesh.dispose();
        }
        const material = materials[materialKey];
        batch.mesh = new THREE.InstancedMesh(batch.geometry, material, Math.max(entries.length, capacity * 2, 16));
        batch.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        batch.mesh.userData.materialKey = materialKey;
        scene.add(batch.mesh);
      }
      const { mesh } = batch;
      mesh.count = entries.length;
      mesh.boundingSphere = new THREE.Sphere(center, radius);
      for (const entry of entries) {
        entry.mesh = mesh;
        const effects = entry.ghost ? removed : appearing;
        setInstance(entry, effects.get(cellKey(entry.block))?.scale ?? 1);
      }
      if (materialKey === 'rock') {
        exposedRocks = [];
        if (!entries.length) continue;
        let highestRock = 2;
        for (const { block } of entries) highestRock = Math.max(highestRock, block.y);
        for (const entry of entries) {
          entry.rockShade = Math.max(0, (entry.block.y - 1) / (highestRock - 1));
          const exposed = digHighlight && exposedRock(entry);
          if (exposed) exposedRocks.push(entry);
          writeRockColor(entry, rocksLit && exposed);
        }
        mesh.instanceColor.needsUpdate = true;
      } else if (mesh.instanceColor || broken.size) {
        updateBrokenColors(batch);
      }
    }
    return cars.sync(roads);
  }

  function pop(blocks, direction) {
    const start = performance.now();
    for (const block of blocks) {
      const key = cellKey(block);
      appearing.delete(key);
      removed.delete(key);
      const effects = direction === 'in' ? appearing : removed;
      effects.set(key, { block, start, scale: direction === 'in' ? 1.16 : 1 });
    }
    return sync();
  }

  function animateBlocks(now) {
    let rebuild = false;
    for (const [key, effect] of appearing) {
      const t = Math.min(1, Math.max(0, (now - effect.start) / animationTime));
      effect.scale = 1 + 0.16 * (1 - t) * Math.cos(t * Math.PI * 2);
      if (effect.entry) setInstance(effect.entry, effect.scale);
      if (t === 1) appearing.delete(key);
    }
    for (const [key, effect] of removed) {
      const t = Math.max(0, (now - effect.start) / animationTime);
      if (t >= 1) {
        removed.delete(key);
        rebuild = true;
      } else {
        effect.scale = t < 0.25 ? 1 + 0.7 * t : 1.175 * (1 - t) / 0.75;
        setInstance(effect.entry, effect.scale);
      }
    }
    if (rebuild) sync();
  }

  function setRay(screenX, screenY) {
    resize();
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    pointer.set((screenX - rect.left) / rect.width * 2 - 1, 1 - (screenY - rect.top) / rect.height * 2);
    raycaster.setFromCamera(pointer, camera);
    const depth = raycaster.ray.direction.dot(camera.getWorldDirection(direction));
    raycaster.near = camera.near / depth;
    raycaster.far = camera.far / depth;
    return true;
  }

  function blockHits() {
    const meshes = [...batches.values()].map(batch => batch.mesh);
    return raycaster.intersectObjects(meshes, false);
  }

  function hitEntry(hit) {
    return batches.get(hit.object.userData.materialKey).entries[hit.instanceId];
  }

  function visibleBlock(hit) {
    const { block, ghost } = hitEntry(hit);
    return !ghost && (back < HIDE || !SOFT.has(block.kind) || !isCut(hit.point, camera.position, eye));
  }

  function pick(screenX, screenY) {
    if (!setRay(screenX, screenY)) return null;
    for (const hit of blockHits()) {
      if (!visibleBlock(hit)) continue;
      const { x, y, z } = hitEntry(hit).block;
      // A slope is the top of its cell for placement, even though its normal is diagonal.
      if (hit.face.normal.y > 0) return { x, y, z, normal: [0, 1, 0] };
      hit.object.getMatrixAt(hit.instanceId, matrix);
      point.copy(hit.face.normal).transformDirection(matrix);
      return { x, y, z, normal: [point.x, point.y, point.z].map(value => Math.round(value) || 0) };
    }
    return null;
  }

  function pickHarvest(screenX, screenY) {
    return setRay(screenX, screenY) ? markers.pickBuilding(raycaster, 'ripe') : null;
  }

  function pickBroken(screenX, screenY) {
    return setRay(screenX, screenY) ? markers.pickBuilding(raycaster, 'broken') : null;
  }

  function pickGround(screenX, screenY) {
    if (!setRay(screenX, screenY)) return null;
    const hit = blockHits().find(visibleBlock);
    if (!hit || hit.face.normal.y <= 0) return null;
    const { x, y, z } = hit.point;
    return { x, y, z };
  }

  function project(x, y, z) {
    resize();
    point.set(x, y, z).project(camera);
    if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1 || Math.abs(point.z) > 1) return null;
    const rect = canvas.getBoundingClientRect();
    return { x: rect.left + (point.x + 1) * rect.width / 2, y: rect.top + (1 - point.y) * rect.height / 2 };
  }

  function render(now) {
    resize();
    animateBlocks(now);
    if (digHighlight) updateRockLight(now);
    animals.animate(now);
    cars.animate(now, reducedMotion.matches);
    markers.advance(now);
    renderer.render(scene, camera);
  }

  function capture(pose) {
    if (renderer.getContext().isContextLost()) return null;
    resize();
    const picture = canvas.ownerDocument.createElement('canvas');
    const hasAvatar = figureList.at(-1) === avatar;
    return captureTownPicture(canvas, picture, () => {
      scene.fog = null;
      cut.value.set(0, 0, 0);
      if (hasAvatar) figures.set(figureList.slice(0, -1));
      aimFromAbove(captureCamera, pose);
      renderer.render(scene, captureCamera);
    }, () => {
      scene.fog = fog;
      if (back >= HIDE) cut.value.copy(eye).applyMatrix4(camera.matrixWorldInverse);
      if (hasAvatar) figures.set(figureList);
      renderer.render(scene, camera);
    });
  }

  function dispose() {
    disposed = true;
    figures.dispose();
    releaseModels();
    animals.dispose();
    cars.dispose();
    markers.dispose();
    floodMesh?.dispose();
    floodGeometry.dispose();
    floodMaterial.dispose();
    for (const { mesh } of batches.values()) mesh.dispose();
    for (const map of new Set([...materialSet].map(material => material.map))) map?.dispose();
    for (const material of materialSet) material.dispose();
    geometry.dispose();
    for (const shape of Object.values(shapedBlocks)) shape.dispose();
    rampGeometry.dispose();
    turningRampGeometry.dispose();
    renderer.dispose();
  }

  resize();
  sync();
  return {
    sync, pick, pickGround, pickHarvest, pickBroken, project, pop, render, capture, dispose, markers, setDigHighlight,
    ready, setInside, setSky, resetCamera, setSeason, setFlood, setBroken,
    portrait: (character, thumbnail) => portrait(renderer, character, thumbnail),
    info: () => {
      const { calls, triangles } = renderer.info.render;
      return { calls, triangles };
    },
    setAnimals: animals.setAnimals,
    setTraffic: cars.setTraffic,
  };
}
