const skin = '#ffc796';
const hair = '#5a382b';
const cream = '#fff3df';
const blue = '#3a68bb';
const boots = '#6b412d';
const ink = '#33241f';
const gold = '#ffcf47';

// 位置はすべて足もとから。手足につくものも同じ。
export const pivots = {
  body: [0, 0, 0],
  armL: [-0.135, 0.435, 0],
  armR: [0.135, 0.435, 0],
  legL: [-0.066, 0.225, 0],
  legR: [0.066, 0.225, 0],
};

export function swing(limb, phase, amount) {
  if (!amount || limb === 'body') return 0;
  const reach = limb.startsWith('arm') ? 0.42 : 0.52;
  const angle = Math.sin(phase) * Math.min(amount, 1) * reach;
  return limb === 'legL' || limb === 'armR' ? angle : -angle;
}

// 1秒に進む手足の角度。速く歩いても、手足はばたばたさせない。
export function cadence(speed) {
  return 6 * Math.sqrt(Math.max(0, speed));
}

function figure(id, label, look, details) {
  const {
    face = skin, shirt = cream, sleeve = shirt, hand = face, lower = blue, shin = lower,
    shoes = boots, brows = null, scale = 1,
  } = look;
  const parts = [];
  const add = shape => (color, x, y, z, w, h, d, { limb = 'body', ...options } = {}) => {
    parts.push({ shape, limb, at: [x, y, z], size: [w, h, d], color, ...options });
  };
  const box = add('box');
  const ball = add('ball');
  const smile = add('smile');

  box(shirt, 0, 0.337, 0, 0.255, 0.27, 0.185, { taper: 0.88, round: 0.04 });
  box(face, 0, 0.624, -0.005, 0.355, 0.30, 0.30, { round: 0.055, corner: 0.07 });
  smile('#7b3f2c', 0, 0.566, -0.156, 0.062, 0.03, 0.011);
  for (const [side, x] of [['L', -1], ['R', 1]]) {
    const arm = { limb: `arm${side}`, turn: x * 0.2 };
    const leg = { limb: `leg${side}` };
    ball(face, x * 0.18, 0.605, 0.005, 0.05, 0.085, 0.075);
    ball(ink, x * 0.074, 0.624, -0.154, 0.041, 0.056, 0.022);
    ball(face === skin ? '#ffae86' : '#d98a63', x * 0.121, 0.573, -0.149, 0.044, 0.024, 0.014);
    if (brows) box(brows, x * 0.076, 0.681, -0.154, 0.056, 0.017, 0.016, { turn: x * -0.08 });
    box(sleeve, x * 0.155, 0.39, 0, 0.094, 0.135, 0.12, { ...arm, taper: 0.88, round: 0.035 });
    box(hand, x * 0.176, 0.286, -0.002, 0.082, 0.13, 0.098, { ...arm, round: 0.036 });
    box(lower, x * 0.066, 0.168, 0, 0.126, 0.13, 0.17, { ...leg, round: 0.022 });
    box(shin, x * 0.066, 0.098, 0, 0.116, 0.11, 0.155, { ...leg, round: 0.022 });
    box(shoes, x * 0.069, 0.037, -0.014, 0.13, 0.074, 0.196, { ...leg, round: 0.028 });
  }
  details({ box, ball, smile });
  return { id, label, scale, parts };
}

// 頭をつつむ髪。bottom は後ろ髪の下のはし。
function haircut({ box }, color = hair, bottom = 0.53) {
  box(color, 0, 0.752, 0.012, 0.385, 0.105, 0.325, { round: 0.045, corner: 0.08 });
  box(color, 0, (bottom + 0.78) / 2, 0.112, 0.382, 0.78 - bottom, 0.115, { round: 0.045 });
  for (const x of [-1, 1]) box(color, x * 0.178, 0.697, 0.028, 0.045, 0.14, 0.2, { round: 0.02 });
  box(color, -0.092, 0.744, -0.146, 0.165, 0.062, 0.042, { round: 0.02 });
  box(color, 0.092, 0.752, -0.146, 0.17, 0.05, 0.042, { round: 0.02 });
}

function hat({ box }, brim, crown, width = 0.47, taper = 0.78) {
  box(brim, 0, 0.768, -0.008, width, 0.038, width * 0.93, { round: 0.018, corner: 0.19 });
  box(crown, 0, 0.848, 0.004, 0.36, 0.17, 0.33, { round: 0.045, corner: 0.13, taper });
}

