import * as THREE from 'three';

const style = {
  sign: { size: 32, background: '#fffbee', color: '#163e49', height: 0.45 },
  ripe: { size: 54, background: '#ffe694', color: '#764c0d', height: 0.8 },
  home: { size: 38, background: '#ffe694', color: '#163e49', height: 0.52 },
  broken: { size: 38, background: '#e2f3f4', color: '#163e49', height: 0.52 },
  arrow: { size: 54, background: '#24767d', color: '#fffbee', height: 0.9 },
  delivery: { size: 38, background: '#e2f3f4', color: '#163e49', height: 0.56 },
  person: { size: 38, background: '#ffe694', color: '#163e49', height: 0.36 },
};
const deliveryTime = 1800;

export function createTownMarkers(scene) {
  const signs = new Map();
  const peopleMarks = new Map();
  const textures = new Map();
  const deliveries = [];
  const tile = new THREE.PlaneGeometry(0.99, 0.99);
  tile.rotateX(-Math.PI / 2);
  const tileMaterial = new THREE.MeshBasicMaterial({
    color: 0xffc94c, opacity: 0.32, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  let range;

  function makeMarker(text, kind, parent = scene) {
    const key = `${kind}:${text}`;
    const { size, background, color, height } = style[kind];
    if (!textures.has(key)) {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const font = `bold ${size}px "Hiragino Maru Gothic ProN", "Yu Gothic", Meiryo, sans-serif`;
      const lines = text.split('\n');
      ctx.font = font;
      canvas.width = Math.ceil(Math.max(...lines.map(line => ctx.measureText(line).width))) + 32;
      canvas.height = lines.length * (size + 6) + 16;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = background;
      ctx.fillRect(3, 3, canvas.width - 6, canvas.height - 6);
      ctx.fillStyle = color;
      ctx.font = font;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      for (const [index, line] of lines.entries()) {
        ctx.fillText(line, canvas.width / 2, 9 + (index + 0.5) * (size + 6));
      }
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      textures.set(key, { map, users: 0, aspect: canvas.width / canvas.height });
    }
    const texture = textures.get(key);
    texture.users++;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture.map, depthTest: kind === 'person', depthWrite: false,
    }));
    const totalHeight = height * texture.map.image.height / (size + 22);
    sprite.scale.set(totalHeight * texture.aspect, totalHeight, 1);
    sprite.center.set(0.5, 0);
    sprite.renderOrder = kind === 'person' ? 5 : kind === 'arrow' || kind === 'home' ? 4 : kind === 'delivery' ? 3 : 2;
    parent.add(sprite);
    return { key, sprite };
  }

  function removeMarker({ key, sprite }) {
    sprite.removeFromParent();
    sprite.material.dispose();
    const texture = textures.get(key);
    if (--texture.users === 0) {
      texture.map.dispose();
      textures.delete(key);
    }
  }

  function setSigns(entries) {
    for (const [id, marker] of signs) {
      const entry = entries.get(id);
      if (entry && `${entry.kind ?? 'sign'}:${entry.text}` === marker.key) continue;
      removeMarker(marker);
      signs.delete(id);
    }
    for (const [id, { text, anchor, kind = 'sign', buildingId }] of entries) {
      const marker = signs.get(id) ?? makeMarker(text, kind);
      marker.sprite.position.set(...anchor);
      marker.y = anchor[1];
      marker.bob = kind === 'arrow';
      marker.sprite.userData.kind = kind;
      marker.sprite.userData.buildingId = buildingId ?? id;
      signs.set(id, marker);
    }
  }

  function pickBuilding(raycaster, kind) {
    const candidates = [];
    for (const { sprite } of signs.values()) {
      if (sprite.userData.kind === kind) candidates.push(sprite);
    }
    return raycaster.intersectObjects(candidates, false)[0]?.object.userData.buildingId;
  }

  function setPeople(marks, people, parent) {
    const visible = new Set();
    for (const { id, character, x, y, z } of people) {
      const text = marks.get(id);
      if (!text) continue;
      visible.add(id);
      let marker = peopleMarks.get(id);
      if (marker?.key !== `person:${text}`) {
        if (marker) removeMarker(marker);
        marker = makeMarker(text, 'person', parent);
        peopleMarks.set(id, marker);
      }
      marker.sprite.position.set(x, y + 1.1 * character.scale, z);
    }
    for (const [id, marker] of peopleMarks) {
      if (visible.has(id)) continue;
      removeMarker(marker);
      peopleMarks.delete(id);
    }
  }

  function setRange(cells) {
    if (range) {
      scene.remove(range);
      range.dispose();
      range = undefined;
    }
    if (!cells.length) return;
    range = new THREE.InstancedMesh(tile, tileMaterial, cells.length);
    const matrix = new THREE.Matrix4();
    cells.forEach(([x, y, z], index) => range.setMatrixAt(index, matrix.makeTranslation(x, y, z)));
    range.instanceMatrix.needsUpdate = true;
    scene.add(range);
  }

  function showDelivery(text, anchor, now) {
    const marker = makeMarker(text, 'delivery');
    marker.sprite.position.set(...anchor);
    deliveries.push({ marker, y: anchor[1], start: now });
  }

  function advance(now) {
    const offset = 0.18 * Math.sin(now / 170);
    for (const marker of signs.values()) {
      if (marker.bob) marker.sprite.position.y = marker.y + offset;
    }
    for (let i = deliveries.length - 1; i >= 0; i--) {
      const { marker, y, start } = deliveries[i];
      const t = Math.max(0, (now - start) / deliveryTime);
      if (t >= 1) {
        removeMarker(marker);
        deliveries.splice(i, 1);
      } else {
        marker.sprite.position.y = y + 1.2 * t;
        marker.sprite.material.opacity = Math.min(1, 2 * (1 - t));
      }
    }
  }

  function dispose() {
    setSigns(new Map());
    setRange([]);
    for (const { marker } of deliveries) removeMarker(marker);
    deliveries.length = 0;
    for (const marker of peopleMarks.values()) removeMarker(marker);
    peopleMarks.clear();
    // 看板の形は three.js の中で1つを使い回している。前の画面の記録を消す。
    new THREE.Sprite().geometry.dispose();
    tile.dispose();
    tileMaterial.dispose();
  }

  return { setSigns, setRange, showDelivery, pickBuilding, setPeople, advance, dispose };
}
