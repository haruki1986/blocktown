import * as THREE from 'three';
import { blockHeight, cellKey, rampHeight } from './cells.js';
import { roadShape } from '../world/roads.js';

const goodColor = 0xd6ffe6;
const badColor = 0xa0a0a0;

function instanceBatches(parent, geometryFor, materialFor, place, renderOrder) {
  const batches = new Map();

  function set(entries) {
    const groups = new Map();
    for (const entry of entries) {
      const key = entry.materialKey;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(entry);
    }
    for (const [key, batch] of batches) {
      if (batch.mesh.count && !groups.has(key)) {
        batch.mesh.count = 0;
        batch.signature = '';
      }
    }
    for (const [key, group] of groups) {
      const signature = JSON.stringify(group.map(({ block: { x, y, z, kind }, turns, height }) =>
        [x, y, z, kind, turns, height]));
      let batch = batches.get(key);
      if (batch?.signature === signature) continue;
      const capacity = batch?.mesh.instanceMatrix.count ?? 0;
      if (capacity < group.length) {
        if (batch) {
          parent.remove(batch.mesh);
          batch.mesh.dispose();
        }
        const mesh = new THREE.InstancedMesh(
          geometryFor(key), materialFor(key), Math.max(8, capacity * 2, group.length),
        );
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.renderOrder = renderOrder;
        batch = { mesh };
        batches.set(key, batch);
        parent.add(mesh);
      }
      const { mesh } = batch;
      mesh.count = group.length;
      group.forEach((entry, index) => place(mesh, entry, index));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      batch.signature = signature;
    }
  }

  function dispose() {
    for (const { mesh } of batches.values()) {
      parent.remove(mesh);
      mesh.dispose();
    }
    batches.clear();
  }

  function refreshShapes() {
    for (const [key, { mesh }] of batches) {
      const shape = geometryFor(key);
      if (shape === mesh.geometry) continue;
      mesh.geometry = shape;
      mesh.material = materialFor(key);
      mesh.computeBoundingSphere();
    }
  }

  return { set, refreshShapes, dispose };
}

function previewEntry(world, block) {
  if (block.kind === 'road') {
    const { shape, turns, entries } = roadShape(world, block.x, block.y, block.z);
    const ramp = shape === 'ramp';
    const suffix = ramp && (entries & 0b1010) !== 0 ? `:${entries}` : '';
    return {
      block, turns, materialKey: `road:${shape}${suffix}`,
      height: ramp ? rampHeight : blockHeight(world, block),
    };
  }
  const materialKey = block.kind === 'kilnBrick' ? 'kilnFire' : block.kind;
  return { block, turns: block.turns ?? 0, materialKey, height: blockHeight(world, block) };
}

export function createGhost(parent, world, { materials, materialFor = key => materials[key], geometryFor, placeBlock, entryAt }) {
  const copies = new Map();
  const tint = new THREE.Color();
  const tile = new THREE.PlaneGeometry(0.98, 0.98).rotateX(-Math.PI / 2);
  const tileMatrix = new THREE.Matrix4();
  const paint = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.48 });
  const tileMaterials = { cells: paint(), front: paint() };
  const glow = new THREE.MeshBasicMaterial({
    color: 0xfff2a5, transparent: true, depthWrite: false, opacity: 0.55,
  });
  let allowed;

  function updateCopy(source, copy) {
    const map = allowed ? source.map : null;
    const vertexColors = allowed && source.vertexColors;
    if (copy.map !== map || copy.vertexColors !== vertexColors) {
      copy.map = map;
      copy.vertexColors = vertexColors;
      copy.needsUpdate = true;
    }
    copy.opacity = allowed ? 0.6 : 0.4;
    copy.color.copy(tint);
    copy.emissive?.set(allowed ? 0x2c6b42 : 0x3a3a3a);
  }

  function refreshMaps() {
    for (const [source, copy] of copies) updateCopy(source, copy);
  }

  function cloneMaterial(source) {
    if (!copies.has(source)) {
      const copy = source.clone();
      copy.transparent = true;
      copy.depthWrite = false;
      updateCopy(source, copy);
      copies.set(source, copy);
    }
    return copies.get(source);
  }

  function previewMaterial(key) {
    const original = materialFor(key);
    return Array.isArray(original) ? original.map(cloneMaterial) : cloneMaterial(original);
  }

  const preview = instanceBatches(parent, geometryFor, previewMaterial,
    (mesh, entry, index) => placeBlock(mesh, entry, index, 1), 1);
  const doomed = instanceBatches(parent, geometryFor, () => glow,
    (mesh, entry, index) => placeBlock(mesh, entry, index, 1.045), 1);
  const tiles = instanceBatches(parent, () => tile, key => tileMaterials[key],
    (mesh, { block: { x, z }, height }, index) => mesh.setMatrixAt(index, tileMatrix.makeTranslation(x, height, z)), 1);

  function tileEntry(block, materialKey, lift) {
    const { x, y, z } = block;
    const water = world.get(x, y, z);
    const height = y - 1 + (water?.kind === 'water' ? blockHeight(world, water) : 0);
    return { block, materialKey, height: height + lift };
  }

  function setGhost(ghost) {
    if (!ghost) {
      preview.set([]);
      tiles.set([]);
      return;
    }
    const { blocks, cells, front, ok } = ghost;
    if (allowed !== ok) {
      allowed = ok;
      tint.set(ok ? goodColor : badColor);
      tileMaterials.cells.color.set(ok ? 0x8de7ac : 0x969696);
      tileMaterials.front.color.set(ok ? 0xffdd7b : 0xd0d0d0);
      refreshMaps();
    }
    const byCell = new Map(blocks.map(block => [cellKey(block), block]));
    const planned = { get: (x, y, z) => byCell.get(`${x},${y},${z}`) ?? world.get(x, y, z) };
    preview.set(blocks.map(block => previewEntry(planned, block)));
    tiles.set([
      ...cells.map(cell => tileEntry(cell, 'cells', 0.012)),
      ...(Array.isArray(front) ? front : front ? [front] : []).map(cell => tileEntry(cell, 'front', 0.02)),
    ]);
  }

  function setDoomed(blocks) {
    doomed.set((blocks ?? []).map(block => entryAt(cellKey(block)) ?? previewEntry(world, block)));
  }

  function refreshShapes() {
    preview.refreshShapes();
    doomed.refreshShapes();
  }

  function animate(now, reducedMotion) {
    const opacity = reducedMotion ? 0.55 : 0.43 + 0.22 * Math.cos(now * Math.PI / 500);
    if (glow.opacity !== opacity) glow.opacity = opacity;
  }

  function dispose() {
    preview.dispose();
    doomed.dispose();
    tiles.dispose();
    for (const copy of copies.values()) copy.dispose();
    copies.clear();
    for (const material of Object.values(tileMaterials)) material.dispose();
    tile.dispose();
    glow.dispose();
  }

  return { setGhost, setDoomed, animate, refreshMaps, refreshShapes, dispose };
}