function overalls({ box }) {
  box(blue, 0, 0.262, 0, 0.268, 0.125, 0.198, { round: 0.034 });
  box(blue, 0, 0.345, -0.087, 0.185, 0.12, 0.036, { round: 0.014 });
  box('#4b7bd0', 0, 0.322, -0.105, 0.098, 0.062, 0.018);
  for (const x of [-0.074, 0.074]) {
    box(blue, x, 0.41, 0, 0.042, 0.135, 0.196, { round: 0.017 });
    box(gold, x, 0.392, -0.103, 0.03, 0.03, 0.016);
  }
}

function backpack({ box }, color, light) {
  for (const x of [-0.095, 0.095]) box(color, x, 0.375, 0, 0.032, 0.2, 0.2, { round: 0.015 });
  box(color, 0, 0.335, 0.148, 0.215, 0.2, 0.115, { round: 0.032 });
  box(light, 0, 0.392, 0.155, 0.224, 0.088, 0.118, { round: 0.028 });
  box('#d99445', 0, 0.35, 0.214, 0.046, 0.052, 0.02);
}

function apron({ box }, color, pocket) {
  box(color, 0, 0.27, -0.002, 0.284, 0.21, 0.208, { round: 0.03, taper: 0.88 });
  box(color, 0, 0.375, -0.083, 0.18, 0.13, 0.034, { round: 0.014 });
  box(pocket, 0, 0.292, -0.101, 0.115, 0.075, 0.018);
  for (const x of [-0.075, 0.075]) box(color, x, 0.425, 0, 0.034, 0.1, 0.19, { round: 0.015 });
}

function curls({ box }, color, light, places, size = 0.115) {
  for (const [i, [x, y, z]] of places.entries()) {
    box(i % 2 ? color : light, x, y, z, size, size * 0.92, size, { round: size * 0.33 });
  }
}

export const heroes = [
  figure('helmet', 'ヘルメット', {}, kit => {
    const { box } = kit;
    haircut(kit, '#6d4028', 0.53);
    box('#ffc81f', 0, 0.778, -0.016, 0.44, 0.038, 0.42, { round: 0.018, corner: 0.15 });
    box('#ffce24', 0, 0.853, 0, 0.375, 0.165, 0.35, { round: 0.07, corner: 0.14, taper: 0.84 });
    box('#ffdc45', 0, 0.862, -0.002, 0.125, 0.17, 0.366, { round: 0.035, corner: 0.05, taper: 0.88 });
    overalls(kit);
    box('#96592c', 0, 0.252, 0, 0.28, 0.042, 0.21, { round: 0.016 });
    for (const x of [-0.085, 0.085]) {
      box('#e0862c', x, 0.23, -0.112, 0.076, 0.085, 0.05, { round: 0.02 });
      box('#f09a3b', x, 0.259, -0.117, 0.08, 0.03, 0.052, { round: 0.013 });
    }
    box('#a9adb0', 0.092, 0.3, -0.118, 0.018, 0.075, 0.016);
    for (const x of [0.079, 0.105]) box('#a9adb0', x, 0.342, -0.118, 0.015, 0.034, 0.016);
  }),
  figure('explorer', 'たんけん', { shirt: '#ffcf33', lower: '#d9b36c', shin: skin, shoes: '#6b412d' }, kit => {
    const { box, ball } = kit;
    haircut(kit, '#37302f', 0.52);
    hat(kit, '#e8453f', '#ee5049', 0.49);
    for (const x of [-1, 1]) {
      ball('#e8453f', x * 0.196, 0.578, 0.075, 0.062, 0.05, 0.062);
      box('#3d3534', x * 0.214, 0.51, 0.09, 0.075, 0.125, 0.085, { round: 0.034, turn: x * 0.28 });
      box('#4f9139', x * 0.083, 0.335, 0, 0.108, 0.236, 0.206, { round: 0.03, taper: 0.9 });
      box('#64a64b', x * 0.085, 0.285, -0.103, 0.076, 0.075, 0.024, { round: 0.01 });
      box('#64a64b', x * 0.085, 0.314, -0.108, 0.08, 0.024, 0.024, { round: 0.01 });
      box('#8a5a3c', x * 0.066, 0.09, 0, 0.121, 0.03, 0.16, { limb: x < 0 ? 'legL' : 'legR', round: 0.012 });
    }
    backpack(kit, '#8d5733', '#a0663c');
    box('#f6e3b4', 0.062, 0.46, 0.15, 0.05, 0.15, 0.05, { round: 0.022, turn: -0.25 });
  }),
  figure('curly', 'くせ毛', { shirt: '#9b54bd', lower: '#46507a', shoes: '#f4ece4' }, kit => {
    const { box, ball } = kit;
    haircut(kit, '#ee7d1a', 0.55);
    curls(kit, '#f5861f', '#ff9a33', [
      [-0.135, 0.785, -0.115], [-0.045, 0.8, -0.14], [0.05, 0.788, -0.142], [0.138, 0.782, -0.112],
      [-0.175, 0.73, -0.03], [0.177, 0.728, -0.035], [-0.085, 0.845, -0.03], [0.02, 0.862, -0.02],
      [0.11, 0.838, -0.025], [-0.13, 0.81, 0.085], [-0.02, 0.832, 0.1], [0.095, 0.815, 0.095],
      [-0.165, 0.68, 0.08], [0.167, 0.682, 0.08], [-0.07, 0.72, 0.15], [0.055, 0.735, 0.152],
      [-0.115, 0.625, 0.14], [0.005, 0.64, 0.155], [0.12, 0.628, 0.14],
    ], 0.12);
    backpack(kit, '#80502f', '#96603a');
    box('#a662c7', 0, 0.448, 0.035, 0.29, 0.07, 0.215, { round: 0.033, corner: 0.08 });
    box('#b06dcf', 0, 0.272, -0.088, 0.15, 0.09, 0.028, { round: 0.012 });
    for (const x of [-1, 1]) {
      const limb = x < 0 ? 'armL' : 'armR';
      box('#8747a8', x * 0.166, 0.336, 0, 0.1, 0.036, 0.122, { limb, turn: x * 0.2, round: 0.017 });
      ball('#4e4a4c', x * 0.047, 0.41, -0.107, 0.084, 0.084, 0.05);
      ball('#cfd3d4', x * 0.047, 0.41, -0.125, 0.056, 0.056, 0.03);
    }
  }),
];

