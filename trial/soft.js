// 角の丸い形を作る。three も DOM も使わない。
// corner: 上から見た角の丸み、round: ふちの丸み、taper: 上の面の細さ（1でまっすぐ）。

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function softBox({ size: [w, h, d], round, corner, taper = 1 }) {
  const half = [w / 2, h / 2, d / 2];
  const least = Math.min(...half);
  const r = Math.min(round ?? Math.min(least * 0.7, 0.05), least);
  const wide = clamp(corner ?? r, r, Math.min(half[0], half[2]));
  const bends = wide > 0.06 ? 5 : wide > 0.02 ? 3 : 2;
  const rows = r > 0.02 ? 3 : r > 0.008 ? 2 : 1;

  // 上から見た輪を、下から上へ重ねる。
  const outline = [];
  for (let quarter = 0; quarter < 4; quarter++) {
    for (let i = 0; i <= bends; i++) {
      const a = (quarter + i / bends) * Math.PI / 2;
      outline.push([Math.cos(a), Math.sin(a), quarter === 0 || quarter === 3 ? 1 : -1, quarter < 2 ? 1 : -1]);
    }
  }
  const position = [];
  const normal = [];
  const index = [];
  const count = outline.length;
  const rings = [];
  for (let i = 0; i <= rows; i++) rings.push([(i / rows - 1) * Math.PI / 2, -1]);
  for (let i = 0; i <= rows; i++) rings.push([i / rows * Math.PI / 2, 1]);
  const add = (x, y, z, n) => {
    const narrow = 1 + (taper - 1) * (y / h + 0.5);
    position.push(x * narrow, y, z * narrow);
    normal.push(...n);
  };
  for (const [angle, side] of rings) {
    const flat = Math.cos(angle);
    const up = Math.sin(angle);
    const reach = wide - r + r * flat;
    for (const [cx, cz, sx, sz] of outline) {
      add(sx * (half[0] - wide) + cx * reach, side * (half[1] - r) + up * r,
        sz * (half[2] - wide) + cz * reach, [cx * flat, up, cz * flat]);
    }
  }
  for (let ring = 0; ring < rings.length - 1; ring++) {
    for (let i = 0; i < count; i++) {
      const p = ring * count + i;
      const next = ring * count + (i + 1) % count;
      index.push(p, p + count, next, next, p + count, next + count);
    }
  }
  const last = (rings.length - 1) * count;
  const bottom = position.length / 3;
  add(0, -half[1], 0, [0, -1, 0]);
  add(0, half[1], 0, [0, 1, 0]);
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    index.push(bottom, i, next, bottom + 1, last + next, last + i);
  }
  return { position, normal, index };
}

// 目やほおなどの、たまごの形。
export function softBall({ size: [w, h, d] }) {
  const across = 8;
  const down = 6;
  const position = [];
  const normal = [];
  const index = [];
  for (let i = 0; i <= down; i++) {
    const a = Math.PI * i / down;
    for (let j = 0; j <= across; j++) {
      const b = Math.PI * 2 * j / across;
      const n = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
      position.push(n[0] * w / 2, n[1] * h / 2, n[2] * d / 2);
      const m = [n[0] / w, n[1] / h, n[2] / d];
      const length = Math.hypot(...m);
      normal.push(...m.map(value => value / length));
      if (i === down || j === across) continue;
      const p = i * (across + 1) + j;
      const q = p + across + 1;
      index.push(p, p + 1, q, q, p + 1, q + 1);
    }
  }
  return { position, normal, index };
}

// 下にふくらむ曲線の口。
export function softSmile({ size: [w, h, d] }) {
  const along = 6;
  const around = 5;
  const thick = d / 2;
  const position = [];
  const normal = [];
  const index = [];
  for (let i = 0; i <= along; i++) {
    const s = i / along * 2 - 1;
    const x = s * (w / 2 - thick);
    const y = (s * s - 0.5) * (h - thick * 2);
    const slope = Math.atan2(2 * s * (h - thick * 2), w / 2 - thick);
    const end = i === 0 || i === along ? 0.45 : 1;
    for (let j = 0; j <= around; j++) {
      const a = Math.PI * 2 * j / around;
      const n = [-Math.sin(slope) * Math.cos(a), Math.cos(slope) * Math.cos(a), Math.sin(a)];
      position.push(x + n[0] * thick * end, y + n[1] * thick * end, n[2] * thick * end);
      normal.push(...n);
      if (i === along || j === around) continue;
      const p = i * (around + 1) + j;
      const q = p + around + 1;
      index.push(p, p + 1, q, q, p + 1, q + 1);
    }
  }
  return { position, normal, index };
}

export const shapes = { box: softBox, ball: softBall, smile: softSmile };
