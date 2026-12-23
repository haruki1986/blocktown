import { pickOnMap } from '../inside/town-map.js';
import { appendRuby } from '../quiz/ruby.js';
import { footprint } from '../world/structures.js';
import { toolNames } from './quests.js';

const colors = {
  '': '#e4eadf',
  ground: '#a8ca84',
  grass: '#91c66a',
  soil: '#be9b74',
  water: '#75bde0',
  rock: '#929599',
  sand: '#e9ce9a',
  road: '#696f75',
  'building:house': '#b96c57',
  'building:tree': '#4d824d',
  'building:flower': '#d58bb4',
  building: '#987db0',
  mark: '#163e49',
  player: '#18588a',
  outline: '#fff',
  selected: '#ffe694',
};
const cell = 12;
const rockId = Symbol();

export function bindMap(screen, { getMap, onGo, signal }) {
  const opener = screen.querySelector('#map-open');
  const dialog = screen.querySelector('#map-panel');
  const close = screen.querySelector('#map-close');
  const content = screen.querySelector('#map-content');
  const canvas = screen.querySelector('#map-canvas');
  const selection = screen.querySelector('#map-selection');
  const entries = screen.querySelector('#map-entries');
  const feedback = screen.querySelector('#map-feedback');
  selection.style.borderColor = colors.selected;
  selection.style.color = colors.mark;
  const rows = new Map();
  let columns, buildings, marks, selected;

  function draw(player) {
    const { x0, z0, width, depth, kinds } = columns;
    canvas.width = width * cell;
    canvas.height = depth * cell;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    kinds.forEach((kind, i) => {
      ctx.fillStyle = colors[kind] ?? colors.building;
      ctx.fillRect((i % width) * cell, Math.floor(i / width) * cell, cell, cell);
    });
    // 広い街でも、画面の上では印が同じ大きさに見えるようにする。
    const size = canvas.width / 32;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = colors.mark;
    ctx.lineWidth = size / 6;
    // 困っている家は多いので、小さく先に描き、依頼やこわれた印をかくさない。
    const order = [...marks].sort((a, b) => (b.type === 'trouble') - (a.type === 'trouble'));
    for (const { type, x, z, icon } of order) {
      const scale = type === 'trouble' ? size * 0.7 : size;
      const left = (x - x0 + 0.5) * cell;
      const top = (z - z0 + 0.5) * cell;
      ctx.beginPath();
      ctx.arc(left, top, scale * 1.35, 0, Math.PI * 2);
      ctx.fillStyle = colors.outline;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = colors.mark;
      ctx.font = `bold ${scale * 1.7}px sans-serif`;
      ctx.fillText(icon, left, top + scale / 8);
    }
    ctx.save();
    ctx.translate((player.x - x0 + 0.5) * cell, (player.z - z0 + 0.5) * cell);
    ctx.rotate(player.yaw);
    ctx.scale(size / 12, size / 12);
    ctx.beginPath();
    ctx.moveTo(0, -15);
    ctx.lineTo(10, 10);
    ctx.lineTo(0, 5);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fillStyle = colors.player;
    ctx.strokeStyle = colors.outline;
    ctx.lineWidth = 3;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function select(next) {
    rows.get(selected?.id)?.setAttribute('aria-pressed', 'false');
    selected = next;
    selection.hidden = !selected;
    feedback.textContent = '';
    if (!selected) return;
    rows.get(selected.id)?.setAttribute('aria-pressed', 'true');
    const { x, z, label } = selected;
    appendRuby(feedback, `えらんだ ところ：${label}`);
    selection.style.left = `${(x - columns.x0 + 0.5) / columns.width * 100}%`;
    selection.style.top = `${(z - columns.z0 + 0.5) / columns.depth * 100}%`;
  }

  function row(mark) {
    const button = screen.ownerDocument.createElement('button');
    const icon = screen.ownerDocument.createElement('span');
    const label = screen.ownerDocument.createElement('span');
    button.type = 'button';
    button.className = 'quest-entry';
    button.setAttribute('aria-pressed', 'false');
    icon.className = 'icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = mark.icon;
    appendRuby(label, mark.label);
    button.append(icon, label);
    button.addEventListener('click', () => {
      if (dialog.open && !signal.aborted) select(mark);
    });
    rows.set(mark.id, button);
    return button;
  }

  function open() {
    if (signal.aborted || screen.querySelector('dialog[open]')) return;
    const map = getMap();
    ({ columns, buildings, marks } = map);
    const rock = map.rock && { ...map.rock, id: rockId, icon: '⛏', label: '岩山' };
    if (rock) marks = [...marks, rock];
    const distance = ({ x, z }) => (x - map.player.x) ** 2 + (z - map.player.z) ** 2;
    const trouble = marks.filter(mark => mark.type === 'trouble').sort((a, b) => distance(a) - distance(b)).slice(0, 3);
    const places = [
      ...marks.filter(mark => mark.type === 'quest' || mark.type === 'done'),
      ...marks.filter(mark => mark.type === 'broken'),
      ...trouble,
    ];
    if (rock) places.push(rock);
    rows.clear();
    select(null);
    entries.replaceChildren(...places.map(row));
    draw(map.player);
    dialog.showModal();
    content.scrollTop = 0;
    close.focus({ preventScroll: true });
  }

  opener.addEventListener('click', open, { signal });
  close.addEventListener('click', () => dialog.close(), { signal });
  dialog.addEventListener('close', () => {
    if (!dialog.open) opener.focus({ preventScroll: true });
  }, { signal });
  signal.addEventListener('abort', () => { if (dialog.open) dialog.close(); }, { once: true });
  canvas.addEventListener('click', event => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    if (!dialog.open || !width || !height) return;
    const scale = width / columns.width;
    const x = columns.x0 - 0.5 + (event.clientX - left) / scale;
    const z = columns.z0 - 0.5 + (event.clientY - top) / height * columns.depth;
    const id = pickOnMap({ marks, buildings, x, z, near: 28 / scale + 1e-9 });
    const mark = marks.find(mark => mark.id === id);
    if (mark || id === null) return select(mark);
    const building = buildings.list().find(building => building.id === id);
    if (!building) return;
    const cells = footprint(building);
    const center = axis => (Math.min(...cells.map(cell => cell[axis])) + Math.max(...cells.map(cell => cell[axis]))) / 2;
    select({ id, label: toolNames[building.kind], x: center('x'), z: center('z') });
  }, { signal });
  screen.querySelector('#map-go').addEventListener('click', () => {
    if (!dialog.open) return;
    if (!selected) {
      feedback.textContent = '行きたい ところを えらんでね';
      return;
    }
    dialog.close();
    onGo(selected.id === rockId ? { type: 'rock' } : { type: 'building', id: selected.id });
  }, { signal });

  return { open };
}
