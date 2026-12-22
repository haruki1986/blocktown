import { cameraRoom } from './walk.js';

export const FAR = 3.3;
// 自分のすがたをかくす近さ。
export const HIDE = 0.7;
const DOWN = 0.14;
const RADIUS = 0.12;
// 木は、よけるかわりに、すかして見せる。
export const SOFT = new Set(['trunk', 'leaves', 'orchardTrunk', 'orchardFruit']);
const solid = block => !SOFT.has(block.kind);

// 目から後ろへ、ぶつかるまで下がれる長さ。
export function freeBehind(world, eye, yaw, tilt) {
  const point = { x: 0, y: 0, z: 0 };
  let free = 0;
  for (let d = 0.1; d <= FAR + 1e-6; d += 0.1) {
    point.x = eye.x - Math.sin(yaw) * Math.cos(tilt) * d;
    point.y = eye.y - Math.sin(tilt) * d;
    point.z = eye.z + Math.cos(yaw) * Math.cos(tilt) * d;
    if (!cameraRoom(world, point, RADIUS, solid)) break;
    free = d;
  }
  return free;
}

// 向きは指だけで決まる。ここで変えるのは、自分からの遠さだけ。
export function makeBoom() {
  let distance = null;
  let close = false;
  let held = 0;
  let waited = 0;
  return (world, eye, yaw, pitch, dt) => {
    // せまい所かどうかは、いつもの見下ろし方でも確かめる。上を向くたびに出入りしないように。
    const free = Math.min(
      freeBehind(world, eye, yaw, pitch - DOWN),
      freeBehind(world, eye, yaw, Math.min(pitch, -0.12) - DOWN),
    );
    if (distance === null) {
      close = free < 0.95;
      distance = close ? 0 : free;
    }
    // せまい所では目の高さに落ちつき、しばらく広い所が続いてから後ろへもどる。
    held = (close ? free > 1.7 : free < 0.95) ? held + dt : 0;
    if (held > (close ? 0.5 : 0.12)) {
      close = !close;
      held = 0;
    }
    const target = close ? 0 : free;
    if (target < distance) {
      waited = 0;
      distance += (target - distance) * (1 - Math.exp(-(close ? 8 : 20) * dt));
    } else {
      // 柱のかげなどで行ったり来たりしないよう、少し待ってからゆっくりはなれる。
      waited += dt;
      if (waited > 1) distance += (target - distance) * (1 - Math.exp(-2.5 * dt));
    }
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
