import * as THREE from 'three';
import { pivots, residents, swing } from './characters.js';
import { createCloth } from './cloth.js';
import { GLTFLoader } from '../../vendor/three-addons/loaders/GLTFLoader.js';
import { shapes } from './soft.js';

const models = new WeakMap();
const limbs = Object.keys(pivots);

// 体・両手・両足ごとに、丸い部品を1つの形にまとめる。
function modelFor(character) {
  if (models.has(character)) return models.get(character);
  const color = new THREE.Color();
  const matrix = new THREE.Matrix4();
  const point = new THREE.Vector3();
  const model = new Map();
  for (const limb of limbs) {
    const position = [];
    const normal = [];
    const colors = [];
    const index = [];
    const [px, py, pz] = pivots[limb];
    for (const part of character.parts) {
      if (part.limb !== limb) continue;
      const shape = shapes[part.shape](part);
      const start = position.length / 3;
      matrix.makeRotationZ(part.turn ?? 0);
      color.set(part.color);
      for (let i = 0; i < shape.position.length; i += 3) {
        point.fromArray(shape.position, i).applyMatrix4(matrix);
        position.push(point.x + part.at[0] - px, point.y + part.at[1] - py, point.z + part.at[2] - pz);
        point.fromArray(shape.normal, i).applyMatrix4(matrix);
        normal.push(point.x, point.y, point.z);
        colors.push(color.r, color.g, color.b);
      }
      for (const i of shape.index) index.push(start + i);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    model.set(limb, geometry);
  }
  models.set(character, model);
  return model;
}

// Blenderで作った15人の形と動き。読みこめなかったときは、上の丸い部品の形を使う。
const BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 0.48, 0), 0.65);
// つえや本を持つ手は、あまりふらない。
const calmArms = { grandpa: ['upperR', 'foreR'], teacher: ['upperL', 'foreL'] };
let gltf;
export async function loadModels() {
  gltf ??= await new GLTFLoader().loadAsync(new URL('./models/people.glb', import.meta.url).href);
}

// 形は街を出ても使い回す。描く側の記録だけを消し、前の画面がメモリに残らないようにする。
export function releaseModels() {
  gltf?.scene.traverse(node => node.geometry?.dispose());
}

function blenderPerson(character) {
  const model = gltf.scene.clone();
  const bones = {};
  const others = [];
  let mesh;
  model.traverse(node => {
    if (node.isBone) bones[node.name] = node;
    if (!node.isSkinnedMesh) return;
    if (node.name === character.id) mesh = node;
    else others.push(node);
  });
  for (const other of others) other.removeFromParent();
  mesh.bind(new THREE.Skeleton(
    mesh.skeleton.bones.map(({ name }) => bones[name]), mesh.skeleton.boneInverses,
  ), mesh.bindMatrix);
  mesh.boundingSphere = BOUNDS.clone();
  const root = new THREE.Group();
  root.add(model);
  const calm = (calmArms[character.id] ?? []).map(name => [bones[name], bones[name].quaternion.clone()]);
  const mixer = new THREE.AnimationMixer(model);
  const [walk, idle] = ['walk', 'idle'].map(name => {
    const action = mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, name));
    action.play();
    return action;
  });
  const pose = (phase, amount) => {
    const turn = phase / (Math.PI * 2);
    walk.time = (turn - Math.floor(turn)) * walk.getClip().duration;
    idle.time = performance.now() / 1000 % idle.getClip().duration;
    walk.setEffectiveWeight(amount);
    idle.setEffectiveWeight(1 - amount);
    mixer.update(0);
    for (const [bone, rest] of calm) bone.quaternion.slerp(rest, 0.8);
  };
  return { root, pose, mesh, skeleton: mesh.skeleton };
}

