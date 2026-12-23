import { appendRuby } from '../quiz/ruby.js';

const labels = { repair: ['🔧', 'なおす'], harvest: ['★', 'とる'], craft: ['🔨', 'つくる'], turn: ['↻', 'まわす'] };

export function bindNearCard(screen, { onAction, signal }) {
  const card = screen.querySelector('#near-card');
  const heading = card.querySelector('#near-title');
  const cost = card.querySelector('#near-cost');
  const buttons = card.querySelector('#near-actions');
  let current;

  function actionButton(id, action) {
    const button = screen.ownerDocument.createElement('button');
    const icon = screen.ownerDocument.createElement('span');
    const [picture, text] = labels[action];
    button.type = 'button';
    button.className = 'quest-button';
    button.dataset.action = action;
    icon.className = 'icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = picture;
    button.append(icon, text);
    button.addEventListener('click', () => {
      if (!signal?.aborted) onAction(id, action);
    });
    return button;
  }

  return {
    show(next) {
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      current = next;
      card.hidden = !next;
      heading.replaceChildren();
      if (next) appendRuby(heading, next.title);
      cost.textContent = next?.cost ? `なおす：${next.cost}` : '';
      buttons.replaceChildren(...(next?.actions ?? []).map(action => actionButton(next.id, action)));
    },
  };
}
