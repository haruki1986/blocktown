import * as THREE from 'three';
import { pivots, swing } from './characters.js';
import { GLTFLoader } from './lib/loaders/GLTFLoader.js';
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

// Blenderの形と動き。使う前に loadModel を待つ。
const loaded = new Map();
export async function loadModel(character) {
  const gltf = await new GLTFLoader().loadAsync(new URL(character.model, import.meta.url).href);
  loaded.set(character, gltf);
}

function blenderPerson(character, material) {
  const { scene: model, animations } = loaded.get(character);
  const root = new THREE.Group();
  model.traverse(node => {
    if (!node.isMesh) return;
    node.material = material;
    node.frustumCulled = false;
  });
  root.add(model);
  const mixer = new THREE.AnimationMixer(model);
  const [walk, idle] = ['walk', 'idle'].map(name => {
    const action = mixer.clipAction(THREE.AnimationClip.findByName(animations, name));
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
  };
  return { root, pose };
}

export function createFigures(scene) {
  // 顔は日かげになりやすいので、街のブロックより少し明るくする。
  const material = new THREE.MeshLambertMaterial({
    vertexColors: true, color: new THREE.Color().setScalar(1.45),
  });
  const people = new Map();

  function personFor(character) {
    if (people.has(character)) return people.get(character);
    if (character.model) {
      const person = blenderPerson(character, material);
      scene.add(person.root);
      people.set(character, person);
      return person;
    }
    const root = new THREE.Group();
    const joints = {};
    for (const [limb, geometry] of modelFor(character)) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...pivots[limb]);
      joints[limb] = mesh;
      root.add(mesh);
    }
    root.scale.setScalar(character.scale);
    scene.add(root);
    const person = { root, joints };
    people.set(character, person);
    return person;
  }

  function set(list) {
    for (const { root } of people.values()) root.visible = false;
    for (const { character, x, y, z, facing, phase, amount } of list) {
      const { root, joints, pose } = personFor(character);
      root.visible = true;
      root.position.set(x, y, z);
      root.rotation.y = facing;
      if (pose) {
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

  function dispose() {
    for (const [character, { root }] of people) {
      scene.remove(root);
      if (character.model) continue;
      for (const geometry of modelFor(character).values()) geometry.dispose();
    }
    people.clear();
    material.dispose();
  }

  return { set, dispose };
}

// The offscreen target stores linear RGB. Canvas ImageData uses sRGB.
function srgbByte(byte) {
  const linear = byte / 255;
  return 255 * (linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055);
}

export function portrait(renderer, character, canvas2d, pose = {}) {
  const { width, height } = canvas2d;
  const context = canvas2d.getContext('2d');
  const scene = new THREE.Scene();
  const figures = createFigures(scene);
  const halfHeight = 0.5;
  const halfWidth = halfHeight * width / height;
  const camera = new THREE.OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, 0.1, 10);
  camera.position.set(0.9, 0.8, -3);
  camera.lookAt(0, 0.445, 0);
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
    figures.set([{ character, x: 0, y: 0, z: 0, facing: 0, phase: 0, amount: 0, ...pose }]);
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
