import { appendRuby } from '../quiz/ruby.js';
import { LEVELS } from '../town/progress.js';
import { PICK_MAX } from '../economy/dig.js';

export const TOOL_GROUPS = [
  { label: '道と {自然|しぜん}', tools: ['road', 'grass', 'water', 'tree', 'flower', 'dig'] },
  { label: '家と 店', tools: ['house', 'shop', 'tower', 'school', 'park'] },
  { label: 'ざいりょう', tools: ['sawmill', 'quarry', 'claypit', 'sandpit', 'kiln', 'workbench', 'mine'] },
  { label: '食べもの', tools: ['farm', 'fishport', 'ranch', 'orchard', 'apiary', 'saltpan'] },
  { label: '工場', tools: ['brickworks', 'glassworks', 'bakery'] },
  { label: 'くらしを 守る', tools: ['gomibako', 'collection', 'recycle', 'busstop', 'signal', 'levee', 'pond', 'hospital', 'purifier', 'thermal', 'solar', 'windmill'] },
  { label: 'ブロック', tools: ['wall', 'window', 'roof', 'kilnBrick'] },
];

const unlockLevels = new Map(Object.entries(LEVELS).flatMap(([level, { unlock = [] }]) =>
  unlock.map(kind => [kind, Number(level)])));

export function stripTools(unlocked) {
  return TOOL_GROUPS.flatMap(({ tools }) => tools).filter(kind => unlocked.has(kind));
}

export function bindBuildBar(screen, { onMode, onTool, onPlace, onTurn, onNext, onCancel, onLine, onErase, signal }) {
  const find = selector => screen.querySelector(selector);
  const bar = find('#build-bar');
  const sheet = find('#tool-sheet');
  const groups = find('#tool-groups');
  const feedback = find('#tool-feedback');
  const walkActions = find('#build-walk-actions');
  const walk = find('#build-walk');
  const open = find('#tools-open');
  const strip = find('#strip-tools');
  const cost = find('#place-cost');
  const reason = find('#place-reason');
  const power = find('#pick-power');
  const place = find('#build-place');
  const turn = find('#build-turn');
  const next = find('#build-next');
  const cancel = find('#build-cancel');
  const line = find('#build-line');
  const lay = find('#build-lay');
  const erase = find('#erase-confirm');
  const leaving = find('#erase-leaving');
  const toolButtons = new Map([...sheet.querySelectorAll('#tools [data-tool]')].map(button => [button.dataset.tool, button]));
  let state;
  let preferredGroup = 0;
  let stripTool;
  const stripButtons = new Map();
  const options = { signal };
  const click = (button, action) => button.addEventListener('click', () => action(), options);
  const press = (button, pressed) => button.setAttribute('aria-pressed', String(pressed));

  const toolGroups = TOOL_GROUPS.map(({ label, tools }, index) => {
    const tab = screen.ownerDocument.createElement('button');
    tab.type = 'button';
    tab.hidden = true;
    appendRuby(tab, label);
    groups.append(tab);
    click(tab, () => {
      preferredGroup = index;
      feedback.textContent = '';
      showTools();
    });
    return { tab, tools };
  });

  function showTools() {
    const { unlocked, tool, level = 1 } = state;
    const visible = kind => unlocked.has(kind) || unlockLevels.get(kind) === level + 1;
    const available = toolGroups.map(group => group.tools.some(visible));
    const active = available[preferredGroup] ? preferredGroup : available.indexOf(true);
    toolGroups.forEach(({ tab, tools }, index) => {
      tab.hidden = !available[index];
      press(tab, index === active);
      for (const kind of tools) {
        const button = toolButtons.get(kind);
        button.hidden = index !== active || !visible(kind);
        button.toggleAttribute('data-locked', !unlocked.has(kind));
        press(button, tool === kind);
      }
    });
  }

  function stripButton(kind) {
    const button = toolButtons.get(kind).cloneNode(true);
    button.removeAttribute('data-tool');
    button.removeAttribute('data-locked');
    button.querySelector('.tool-lock')?.remove();
    button.dataset.kind = kind;
    button.hidden = false;
    click(button, () => onTool(kind));
    return button;
  }

  // 使える道具を、いつも同じ順で下に並べる。ふえた道具と、選んだ道具は見える所まで動かす。
  function showStrip() {
    const tools = stripTools(state.unlocked).filter(kind => toolButtons.has(kind));
    const added = tools.filter(kind => !stripButtons.has(kind));
    let target = stripButtons.size ? added[0] : undefined;
    if (added.length) {
      for (const kind of added) stripButtons.set(kind, stripButton(kind));
      strip.replaceChildren(...tools.map(kind => stripButtons.get(kind)));
    }
    for (const [kind, button] of stripButtons) press(button, state.tool === kind);
    if (state.tool !== stripTool) {
      stripTool = state.tool;
      target = stripTool ?? target;
    }
    stripButtons.get(target)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function show(stateToShow) {
    state = stateToShow;
    const { mode, tool, reason: problem, canPlace, line: lineOn, lineReady, doomed, pick } = state;
    const walking = mode === 'walk';
    const building = mode === 'build';
    const lining = mode === 'block' && (tool === 'road' || tool === 'levee');
    const erasing = mode === 'erase' && Boolean(doomed);
    bar.hidden = false;
    walkActions.hidden = !walking;
    bar.dataset.mode = mode;
    press(walk, walking);
    cost.hidden = !building && mode !== 'block';
    power.hidden = pick === undefined;
    if (!power.hidden) power.textContent = `⛏ ${pick}/${PICK_MAX}`;
    const message = walking ? '' : problem ?? '';
    if (reason.dataset.message !== message) {
      reason.dataset.message = message;
      reason.replaceChildren();
      appendRuby(reason, message);
    }
    place.hidden = turn.hidden = next.hidden = !building;
    place.toggleAttribute('data-unavailable', building && !canPlace);
    cancel.hidden = walking;
    line.hidden = !lining;
    press(line, lining && Boolean(lineOn));
    lay.hidden = !(lining && lineOn && lineReady);
    erase.hidden = !erasing;
    const warning = erasing && doomed.leaving ? `${doomed.leaving}が ひっこすよ` : '';
    if (leaving.textContent !== warning) leaving.textContent = warning;
    showTools();
    showStrip();
  }

  for (const [kind, button] of toolButtons) {
    click(button, () => {
      if (!sheet.open || button.hidden) return;
      if (!state.unlocked.has(kind)) {
        feedback.textContent = `レベル${unlockLevels.get(kind)}で つかえるよ`;
        return;
      }
      sheet.close();
      onTool(kind);
    });
  }
  click(open, () => {
    if (sheet.open) return;
    feedback.textContent = '';
    sheet.showModal();
  });
  click(find('#tools-close'), () => sheet.close());
  // マウスのホイールでも横に動かせるようにする
  strip.addEventListener('wheel', event => { strip.scrollLeft += event.deltaY; }, { signal, passive: true });
  click(walk, () => onMode('walk'));
  click(find('#build-erase'), () => onMode('erase'));
  click(place, onPlace);
  click(turn, onTurn);
  click(next, onNext);
  click(cancel, onCancel);
  click(line, onLine);
  click(lay, onPlace);
  click(erase, onErase);
  return { show };
}
