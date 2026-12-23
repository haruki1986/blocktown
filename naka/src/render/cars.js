import * as THREE from 'three';
import { thingMaterial } from '../inside/things.js';
import { roadNeighbors } from '../world/roads.js';

const limit = 5;
const stepMs = 900;
const colors = [0xe97954, 0x48afbd, 0xf2ce65, 0x9a86d2, 0x83c173];
const cellKey = ({ x, y, z }) => `${x},${y},${z}`;

function carGeometry() {
  const side = new THREE.Shape();
  side.moveTo(-0.22, 0);
  side.lineTo(0.22, 0);
  side.lineTo(0.22, 0.11);
  side.lineTo(0.10, 0.11);
  side.lineTo(0.03, 0.20);
  side.lineTo(-0.14, 0.20);
  side.lineTo(-0.20, 0.11);
  const geometry = new THREE.ExtrudeGeometry(side, { depth: 0.25, bevelEnabled: false });
  return geometry.translate(0, 0.02, -0.125);
}

export function createCars(scene, world, roadHeight) {
  const geometry = carGeometry();
  const material = new THREE.MeshLambertMaterial();
  const mesh = new THREE.InstancedMesh(geometry, material, limit);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.visible = false;
  colors.forEach((color, i) => mesh.setColorAt(i, new THREE.Color(color)));
  scene.add(mesh);

  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Euler(0, 0, 0, 'YZX');
  let rest;
  let roadVersion;
  let routes = [];
  let count = 0;

  function sync(roads) {
    const version = roads.map(({ key, road, covered }) =>
      `${key}:${road.shape}:${road.turns}:${road.entries ?? 0}:${Number(covered)}`).join(';');
    if (version === roadVersion) return false;
    roadVersion = version;
    const uncovered = roads.filter(({ covered }) => !covered);
    const cells = new Map(uncovered.map(({ key, block: { x, y, z }, road }) => {
      const surface = y - 1 + roadHeight;
      const rise = road.shape === 'ramp' && !(road.entries & 0b1010) ? 0.5 : 0;
      return [key, { x, y, z, key, surface, center: surface + rise }];
    }));
    const routeStarts = [...cells.values()];
    routes = routeStarts.length ? Array.from({ length: limit }, (_, i) => {
      let cell = routeStarts[Math.floor(i * routeStarts.length / limit)];
      let previous;
      const steps = [];
      for (let step = 0; step < 12; step++) {
        const neighbors = roadNeighbors(world, cell.x, cell.y, cell.z)
          .map(neighbor => cells.get(cellKey(neighbor))).filter(Boolean);
        const choices = neighbors.filter(neighbor => neighbor !== previous);
        const next = choices.length ? choices[(i + step) % choices.length] : neighbors[0];
        if (!next) break;
        steps.push({ from: cell, to: next, edge: Math.max(cell.surface, next.surface) });
        previous = cell;
        cell = next;
      }
      if (!steps.length) {
        const left = { ...cell, x: cell.x - 0.24 };
        const right = { ...cell, x: cell.x + 0.24 };
        steps.push({ from: left, to: right, edge: cell.center });
      }
      return steps;
    }) : [];
    return true;
  }

  function setTraffic(traffic) {
    count = Math.min(limit, Math.round(traffic / 20));
  }

  function animate(now, reducedMotion) {
    mesh.count = Math.min(count, routes.length);
    mesh.visible = mesh.count > 0;
    if (rest) {
      rest.count = mesh.count;
      rest.visible = mesh.visible;
    }
    if (!mesh.visible) return;
    for (let i = 0; i < mesh.count; i++) {
      const route = routes[i];
      const elapsed = (reducedMotion ? 0 : now / stepMs) + i * 0.41;
      const step = Math.floor(elapsed) % (route.length * 2);
      const reverse = step >= route.length;
      const { from, to, edge } = route[reverse ? 2 * route.length - step - 1 : step];
      const fraction = elapsed % 1;
      const t = reverse ? 1 - fraction : fraction;
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const firstHalf = t < 0.5;
      const y = firstHalf ? THREE.MathUtils.lerp(from.center, edge, t * 2)
        : THREE.MathUtils.lerp(edge, to.center, t * 2 - 1);
      const rise = firstHalf ? edge - from.center : to.center - edge;
      const pitch = Math.atan2((reverse ? -2 : 2) * rise, Math.hypot(dx, dz));
      rotation.set(0, Math.atan2(-dz, dx) + (reverse ? Math.PI : 0), pitch);
      matrix.makeRotationFromEuler(rotation);
      matrix.setPosition(from.x + dx * t, y, from.z + dz * t);
      mesh.setMatrixAt(i, matrix);
      rest?.setMatrixAt(i, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (rest) rest.instanceMatrix.needsUpdate = true;
  }

  function setModels(models) {
    const body = models.get('carBody');
    const parts = models.get('carRest');
    if (!body || !parts) return;
    mesh.geometry = body;
    mesh.material = thingMaterial;
    if (rest) {
      rest.geometry = parts;
    } else {
      rest = new THREE.InstancedMesh(parts, thingMaterial, limit);
      rest.instanceMatrix.copy(mesh.instanceMatrix);
      rest.frustumCulled = false;
      rest.count = mesh.count;
      rest.visible = mesh.visible;
      scene.add(rest);
    }
  }

  function dispose() {
    scene.remove(mesh);
    mesh.dispose();
    if (rest) {
      scene.remove(rest);
      rest.dispose();
    }
    geometry.dispose();
    material.dispose();
  }

  return { sync, setTraffic, setModels, animate, dispose };
}
