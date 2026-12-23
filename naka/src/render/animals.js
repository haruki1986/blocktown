import * as THREE from 'three';
import { thingMaterial } from '../inside/things.js';
import { BLOCKS } from '../world/blocks.js';

const limit = 20;
const ranchKinds = ['cow', 'cow', 'chicken', 'chicken'];

// Boxes face local +z. The last value is the color of the part.
const cow = [
  [0, 0.20, -0.04, 0.30, 0.23, 0.38, '#f7eee0'],
  [0, 0.26, 0.20, 0.25, 0.20, 0.17, '#e7d7c5'],
  [0, 0.21, 0.29, 0.21, 0.10, 0.08, '#d69c91'],
  [-0.15, 0.33, 0.18, 0.09, 0.05, 0.08, '#77564b'],
  [0.15, 0.33, 0.18, 0.09, 0.05, 0.08, '#77564b'],
  [-0.15, 0.22, -0.07, 0.03, 0.13, 0.14, '#58463f'],
  [0.08, 0.32, -0.12, 0.12, 0.03, 0.13, '#58463f'],
];
const chicken = [
  [0, 0.12, -0.025, 0.19, 0.16, 0.23, '#fff4d6'],
  [0, 0.23, 0.08, 0.14, 0.15, 0.12, '#fff4d6'],
  [0, 0.32, 0.08, 0.05, 0.06, 0.09, '#d9574b'],
  [0, 0.22, 0.16, 0.07, 0.05, 0.07, '#e5a844'],
  [0, 0.18, -0.15, 0.12, 0.10, 0.08, '#e4ccac'],
];
for (const side of [-1, 1]) {
  for (const z of [-0.15, 0.085]) cow.push([side * 0.095, 0.065, z, 0.07, 0.13, 0.07, '#77564b']);
  cow.push([side * 0.087, 0.28, 0.29, 0.03, 0.03, 0.02, '#43312d']);
  chicken.push([side * 0.05, 0.04, 0.015, 0.03, 0.08, 0.04, '#e5a844']);
  chicken.push([side * 0.06, 0.26, 0.141, 0.024, 0.026, 0.016, '#43312d']);
}
const parts = { cow, chicken };

export function ranchAnimals(buildings) {
  const list = [];
  for (const { kind, x, y, z } of buildings) {
    if (kind !== 'ranch') continue;
    for (const animal of ranchKinds) list.push({ kind: animal, x, y: y - 1 + BLOCKS.ranchGrass.height, z });
    if (list.length === limit) break;
  }
  return list;
}

export function createAnimals(scene) {
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshLambertMaterial();
  const mesh = new THREE.InstancedMesh(geometry, material, limit * Math.max(cow.length, chicken.length));
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const transform = new THREE.Object3D();
  const color = new THREE.Color();
  const models = new Map();
  let animals = [];
  let lastTime = 0;

  // x and z are the center of the pen. y is the surface of its floor.
  function setAnimals(list, now = 0) {
    animals = list.slice(0, limit);
    mesh.count = 0;
    for (const { kind } of animals) {
      if (models.has(kind)) continue;
      for (const part of parts[kind]) mesh.setColorAt(mesh.count++, color.set(part[6]));
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    animate(now);
  }

  function animate(now) {
    lastTime = now;
    for (const model of models.values()) model.count = 0;
    let index = 0;
    for (const [i, { kind, x, y = 0, z }] of animals.entries()) {
      const phase = i * Math.PI / 2 + now * 0.0008;
      const sin = Math.sin(phase);
      const cos = Math.cos(phase);
      const walkX = x + 0.44 * cos;
      const walkZ = z + 0.44 * sin;
      const bob = 0.025 * Math.abs(Math.sin(now * 0.013 + i));
      transform.rotation.y = -phase;
      const model = models.get(kind);
      if (model) {
        transform.position.set(walkX, y + bob, walkZ);
        transform.scale.setScalar(1);
        transform.updateMatrix();
        model.setMatrixAt(model.count++, transform.matrix);
        continue;
      }
      for (const [dx, dy, dz, width, height, depth] of parts[kind]) {
        transform.position.set(walkX + dx * cos - dz * sin, y + dy + bob, walkZ + dx * sin + dz * cos);
        transform.scale.set(width, height, depth);
        transform.updateMatrix();
        mesh.setMatrixAt(index++, transform.matrix);
      }
    }
    if (index) mesh.instanceMatrix.needsUpdate = true;
    for (const model of models.values()) {
      if (model.count) model.instanceMatrix.needsUpdate = true;
    }
  }

  function setModels(shapes) {
    for (const kind of Object.keys(parts)) {
      const shape = shapes.get(kind);
      if (!shape) continue;
      const model = models.get(kind);
      if (model) {
        model.geometry = shape;
      } else {
        const mesh = new THREE.InstancedMesh(shape, thingMaterial, limit);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        models.set(kind, mesh);
        scene.add(mesh);
      }
    }
    setAnimals(animals, lastTime);
  }

  function dispose() {
    scene.remove(mesh);
    mesh.dispose();
    for (const model of models.values()) {
      scene.remove(model);
      model.dispose();
    }
    material.dispose();
    geometry.dispose();
  }

  return { setAnimals, setModels, animate, dispose };
}
