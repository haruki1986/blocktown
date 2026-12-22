import * as THREE from 'three';
import { makeMaterials } from '../src/render/textures.js';
import { roadShape } from '../src/world/roads.js';
import { cadence } from './characters.js';
import { createFigures, loadModels, portrait } from './figures.js';
import { applySkin } from './skins.js';
import { blockBox, cameraRoom } from './walk.js';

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
  let pose;
  let wasFirst = false;
  let settling = 0;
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
    camera.fov = camera.aspect < 0.8 ? 68 : 58;
    camera.updateProjectionMatrix();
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
    const place = (back, up) => point.set(eye.x - forwardX * back, eye.y + up, eye.z - forwardZ * back);
    // back と up の向きへ、ぶつかるまで下がる。
    const reach = (back, up) => {
      let free = 0;
      for (let d = 0.1; d <= 3.3; d += 0.1) {
        if (!cameraRoom(world, place(back * d, up * d), 0.12)) break;
        free = d;
      }
      return free;
    };
    let next = { tilt: pitch, back: 0, up: 0 };
    if (!first) {
      let best = 0;
      // 後ろがふさがっていたら上へ回り、それでもだめなら真上から見下ろす。
      for (const extra of [0, 0.25, 0.5, 0.75, 1]) {
        const tilt = Math.max(-1.3, pitch - 0.14 - extra);
        const free = reach(Math.cos(tilt), -Math.sin(tilt));
        if (free > best) {
          best = free;
          next = { tilt, back: Math.cos(tilt) * free, up: -Math.sin(tilt) * free };
        }
        if (best >= 2.2) break;
      }
      if (best < 2.2) {
        const free = Math.min(2.6, reach(0, 1));
        if (free > best) next = { tilt: -1.2, back: 0, up: free };
      }
    }
    if (!pose || first !== wasFirst) pose = { ...next };
    wasFirst = first;
    const ease = 1 - Math.exp(-7 * dt);
    const shifted = Math.abs(next.back - pose.back) + Math.abs(next.up - pose.up) > 0.6;
    for (const key of ['tilt', 'back', 'up']) {
      // 見回しは指にすぐついてくる。場所が大きく変わるときだけ、なめらかに動かす。
      pose[key] = shifted || settling > 0 ? pose[key] + (next[key] - pose[key]) * ease : next[key];
    }
    settling = shifted ? 0.5 : Math.max(0, settling - dt);
    if (!cameraRoom(world, place(pose.back, pose.up), 0.05)) pose = { ...next };
    camera.position.copy(place(pose.back, pose.up));
    direction.set(forwardX * Math.cos(pose.tilt), Math.sin(pose.tilt), forwardZ * Math.cos(pose.tilt));
    camera.lookAt(aim.copy(camera.position).add(direction));
    camera.updateMatrixWorld();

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
    const near = first ? 0.45 : pose.back - 0.3;
    for (const resident of residents) {
      const ahead = (resident.x - camera.position.x) * forwardX + (resident.z - camera.position.z) * forwardZ;
      const side = (resident.x - camera.position.x) * forwardZ - (resident.z - camera.position.z) * forwardX;
      if (ahead < near && ahead > -0.5 && Math.abs(side) < 0.55) continue;
      figureList.push(resident);
    }
    if (!first && Math.hypot(pose.back, pose.up) >= 0.7) figureList.push(avatar);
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
      pose = undefined;
      settling = avatar.facing = avatar.phase = avatar.amount = 0;
      lastX = lastZ = undefined;
    },
  };
}