// Blenderで作った試作。見比べるために、読みこめたときだけ選べる。
export const blenderHero = {
  id: 'helmet-blender', label: 'Blender', scale: 1, parts: [], model: './models/helmet.glb',
};

export const residents = [
  figure('baker', 'パンやさん', { lower: '#7d5038', shin: '#7d5038', brows: '#7d4529' }, kit => {
    const { box, ball } = kit;
    haircut(kit, '#8c4f30', 0.54);
    box('#f6e9df', 0, 0.778, 0, 0.38, 0.06, 0.33, { round: 0.022, corner: 0.12 });
    box('#fffaf4', 0, 0.855, 0.005, 0.45, 0.115, 0.4, { round: 0.052, corner: 0.17 });
    apron(kit, '#fffaf4', '#f0e2d8');
    box('#dc3f38', 0, 0.462, -0.004, 0.235, 0.045, 0.195, { round: 0.021, corner: 0.06 });
    ball('#dc3f38', 0, 0.44, -0.106, 0.052, 0.05, 0.036);
    for (const x of [-1, 1]) {
      box('#c83631', x * 0.027, 0.4, -0.108, 0.036, 0.068, 0.02, { turn: x * 0.4 });
      ball('#8c4f30', x * 0.03, 0.587, -0.162, 0.068, 0.034, 0.028);
    }
    ball('#ffb185', 0, 0.61, -0.162, 0.04, 0.034, 0.034);
  }),
  figure('farmer', 'のうか', { face: '#eda86f', brows: hair }, kit => {
    haircut(kit, hair, 0.53);
    hat(kit, '#f0b84a', '#f8c75c', 0.5, 0.74);
    kit.box('#b9702f', 0, 0.795, 0.004, 0.362, 0.032, 0.334, { round: 0.014, corner: 0.13 });
    overalls(kit);
  }),
  figure('carpenter', '大工さん', { shirt: '#3b4f86', lower: '#36436d', brows: hair }, kit => {
    const { box, ball } = kit;
    haircut(kit, hair, 0.54);
    curls(kit, '#5a382b', '#694434', [
      [-0.125, 0.815, -0.07], [-0.03, 0.835, -0.09], [0.07, 0.825, -0.075], [0.14, 0.805, -0.02],
      [-0.08, 0.83, 0.05], [0.04, 0.835, 0.06],
    ], 0.105);
    box('#fffaf2', 0, 0.745, -0.002, 0.396, 0.055, 0.342, { round: 0.022, corner: 0.085 });
    ball('#fffaf2', -0.19, 0.735, 0.13, 0.055, 0.055, 0.05);
    box('#f3e8da', -0.215, 0.765, 0.15, 0.036, 0.075, 0.05, { turn: 0.7 });
    box('#f3e8da', -0.215, 0.69, 0.15, 0.036, 0.085, 0.05, { turn: -0.4 });
    box(cream, 0, 0.375, -0.083, 0.075, 0.18, 0.032, { round: 0.013 });
    box('#97592f', 0, 0.258, 0, 0.276, 0.042, 0.206, { round: 0.016 });
    box('#c57e3e', -0.182, 0.235, -0.062, 0.03, 0.19, 0.03, { limb: 'armL', round: 0.013 });
    box('#ebbf80', -0.182, 0.31, -0.075, 0.08, 0.075, 0.13, { limb: 'armL', round: 0.022 });
  }),
  figure('shopkeeper', 'お店の人', { lower: '#5d3f34', brows: '#a8502d' }, kit => {
    const { box, ball } = kit;
    haircut(kit, '#b4572f', 0.52);
    ball('#c0633a', 0.02, 0.862, 0.075, 0.18, 0.15, 0.17);
    box('#c4683d', -0.085, 0.738, -0.14, 0.19, 0.075, 0.055, { round: 0.026, turn: 0.22 });
    box('#c4683d', 0.115, 0.728, -0.138, 0.13, 0.08, 0.055, { round: 0.026, turn: -0.35 });
    for (const x of [-1, 1]) box('#b4572f', x * 0.178, 0.63, -0.03, 0.05, 0.13, 0.11, { round: 0.022 });
    apron(kit, '#1f8b88', '#35a29c');
  }),
  figure('teacher', '先生', { shirt: '#9560c4', lower: '#4b4a6b', shin: skin, brows: hair }, kit => {
    const { box, ball } = kit;
    haircut(kit, '#5b3a30', 0.475);
    for (const x of [-1, 1]) {
      box('#5b3a30', x * 0.198, 0.62, 0.035, 0.07, 0.29, 0.2, { round: 0.032, taper: 0.8 });
      box('#6e4030', x * 0.077, 0.669, -0.166, 0.112, 0.014, 0.018);
      box('#6e4030', x * 0.077, 0.58, -0.166, 0.112, 0.014, 0.018);
      for (const dx of [-0.052, 0.052]) box('#6e4030', x * 0.077 + dx, 0.624, -0.166, 0.014, 0.1, 0.018);
      ball(cream, x * 0.036, 0.448, -0.088, 0.068, 0.036, 0.036);
    }
    box('#6e4030', 0, 0.63, -0.168, 0.05, 0.014, 0.016);
    box('#4b4a6b', 0, 0.21, 0, 0.29, 0.15, 0.215, { round: 0.028, taper: 0.88 });
    box('#fff6dd', -0.122, 0.33, -0.125, 0.105, 0.14, 0.036, { limb: 'armL', turn: -0.18, round: 0.006 });
    for (const z of [-0.147, -0.104]) {
      box('#c9443e', -0.125, 0.33, z, 0.118, 0.152, 0.014, { limb: 'armL', turn: -0.18, round: 0.006 });
    }
    box(skin, -0.15, 0.29, -0.13, 0.075, 0.07, 0.07, { limb: 'armL', round: 0.03 });
  }),
  figure('doctor', 'おいしゃさん', { face: '#b9764c', shirt: '#fffaf5', lower: '#4a4b63', brows: '#38261f' }, kit => {
    const { box, ball } = kit;
    haircut(kit, '#48332b', 0.55);
    curls(kit, '#48332b', '#584036', [
      [-0.13, 0.79, -0.105], [-0.035, 0.803, -0.13], [0.065, 0.798, -0.128], [0.15, 0.782, -0.085],
      [-0.09, 0.832, -0.01], [0.02, 0.842, 0], [0.12, 0.825, 0.02], [-0.06, 0.82, 0.1], [0.07, 0.82, 0.1],
      [-0.175, 0.74, 0.03], [0.176, 0.74, 0.04],
    ]);
    box('#7ab9e4', 0, 0.38, -0.082, 0.085, 0.18, 0.032, { round: 0.012 });
    for (const x of [-1, 1]) {
      box('#fffaf5', x * 0.09, 0.275, 0, 0.118, 0.26, 0.212, { round: 0.028, taper: 0.9 });
      box('#ece2dc', x * 0.092, 0.225, -0.104, 0.075, 0.062, 0.016);
      box('#4d4f58', x * 0.068, 0.415, -0.104, 0.017, 0.11, 0.017, { turn: x * 0.12 });
    }
    ball('#4d4f58', -0.062, 0.352, -0.108, 0.036, 0.028, 0.022);
    ball('#a9adb8', 0.062, 0.348, -0.11, 0.056, 0.056, 0.028);
  }),
  figure('postal', 'ゆうびんやさん', { shirt: '#3f62ab', lower: '#35559a', brows: '#8c4f30' }, kit => {
    const { box, ball } = kit;
    haircut(kit, '#96562f', 0.54);
    box('#2f4c8f', 0, 0.778, 0, 0.385, 0.05, 0.335, { round: 0.02, corner: 0.12 });
    box('#4a70bd', 0, 0.838, 0.004, 0.445, 0.09, 0.395, { round: 0.04, corner: 0.16 });
    box('#2f4c8f', 0, 0.768, -0.165, 0.3, 0.028, 0.11, { round: 0.013, corner: 0.05 });
    box(gold, 0, 0.835, -0.19, 0.07, 0.044, 0.024);
    for (const x of [-1, 1]) ball(cream, x * 0.034, 0.45, -0.088, 0.064, 0.034, 0.036);
    box('#d8473f', 0.012, 0.365, -0.097, 0.036, 0.275, 0.018, { turn: -0.72, round: 0.008 });
    box('#cf403a', -0.105, 0.235, -0.125, 0.165, 0.13, 0.075, { round: 0.024 });
    box('#e0544c', -0.105, 0.27, -0.13, 0.17, 0.064, 0.08, { round: 0.024 });
    box(gold, -0.105, 0.234, -0.17, 0.034, 0.034, 0.016);
  }),
  figure('sailor', 'みなとの人', { shirt: '#fffaf2', hand: skin, lower: '#36508f', brows: hair }, kit => {
    const { box } = kit;
    haircut(kit, '#5a382b', 0.52);
    box('#fffaf2', 0, 0.835, 0.008, 0.385, 0.115, 0.345, { round: 0.05, corner: 0.14, taper: 0.88 });
    box('#f0e4d8', 0, 0.783, 0.002, 0.412, 0.062, 0.362, { round: 0.026, corner: 0.13 });
    for (const [y, w] of [[0.262, 0.263], [0.33, 0.256], [0.398, 0.246]]) {
      box('#3f66b0', 0, y, 0, w, 0.034, w * 0.735, { round: 0.012, corner: 0.042 });
    }
    for (const x of [-1, 1]) {
      const arm = { limb: x < 0 ? 'armL' : 'armR', turn: x * 0.2, round: 0.014, corner: 0.036 };
      box('#3f66b0', x * 0.157, 0.378, 0, 0.098, 0.034, 0.124, arm);
      box('#5a382b', x * 0.166, 0.57, -0.07, 0.036, 0.095, 0.07, { round: 0.015 });
    }
  }),
  figure('grandpa', 'おじいさん', { lower: '#6e7246', brows: '#fffaf4' }, kit => {
    const { box, ball } = kit;
    for (const x of [-1, 1]) {
      box('#efe6df', x * 0.186, 0.685, 0.03, 0.075, 0.18, 0.21, { round: 0.034 });
      box('#fff7f0', x * 0.155, 0.545, -0.085, 0.07, 0.13, 0.12, { round: 0.032 });
      ball('#fffaf4', x * 0.04, 0.578, -0.165, 0.09, 0.04, 0.036);
      box('#965b38', x * 0.092, 0.35, 0, 0.09, 0.235, 0.2, { round: 0.028, taper: 0.9 });
    }
    box('#f7efe8', 0, 0.772, 0.05, 0.36, 0.075, 0.25, { round: 0.036, corner: 0.09 });
    box('#efe6df', 0, 0.665, 0.125, 0.38, 0.24, 0.1, { round: 0.044 });
    box('#fff7f0', 0, 0.508, -0.115, 0.27, 0.105, 0.125, { round: 0.045 });
    ball('#ffb185', 0, 0.606, -0.164, 0.042, 0.036, 0.036);
    box('#e5b24a', 0, 0.258, -0.004, 0.262, 0.04, 0.2, { round: 0.014 });
    box('#9a5a32', 0.21, 0.136, -0.085, 0.032, 0.272, 0.032, { limb: 'armR', round: 0.014 });
    box('#ad6a3e', 0.206, 0.272, -0.07, 0.04, 0.038, 0.105, { limb: 'armR', round: 0.017 });
    box(skin, 0.2, 0.282, -0.055, 0.076, 0.075, 0.08, { limb: 'armR', round: 0.032 });
  }),
  figure('grandma', 'おばあさん', { lower: '#7e4e98', shin: skin }, kit => {
    const { box, ball } = kit;
    haircut(kit, '#e9e0da', 0.53);
    ball('#f4ece6', 0, 0.858, 0.085, 0.19, 0.155, 0.18);
    box('#f4ece6', -0.09, 0.738, -0.138, 0.19, 0.075, 0.055, { round: 0.026, turn: 0.22 });
    box('#f4ece6', 0.105, 0.735, -0.138, 0.165, 0.075, 0.055, { round: 0.026, turn: -0.28 });
    box('#8a57a6', 0, 0.212, 0, 0.3, 0.16, 0.22, { round: 0.028, taper: 0.85 });
    box('#cf4c86', 0, 0.418, 0.002, 0.345, 0.12, 0.236, { round: 0.045, corner: 0.09, taper: 0.76 });
    ball('#e0679b', 0, 0.408, -0.12, 0.052, 0.05, 0.036);
    for (const x of [-1, 1]) box('#cf4c86', x * 0.028, 0.366, -0.12, 0.036, 0.075, 0.02, { turn: x * 0.35 });
  }),
  figure('child', '小さな子', { scale: 0.8, shin: cream, shoes: '#9b5a34' }, kit => {
    haircut(kit, '#74452f', 0.49);
    for (const x of [-1, 1]) kit.box('#74452f', x * 0.178, 0.6, -0.01, 0.055, 0.19, 0.15, { round: 0.025 });
    hat(kit, '#ffc93a', '#ffd34f', 0.49);
    overalls(kit);
  }),
  figure('youth', 'お兄さん', { face: '#e09a66', shirt: '#4f9b45', lower: '#50475c', shin: '#e09a66', shoes: '#f7f1ea', brows: hair }, kit => {
    const { box, ball } = kit;
    haircut(kit, '#573a30', 0.54);
    curls(kit, '#573a30', '#694739', [
      [-0.135, 0.782, -0.11], [-0.04, 0.796, -0.138], [0.058, 0.786, -0.14], [0.145, 0.78, -0.1],
      [-0.09, 0.83, -0.02], [0.015, 0.842, -0.02], [0.115, 0.826, 0], [-0.07, 0.82, 0.1], [0.07, 0.82, 0.1],
    ]);
    box('#f1ebe4', 0, 0.878, 0.02, 0.3, 0.034, 0.055, { round: 0.015 });
    for (const x of [-1, 1]) {
      box('#f1ebe4', x * 0.178, 0.8, 0.02, 0.034, 0.16, 0.055, { round: 0.015, turn: x * 0.3 });
      box('#f7f1ea', x * 0.212, 0.655, 0.015, 0.052, 0.13, 0.12, { round: 0.025, corner: 0.025 });
      box('#61ae55', x * 0.03, 0.27, -0.09, 0.016, 0.12, 0.018);
    }
    box(cream, 0, 0.365, -0.083, 0.085, 0.2, 0.03, { round: 0.012 });
    box('#5cab51', 0, 0.45, 0.04, 0.28, 0.07, 0.205, { round: 0.033, corner: 0.08 });
    box('#438a3b', 0, 0.222, 0, 0.262, 0.036, 0.195, { round: 0.016 });
  }),
];
