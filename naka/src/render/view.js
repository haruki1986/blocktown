import * as THREE from 'three';
import { createCars } from './cars.js';
import { blockHeight, cellKey, createCells, rampHeight, roadHeight } from './cells.js';
import { createGhost } from './ghost.js';
import { cameraPosition } from '../play/camera.js';
import { BLOCKS, MAX_HEIGHT } from '../world/blocks.js';
import { makeMaterials } from './textures.js';
import { createAnimals } from './animals.js';
import { createTownMarkers } from './town-markers.js';
import { CUT, fieldOfView, HIDE, isCut, makeBoom, SOFT } from '../inside/camera.js';
import { cadence } from '../inside/characters.js';
import { createFigures, loadModels, portrait, releaseModels } from '../inside/figures.js';
import { applySkin } from '../inside/skins.js';
import { loadThings, pickAsBox, thingMaterial } from '../inside/things.js';
import { pickPerson as hitPerson } from '../inside/person.js';
import { inReach } from '../inside/place.js';
import { cameraRoom } from '../inside/walk.js';

const animationTime = 150;
const baseFov = 52;
// Instance colors multiply the texture in linear RGB.
const lowerRockColor = new THREE.Color(0.78, 0.83, 0.72);
const upperRockColor = new THREE.Color(2, 1.15, 0.6);
const faces = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
const shineInterval = 500;
// 近くで見ても分かる、明るい黄色
const rockShine = new THREE.Color(2.4, 2, 1.1);
const rockGlow = new THREE.Color(1.8, 1.5, 0.9);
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
  for (const material of new Set([...SOFT].flatMap(kind => materials[kind]))) seeThrough(material, cut);
  const materialSet = new Set(Object.values(materials).flat());
  let disposed = false;
  let things = new Map();
  const ready = Promise.allSettled([loadModels(), applySkin(materials, () => disposed).then(applied => {
    if (applied && !disposed) ghost.refreshMaps();
  }), loadThings().then(models => {
    if (disposed) return;
    things = models;
    for (const [key, mesh] of meshes) applyThing(mesh, key);
    ghost.refreshShapes();
    animals.setModels(models);
    cars.setModels(models);
  })]).then(() => {});
  const appearing = new Map();
  const removed = new Map();
  const cells = createCells(world, removed);
  const meshes = new Map();
  const boundsSphere = new THREE.Sphere();
  const matrix = new THREE.Matrix4();
  const instanceScale = new THREE.Vector3();
  const rockColor = new THREE.Color();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const point = new THREE.Vector3();
  const figures = createFigures(scene);
  const figureList = [];
  let peopleMarks = new Map();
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
  const overlays = new THREE.Object3D();
  scene.add(overlays);
  const ghost = createGhost(overlays, world, { materialFor, geometryFor, placeBlock, entryAt: cells.at });
  const floodGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const floodMaterial = new THREE.MeshBasicMaterial({
    color: 0x94dff7, opacity: 0.42, transparent: true, depthWrite: false,
  });
  const brokenColor = new THREE.Color(0.7, 0.7, 0.7);
  const regularColor = new THREE.Color(1, 1, 1);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let floodMesh;
  let broken = new Set();
  let digger = null;
  let digKey;
  let digHighlightStart = 0;
  let rockLight = null;
  let highestRock = 2;
  let exposedRocks = new Set();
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
    markers.setPeople(peopleMarks, figureList, overlays);
  }

  function setPeopleMarks(marks) {
    peopleMarks = new Map(marks);
    markers.setPeople(peopleMarks, figureList, overlays);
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
    for (const material of [materials.grass[2], materials.parkGrass]) {
      material.color.setRGB(...(season === 'winter' ? [5.6, 2.45, 15] : [1, 1, 1]));
    }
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

  function writeBrokenColor(mesh, { block, index }) {
    const isBroken = broken.has(block.building);
    if (!isBroken && !mesh.instanceColor) return;
    mesh.setColorAt(index, isBroken ? brokenColor : regularColor);
    mesh.instanceColor.needsUpdate = true;
  }

  function setBroken(ids) {
    broken = new Set(ids);
    for (const [kind, entries] of cells.batches) {
      if (kind === 'rock') continue;
      const mesh = meshes.get(kind);
      for (const entry of entries) writeBrokenColor(mesh, entry);
    }
  }

  function diggable({ block, ghost }) {
    return !ghost && block.y >= 1 && inReach(digger, block) && faces.some(([dx, dy, dz]) => {
      const neighbor = world.get(block.x + dx, block.y + dy, block.z + dz);
      if (!neighbor) return true;
      const { width = 1, depth = width } = BLOCKS[neighbor.kind];
      return width < 1 || depth < 1 || (dy !== 1 && blockHeight(world, neighbor) < 1);
    });
  }

  function writeRockColor(entry, light) {
    const shade = Math.max(0, (entry.block.y - 1) / (highestRock - 1));
    rockColor.lerpColors(lowerRockColor, upperRockColor, shade);
    if (light) rockColor.multiply(light);
    const mesh = meshes.get('rock');
    mesh.setColorAt(entry.index, rockColor);
    mesh.instanceColor.needsUpdate = true;
  }

  function updateRockLight(now) {
    const phase = Math.floor(Math.max(0, now - digHighlightStart) / shineInterval);
    const light = !digger ? null : reducedMotion.matches || phase % 2 === 0 ? rockShine : rockGlow;
    if (light === rockLight) return;
    rockLight = light;
    lightRocks(light);
  }

  function lightRocks(light) {
    for (const entry of exposedRocks) writeRockColor(entry, light);
  }

  // 届いて、ほれる岩だけを光らせ、その数を返す。4分の1マス動くか、街が変わったときだけ数え直す。
  function setDigHighlight(player) {
    const key = player && [player.x, player.y, player.z].map(value => Math.round(value * 4)).join() + `:${world.version}`;
    if (key === digKey) return exposedRocks.size;
    digKey = key;
    const now = performance.now();
    if (player && !digger) digHighlightStart = now;
    if (rockLight) lightRocks(null);
    digger = player && { ...player };
    exposedRocks = new Set(digger ? cells.batches.get('rock')?.filter(diggable) : []);
    if (rockLight) lightRocks(rockLight);
    updateRockLight(now);
    return exposedRocks.size;
  }

  function geometryFor(materialKey) {
    if (materialKey === 'road:ramp') return rampGeometry;
    if (materialKey.startsWith('road:ramp:')) return turningRampGeometry;
    return things.get(materialKey) ?? shapedBlocks[materialKey] ?? geometry;
  }

  function materialFor(key) {
    return things.has(key) ? thingMaterial : materials[key];
  }

  function applyThing(mesh, key) {
    const shape = things.get(key);
    if (!shape) return;
    mesh.geometry = shape;
    mesh.material = thingMaterial;
    pickAsBox(mesh, geometry);
    mesh.boundingSphere = boundsSphere;
  }

  function placeBlock(mesh, { block, turns, height: blockSize }, index, scale) {
    const { width = 1, depth = width } = BLOCKS[block.kind];
    matrix.makeRotationY(-turns * Math.PI / 2);
    matrix.scale(instanceScale.set(width * scale, blockSize * scale, depth * scale));
    matrix.setPosition(block.x, block.y - 1 + blockSize / 2, block.z);
    mesh.setMatrixAt(index, matrix);
  }

  function setInstance(entry, scale) {
    const mesh = meshes.get(entry.materialKey);
    placeBlock(mesh, entry, entry.index, scale);
    mesh.instanceMatrix.needsUpdate = true;
  }

  function writeInstance(entry) {
    const effects = entry.ghost ? removed : appearing;
    setInstance(entry, effects.get(entry.key)?.scale ?? 1);
    if (entry.materialKey !== 'rock') writeBrokenColor(meshes.get(entry.materialKey), entry);
  }

  function sync(changedBlocks) {
    if (changedBlocks?.length === 0) return false;
    const materialsChanged = changedBlocks ? cells.update(changedBlocks) : cells.rebuild();
    if (!changedBlocks) {
      const { x0, x1, z0, z1 } = world.bounds;
      boundsSphere.center.set((x0 + x1) / 2, MAX_HEIGHT / 2, (z0 + z1) / 2);
      boundsSphere.radius = Math.hypot((x1 - x0) / 2 + 1, MAX_HEIGHT / 2 + 2, (z1 - z0) / 2 + 1);
    }
    const recreated = new Set();
    for (const materialKey of materialsChanged) {
      const entries = cells.batches.get(materialKey);
      let mesh = meshes.get(materialKey);
      const capacity = mesh?.instanceMatrix.count ?? 0;
      if (capacity < entries.length) {
        if (mesh) {
          scene.remove(mesh);
          mesh.dispose();
        }
        mesh = new THREE.InstancedMesh(geometryFor(materialKey), materialFor(materialKey),
          Math.max(entries.length, capacity * 2, 16));
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.userData.materialKey = materialKey;
        mesh.boundingSphere = boundsSphere;
        applyThing(mesh, materialKey);
        meshes.set(materialKey, mesh);
        scene.add(mesh);
        for (const entry of entries) writeInstance(entry);
        recreated.add(materialKey);
      }
      if (mesh) mesh.count = entries.length;
    }
    for (const entry of cells.dirtyEntries) {
      if (!recreated.has(entry.materialKey)) writeInstance(entry);
    }

    if (materialsChanged.has('rock') || digger) {
      const rocks = cells.batches.get('rock') ?? [];
      const previousHighest = highestRock;
      if (materialsChanged.has('rock')) {
        highestRock = 2;
        for (const { block } of rocks) highestRock = Math.max(highestRock, block.y);
      }
      const recolorAll = recreated.has('rock') || previousHighest !== highestRock;
      const exposed = new Set();
      for (const entry of rocks) {
        const isExposed = Boolean(digger) && diggable(entry);
        if (isExposed) exposed.add(entry);
        if (recolorAll || cells.dirtyEntries.has(entry) || (rockLight && isExposed !== exposedRocks.has(entry))) {
          writeRockColor(entry, isExposed ? rockLight : null);
        }
      }
      exposedRocks = exposed;
    }
    return cells.roadsChanged && cars.sync([...cells.roads.values()]);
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
    return sync(blocks);
  }

  function animateBlocks(now) {
    const expired = [];
    for (const [key, effect] of appearing) {
      const t = Math.min(1, Math.max(0, (now - effect.start) / animationTime));
      effect.scale = 1 + 0.16 * (1 - t) * Math.cos(t * Math.PI * 2);
      const entry = cells.at(key);
      if (entry) setInstance(entry, effect.scale);
      if (t === 1) appearing.delete(key);
    }
    for (const [key, effect] of removed) {
      const t = Math.max(0, (now - effect.start) / animationTime);
      if (t >= 1) {
        removed.delete(key);
        expired.push(effect.block);
      } else {
        effect.scale = t < 0.25 ? 1 + 0.7 * t : 1.175 * (1 - t) / 0.75;
        setInstance(cells.at(key, true), effect.scale);
      }
    }
    if (expired.length) sync(expired);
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
    return raycaster.intersectObjects([...meshes.values()], false);
  }

  function hitEntry(hit) {
    return cells.batches.get(hit.object.userData.materialKey)[hit.instanceId];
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
      const normal = [point.x, point.y, point.z].map(value => Math.round(value) || 0);
      return { x, y, z, normal, high: normal[1] === 0 && hit.point.y > y - 0.4 };
    }
    return null;
  }

  function pickHarvest(screenX, screenY) {
    return setRay(screenX, screenY) ? markers.pickBuilding(raycaster, 'ripe') : null;
  }

  function pickPerson(screenX, screenY) {
    if (!setRay(screenX, screenY)) return null;
    const block = blockHits().find(visibleBlock);
    const people = figureList.at(-1) === avatar ? figureList.slice(0, -1) : figureList;
    return hitPerson(raycaster.ray, people, block?.distance);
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

  // 左右のボタンにかくれない所に見えているか。
  function inView(x, y, z) {
    point.set(x, y, z).project(camera);
    return Math.abs(point.x) < 0.55 && Math.abs(point.y) < 0.9 && Math.abs(point.z) < 1;
  }

  function render(now) {
    resize();
    animateBlocks(now);
    if (digger) updateRockLight(now);
    ghost.animate(now, reducedMotion.matches);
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
    const overlaysVisible = overlays.visible;
    return captureTownPicture(canvas, picture, () => {
      overlays.visible = false;
      scene.fog = null;
      cut.value.set(0, 0, 0);
      if (rockLight) lightRocks(null);
      if (hasAvatar) figures.set(figureList.slice(0, -1));
      aimFromAbove(captureCamera, pose);
      renderer.render(scene, captureCamera);
    }, () => {
      overlays.visible = overlaysVisible;
      scene.fog = fog;
      if (rockLight) lightRocks(rockLight);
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
    ghost.dispose();
    floodMesh?.dispose();
    floodGeometry.dispose();
    floodMaterial.dispose();
    for (const mesh of meshes.values()) mesh.dispose();
    for (const map of new Set([...materialSet].map(material => material.map))) map?.dispose();
    for (const material of materialSet) material.dispose();
    for (const shape of things.values()) shape.dispose();
    if (things.size) thingMaterial.dispose();
    geometry.dispose();
    for (const shape of Object.values(shapedBlocks)) shape.dispose();
    rampGeometry.dispose();
    turningRampGeometry.dispose();
    renderer.dispose();
  }

  resize();
  sync();
  return {
    sync, pick, pickGround, pickHarvest, pickBroken, project, inView, pop, render, capture, dispose, markers, setDigHighlight,
    ready, setInside, setSky, resetCamera, setSeason, setFlood, setBroken, pickPerson, setPeopleMarks,
    setGhost: ghost.setGhost,
    setDoomed: ghost.setDoomed,
    portrait: (character, thumbnail, faceOnly, shirt) =>
      portrait(renderer, character, thumbnail, { faceOnly, shirt, materialFor: figures.materialFor }),
    info: () => {
      const { calls, triangles } = renderer.info.render;
      return { calls, triangles };
    },
    setAnimals: animals.setAnimals,
    setTraffic: cars.setTraffic,
  };
}
