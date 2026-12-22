import * as THREE from 'three';
import { makeMaterials } from '../src/render/textures.js';
import { roadShape } from '../src/world/roads.js';
import { CUT, fieldOfView, HIDE, isCut, makeBoom, SOFT } from './camera.js';
import { cadence } from './characters.js';
import { createFigures, loadModels, portrait } from './figures.js';
import { applySkin } from './skins.js';
import { blockBox, cameraRoom } from './walk.js';

// カメラと自分のあいだにある所を、あみ目にすかす。すぐ目の前は消す（camera.js の isCut と同じ所）。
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

export function makeView(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xb8e4f5);
  scene.fog = new THREE.Fog(scene.background, 13, 34);
  const camera = new THREE.PerspectiveCamera(58, 1, 0.035, 55);
  const sun = new THREE.DirectionalLight(0xfff3d7, 1.5);
  sun.position.set(-9, 18, 10);
  scene.add(sun, new THREE.AmbientLight(0xffffff, 1));

  const figures = createFigures(scene);
  const figureList = [];
  const avatar = { character: null, x: 0, y: 0, z: 0, facing: 0, phase: 0, amount: 0 };
  const materials = makeMaterials();
  const skinReady = applySkin(materials);
  const cut = { value: new THREE.Vector3() };
  for (const kind of SOFT) {
    for (const material of [materials[kind]].flat()) seeThrough(material, cut);
  }
  const cube = new THREE.BoxGeometry();
  const matrix = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const pointer = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const eye = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const point = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const batches = new Map();
  const popMotion = window.matchMedia('(prefers-reduced-motion: no-preference)');
  let effect;
  let world;
  let width, height, ratio;
  let boom = null;
  let wasFirst = false;
  let cutting = false;
  let lastX, lastZ;

  function write(mesh, index, { block, turns, box }, lift = 0) {
    const top = block.kind === 'water' ? block.y - 0.14 : box.top;
    const blockHeight = top - box.bottom;
    const w = box.x1 - box.x0;
    const d = box.z1 - box.z0;
    matrix.makeRotationY(-turns * Math.PI / 2);
    matrix.scale(scale.set(turns % 2 ? d : w, blockHeight, turns % 2 ? w : d));
    matrix.setPosition(block.x, box.bottom + blockHeight / 2 + lift, block.z);
    mesh.setMatrixAt(index, matrix);
    mesh.instanceMatrix.needsUpdate = true;
  }

  function sync(nextWorld, added) {
    world = nextWorld;
    for (const { mesh } of batches.values()) {
      scene.remove(mesh);
      mesh.dispose();
    }
    batches.clear();
    effect = null;
    function add(block) {
      const road = block.kind === 'road' && roadShape(world, block.x, block.y, block.z);
      const key = road ? `road:${road.shape}` : block.kind;
      const turns = road ? road.turns : (block.turns ?? 0);
      if (!batches.has(key)) batches.set(key, { entries: [] });
      batches.get(key).entries.push({ block, turns, box: blockBox({ ...block, turns }) });
    }
    for (const block of world.all()) {
      add(block);
      if (block.bridge) add({ ...block, kind: 'water', underBridge: true });
    }
    for (const [key, batch] of batches) {
      const { entries } = batch;
      const mesh = new THREE.InstancedMesh(cube, materials[key], entries.length);
      mesh.userData.entries = entries;
      batch.mesh = mesh;
      scene.add(mesh);
      entries.forEach((entry, index) => {
        write(mesh, index, entry);
        if (entry.block === added && popMotion.matches) {
          effect = { mesh, index, entry, elapsed: 0 };
        }
      });
      mesh.computeBoundingSphere();
      mesh.boundingSphere.radius += 0.2;
    }
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const r = Math.min(devicePixelRatio || 1, 2);
    if (!w || !h || (w === width && h === height && r === ratio)) return;
    width = w;
    height = h;
    ratio = r;
    camera.aspect = w / h;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
  }

  function render(dt, player, shownY, yaw, pitch, first, residents, character) {
    resize();
    if (effect && dt) {
      const { mesh, index, entry } = effect;
      effect.elapsed += dt;
      const t = Math.min(1, effect.elapsed / 0.26);
      write(mesh, index, entry, t === 1 ? 0 : 0.13 * Math.sin(Math.PI * t));
      if (t === 1) effect = null;
    }

    eye.set(player.x, shownY + 0.66, player.z);
    if (!cameraRoom(world, eye, 0.05)) eye.y = player.y + 0.66;
    const forwardX = Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    if (!boom || first !== wasFirst) boom = makeBoom();
    wasFirst = first;
    const { distance: back, tilt } = boom(world, eye, yaw, pitch, dt, first);
    camera.fov = fieldOfView(back, camera.aspect);
    camera.updateProjectionMatrix();
    direction.set(forwardX * Math.cos(tilt), Math.sin(tilt), forwardZ * Math.cos(tilt));
    camera.position.copy(eye).addScaledVector(direction, -back);
    camera.lookAt(aim.copy(camera.position).add(direction));
    camera.updateMatrixWorld();
    // 自分が見えているときだけ、あいだの木をすかす。
    cutting = back >= HIDE;
    if (cutting) cut.value.copy(eye).applyMatrix4(camera.matrixWorldInverse);
    else cut.value.set(0, 0, 0);

    const dx = player.x - (lastX ?? player.x);
    const dz = player.z - (lastZ ?? player.z);
    lastX = player.x;
    lastZ = player.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 0.002) {
      const turn = Math.atan2(-dx, -dz) - avatar.facing;
      avatar.facing += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-14 * dt));
    }
    avatar.character = character;
    avatar.x = player.x;
    avatar.y = shownY;
    avatar.z = player.z;
    if (dt) avatar.phase += cadence(distance / dt) * dt;
    const strength = dt ? Math.min(1, distance / (3 * dt)) : 0;
    avatar.amount += (strength - avatar.amount) * (1 - Math.exp(-10 * dt));
    figureList.length = 0;
    // カメラと自分のあいだに来た住民は、自分が見えなくなるのでかかない。
    const near = back < HIDE ? 0.45 : back * Math.cos(tilt) - 0.3;
    for (const resident of residents) {
      const ahead = (resident.x - camera.position.x) * forwardX + (resident.z - camera.position.z) * forwardZ;
      const side = (resident.x - camera.position.x) * forwardZ - (resident.z - camera.position.z) * forwardX;
      if (ahead < near && ahead > -0.5 && Math.abs(side) < 0.55) continue;
      figureList.push(resident);
    }
    if (back >= HIDE) figureList.push(avatar);
    figures.set(figureList);
    renderer.render(scene, camera);
  }

  function pick(x, y) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2);
    ray.setFromCamera(pointer, camera);
    const hits = ray.intersectObjects([...batches.values()].map(({ mesh }) => mesh));
    for (const hit of hits) {
      const { block } = hit.object.userData.entries[hit.instanceId];
      if (block.underBridge) continue;
      if (cutting && SOFT.has(block.kind) && isCut(hit.point, camera.position, eye)) continue;
      hit.object.getMatrixAt(hit.instanceId, matrix);
      const normal = point.copy(hit.face.normal).transformDirection(matrix).toArray().map(Math.round);
      return { block, point: hit.point, normal };
    }
    return null;
  }

  canvas.addEventListener('webglcontextlost', event => event.preventDefault());
  return {
    sync, render, pick, skinReady, loadModels,
    portrait: (character, thumbnail) => portrait(renderer, character, thumbnail),
    resetCamera() {
      boom = null;
      avatar.facing = avatar.phase = avatar.amount = 0;
      lastX = lastZ = undefined;
    },
  };
}