export function createFigures(scene, materialFor) {
  // 顔は日かげになりやすいので、街のブロックより少し明るくする。
  const material = new THREE.MeshLambertMaterial({
    vertexColors: true, color: new THREE.Color().setScalar(1.45),
  });
  const cloth = materialFor ? null : createCloth();
  materialFor ??= cloth.materialFor;
  const people = new Map();
  let loadedModel = gltf;

  function makePerson(character) {
    if (gltf) return blenderPerson(character);
    const root = new THREE.Group();
    const joints = {};
    for (const [limb, geometry] of modelFor(character)) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...pivots[limb]);
      joints[limb] = mesh;
      root.add(mesh);
    }
    return { root, joints };
  }

  function set(list) {
    if (loadedModel !== gltf) {
      clearPeople();
      loadedModel = gltf;
    }
    for (const pool of people.values()) {
      pool.used = 0;
      for (const { root } of pool.instances) root.visible = false;
    }
    for (const { character, x, y, z, facing, phase, amount, shirt } of list) {
      if (!people.has(character)) people.set(character, { used: 0, instances: [] });
      const pool = people.get(character);
      const { instances } = pool;
      const index = pool.used++;
      if (index === instances.length) {
        const person = makePerson(character);
        person.root.scale.setScalar(character.scale);
        scene.add(person.root);
        instances.push(person);
      }
      const { root, joints, pose, mesh } = instances[index];
      root.visible = true;
      root.position.set(x, y, z);
      root.rotation.y = facing;
      if (pose) {
        mesh.material = residents.includes(character) ? materialFor(shirt) : material;
        pose(phase, amount);
        continue;
      }
      for (const limb of limbs) {
        let strength = amount;
        if ((character.id === 'grandpa' && limb === 'armR')
          || (character.id === 'teacher' && limb === 'armL')) strength *= 0.2;
        joints[limb].rotation.x = swing(limb, phase, strength);
      }
    }
  }

  function clearPeople() {
    for (const [character, { instances }] of people) {
      for (const { root, skeleton } of instances) {
        scene.remove(root);
        skeleton?.dispose();
      }
      if (!loadedModel) {
        for (const geometry of modelFor(character).values()) geometry.dispose();
      }
    }
    people.clear();
  }

  function dispose() {
    clearPeople();
    material.dispose();
    cloth?.dispose();
  }

  return { set, dispose, materialFor };
}

// The offscreen target stores linear RGB. Canvas ImageData uses sRGB.
function srgbByte(byte) {
  const linear = byte / 255;
  return 255 * (linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055);
}

export function portrait(renderer, character, canvas2d, { faceOnly = false, shirt, materialFor } = {}) {
  const { width, height } = canvas2d;
  const context = canvas2d.getContext('2d');
  const scene = new THREE.Scene();
  const figures = createFigures(scene, materialFor);
  const halfHeight = faceOnly ? 0.3 * character.scale : 0.5;
  const middle = faceOnly ? 0.675 * character.scale : 0.445;
  const halfWidth = halfHeight * width / height;
  const camera = new THREE.OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, 0.1, 10);
  camera.position.set(0.9, middle + 0.355, -3);
  camera.lookAt(0, middle, 0);
  const light = new THREE.DirectionalLight(0xffefd8, 1.45);
  light.position.set(-2, 4, -3);
  scene.add(light, new THREE.AmbientLight(0xffffff, 1));

  const target = new THREE.WebGLRenderTarget(width, height, { samples: Math.min(4, renderer.capabilities.maxSamples) });
  const previousTarget = renderer.getRenderTarget();
  const face = renderer.getActiveCubeFace();
  const level = renderer.getActiveMipmapLevel();
  const clearColor = renderer.getClearColor(new THREE.Color());
  const clearAlpha = renderer.getClearAlpha();
  try {
    figures.set([{ character, x: 0, y: 0, z: 0, facing: 0, phase: 0, amount: 0, shirt }]);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    const pixels = new Uint8Array(width * height * 4);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
    const image = context.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const source = ((height - 1 - y) * width + x) * 4;
        const dest = (y * width + x) * 4;
        const alpha = pixels[source + 3];
        if (!alpha) continue;
        for (let channel = 0; channel < 3; channel++) {
          image.data[dest + channel] = srgbByte(pixels[source + channel] * 255 / alpha);
        }
        image.data[dest + 3] = alpha;
      }
    }
    context.putImageData(image, 0, 0);
  } finally {
    renderer.setRenderTarget(previousTarget, face, level);
    renderer.setClearColor(clearColor, clearAlpha);
    figures.dispose();
    target.dispose();
  }
}
