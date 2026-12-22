import { cameraRoom } from './walk.js';

export const FAR = 3.3;
// 目の高さの視点でも、目の前がせまくならないよう、少しだけ後ろから見る。
export const NEAR = 0.4;
// 自分のすがたをかくす近さ。
export const HIDE = 0.7;
const DOWN = 0.14;
const RADIUS = 0.12;
// 木は、よけるかわりに、すかして見せる。
export const SOFT = new Set(['trunk', 'leaves', 'orchardTrunk', 'orchardFruit']);
const solid = block => !SOFT.has(block.kind);

// 目から後ろへ、ぶつかるまで下がれる長さ。
export function freeBehind(surface, eye, yaw, tilt) {
  const point = { x: 0, y: 0, z: 0 };
  let free = 0;
  for (let d = 0.1; d <= FAR + 1e-6; d += 0.1) {
    point.x = eye.x - Math.sin(yaw) * Math.cos(tilt) * d;
    point.y = eye.y - Math.sin(tilt) * d;
    point.z = eye.z + Math.cos(yaw) * Math.cos(tilt) * d;
    if (!cameraRoom(surface, point, RADIUS, solid)) break;
    free = d;
  }
  return free;
}

// 目の高さでは広く、後ろから見るときはふつうに映す（たての角度）。
export function fieldOfView(distance, aspect) {
  const wide = 1 - Math.min(1, Math.max(0, (distance - NEAR) / 1.1));
  return aspect < 0.8 ? 68 + 14 * wide : 58 + 16 * wide;
}

// 向きは指だけで決まる。ここで変えるのは、自分からの遠さだけ。
export function makeBoom() {
  let distance = null;
  let close = false;
  let held = 0;
  let waited = 0;
  return (surface, eye, yaw, pitch, dt, first = false) => {
    // せまい所かどうかは、いつもの見下ろし方でも確かめる。上を向くたびに出入りしないように。
    const free = Math.min(
      freeBehind(surface, eye, yaw, pitch - DOWN),
      freeBehind(surface, eye, yaw, Math.min(pitch, -0.12) - DOWN),
    );
    if (distance === null) {
      close = first || free < 0.95;
      distance = close ? Math.min(NEAR, free) : free;
    }
    // せまい所では目の高さに落ちつき、しばらく広い所が続いてから後ろへもどる。
    held = (close ? free > 1.7 : free < 0.95) ? held + dt : 0;
    if (!first && held > (close ? 0.5 : 0.12)) {
      close = !close;
      held = 0;
    }
    const target = close ? Math.min(NEAR, free) : free;
    if (target < distance) {
      waited = 0;
      distance += (target - distance) * (1 - Math.exp(-(close ? 8 : 20) * dt));
    } else {
      // 柱のかげなどで行ったり来たりしないよう、少し待ってからゆっくりはなれる。
      waited += dt;
      if (waited > 1) distance += (target - distance) * (1 - Math.exp(-2.5 * dt));
    }
    if (close && distance < HIDE) distance = Math.min(distance, free);
    return { distance, tilt: pitch - DOWN * Math.min(1, distance / 1.5) };
  };
}

// カメラと自分のあいだの、すかす所。view.js の絵の計算と同じ式。
export const CUT = { until: 0.88, radius: 0.75, near: 1.2 };
export function isCut(point, camera, eye) {
  const line = [eye.x - camera.x, eye.y - camera.y, eye.z - camera.z];
  const p = [point.x - camera.x, point.y - camera.y, point.z - camera.z];
  const along = line.reduce((sum, n, i) => sum + n * p[i], 0) / (line.reduce((sum, n) => sum + n * n, 0) || 1);
  if (along > CUT.until) return false;
  return Math.hypot(...p) < CUT.near
    || (along > 0 && Math.hypot(...p.map((n, i) => n - line[i] * along)) < CUT.radius);
}
