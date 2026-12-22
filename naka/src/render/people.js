import * as THREE from 'three';

const limit = 30;
export const shirtColors = ['#de5255', '#328fbb', '#e6a62e', '#6b9f48', '#a16dca', '#40a996'];
export const hairColors = ['#382e31', '#684333', '#a66538', '#443f5b'];
export const skinColor = '#efbb8c';

function markMaterial(mark, background) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = background;
  ctx.fillRect(2, 2, 60, 60);
  ctx.strokeStyle = '#163e49';
  ctx.lineWidth = 3;
  ctx.strokeRect(3, 3, 58, 58);
  ctx.fillStyle = '#163e49';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(mark, 32, 33);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map, alphaTest: 0.5 });
}

export function createPeople(scene, camera) {
  const cube = new THREE.BoxGeometry();
  const plate = new THREE.PlaneGeometry();
  const bodyMaterial = new THREE.MeshLambertMaterial();
  const figure = batch(cube, bodyMaterial, 3 * limit);
  const marks = new Map([
    ['!', batch(plate, markMaterial('!', '#f5ffff'), limit)],
    ['★', batch(plate, markMaterial('★', '#ffe694'), limit)],
  ]);
  const batches = [figure, ...marks.values()];
  const shirts = shirtColors.map(color => new THREE.Color(color));
  const hair = hairColors.map(color => new THREE.Color(color));
  const skin = new THREE.Color(skinColor);
  const transform = new THREE.Object3D();
  const visible = [];

  function batch(geometry, material, count) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { mesh, ids: [] };
  }

  function add({ mesh, ids }, id, x, y, z, width, height, depth, color) {
    const index = mesh.count++;
    transform.position.set(x, y, z);
    transform.scale.set(width, height, depth);
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
    if (color) mesh.setColorAt(index, color);
    ids[index] = id;
  }

  function set(people, target) {
    visible.length = 0;
    const rank = people.length > limit;
    for (const person of people) {
      const { from, to, t, mark } = person;
      const x = THREE.MathUtils.lerp(from.x, to.x, t);
      const z = THREE.MathUtils.lerp(from.z, to.z, t);
      if (!rank) {
        visible.push({ person, x, z });
        continue;
      }
      const priority = Number(Boolean(mark));
      const distance = (x - target.x) ** 2 + (z - target.z) ** 2;
      let low = 0;
      let high = visible.length;
      while (low < high) {
        const mid = (low + high) >> 1;
        const other = visible[mid];
        if (priority > other.priority || (priority === other.priority && distance < other.distance)) high = mid;
        else low = mid + 1;
      }
      if (low === limit) continue;
      visible.splice(low, 0, { person, x, z, priority, distance });
      if (visible.length > limit) visible.pop();
    }
    for (const { mesh, ids } of batches) {
      mesh.count = 0;
      ids.length = 0;
    }
    transform.quaternion.identity();
    for (const entry of visible) {
      const { person: { id, look, from, to, t }, x, z } = entry;
      const y = THREE.MathUtils.lerp(from.y, to.y, t);
      entry.y = y;
      add(figure, id, x, y + 0.20, z, 0.27, 0.40, 0.23, shirts[look.shirt]);
      add(figure, id, x, y + 0.55, z, 0.32, 0.30, 0.29, skin);
      add(figure, id, x, y + 0.74, z, 0.34, 0.10, 0.31, hair[look.hair]);
    }
    transform.quaternion.copy(camera.quaternion);
    for (const { person: { id, mark }, x, y, z } of visible) {
      if (mark) add(marks.get(mark), id, x, y + 1.18, z, 0.64, 0.64, 1);
    }
    for (const { mesh } of batches) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  function pick(raycaster) {
    let nearest = null;
    for (const { mesh, ids } of batches) {
      if (mesh.count === 0) continue;
      mesh.computeBoundingSphere();
      const [hit] = raycaster.intersectObject(mesh, false);
      if (hit && (!nearest || hit.distance < nearest.distance)) {
        nearest = { id: ids[hit.instanceId], distance: hit.distance };
      }
    }
    return nearest;
  }

  function dispose() {
    for (const { mesh } of batches) {
      scene.remove(mesh);
      mesh.material.map?.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    cube.dispose();
    plate.dispose();
  }

  return { set, pick, dispose };
}
