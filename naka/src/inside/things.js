import * as THREE from 'three';
import { GLTFLoader } from '../../vendor/three-addons/loaders/GLTFLoader.js';

export const thingMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });

let loading;
export function loadThings() {
  loading ??= new GLTFLoader().loadAsync(new URL('./models/things.glb', import.meta.url).href).then(({ scene }) => {
    const models = new Map();
    scene.traverse(node => {
      if (node.isMesh) models.set(node.name, node.geometry);
    });
    return models;
  }).catch(error => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export function pickAsBox(mesh, box) {
  const raycast = mesh.raycast;
  mesh.boundingSphere = null;
  mesh.raycast = function (raycaster, hits) {
    const geometry = this.geometry;
    this.geometry = box;
    try {
      raycast.call(this, raycaster, hits);
    } finally {
      this.geometry = geometry;
    }
  };
}
