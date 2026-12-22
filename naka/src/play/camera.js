/**
 * @typedef {object} CameraPose
 * @property {{x: number, z: number}} target
 * @property {number} yaw
 * @property {number} pitch
 * @property {number} distance
 */

export const PITCH_SLANT = 0.85;
export const PITCH_TOP = 1.45;
export const DISTANCE_MIN = 8;
export const DISTANCE_MAX = 60;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const mix = (a, b, t) => a + (b - a) * t;

/** @returns {CameraPose} */
export function homePose({ x0, z0, x1, z1 }) {
  return {
    target: { x: (x0 + x1) / 2, z: (z0 + z1) / 2 },
    yaw: Math.PI / 4,
    pitch: PITCH_SLANT,
    distance: Math.max(DISTANCE_MIN, Math.hypot(x1 - x0 + 1, z1 - z0 + 1) * 1.25),
  };
}

export function panBy(pose, dxWorld, dzWorld, { x0, z0, x1, z1 }) {
  return {
    ...pose,
    target: {
      x: clamp(pose.target.x + dxWorld, x0 - 2, x1 + 2),
      z: clamp(pose.target.z + dzWorld, z0 - 2, z1 + 2),
    },
  };
}

export function zoomBy(pose, scale, maxDistance = DISTANCE_MAX) {
  return { ...pose, distance: clamp(pose.distance * scale, DISTANCE_MIN, maxDistance) };
}

export function rotateStep(pose, dir) {
  return rotateBy(pose, dir * Math.PI / 2);
}

export function rotateBy(pose, radians) {
  return { ...pose, yaw: pose.yaw + radians };
}

export function togglePitch(pose) {
  const middle = (PITCH_SLANT + PITCH_TOP) / 2;
  return { ...pose, pitch: pose.pitch < middle ? PITCH_TOP : PITCH_SLANT };
}

export function lerpPose(a, b, t) {
  const angle = b.yaw - a.yaw;
  const shortest = Math.atan2(Math.sin(angle), Math.cos(angle));
  return {
    target: { x: mix(a.target.x, b.target.x, t), z: mix(a.target.z, b.target.z, t) },
    yaw: a.yaw + shortest * t,
    pitch: mix(a.pitch, b.pitch, t),
    distance: mix(a.distance, b.distance, t),
  };
}

export function cameraPosition({ target, yaw, pitch, distance }) {
  const horizontal = distance * Math.cos(pitch);
  return {
    x: target.x + horizontal * Math.sin(yaw),
    y: distance * Math.sin(pitch),
    z: target.z + horizontal * Math.cos(yaw),
  };
}
