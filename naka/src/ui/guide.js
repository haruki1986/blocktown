export function guideTo(player, yaw, target) {
  const dx = target.x - player.x;
  const dz = target.z - player.z;
  const distance = Math.hypot(dx, dz);
  const bearing = Math.atan2(dx, -dz) - yaw;
  const angle = Math.atan2(Math.sin(bearing), Math.cos(bearing));
  return { angle, cells: Math.ceil(distance), arrived: distance <= 3 };
}

export function createGuide() {
  let entry;
  function stop() { entry = undefined; }

  return {
    start(next) { entry = next; },
    stop,
    update({ player, yaw, target }) {
      if (!entry) return null;
      if (target) {
        const { angle, cells, arrived } = guideTo(player, yaw, target);
        if (!arrived) return { name: entry.name, angle, cells };
      }
      stop();
      return null;
    },
  };
}

export function bindGuide(screen, { onClose, signal }) {
  const card = screen.querySelector('#guide');
  const arrow = screen.querySelector('#guide-arrow');
  const label = screen.querySelector('#guide-name');
  const distance = screen.querySelector('#guide-cells');
  let lastName, lastAngle, lastCells;

  function hide() {
    if (!card.hidden) card.hidden = true;
  }

  screen.querySelector('#guide-close').addEventListener('click', () => {
    hide();
    onClose();
  }, { signal });

  return {
    show({ name, angle, cells }) {
      if (name !== lastName) {
        label.textContent = `${name}さんの家`;
        lastName = name;
      }
      if (angle !== lastAngle) {
        arrow.style.transform = `rotate(${angle}rad)`;
        lastAngle = angle;
      }
      if (cells !== lastCells) {
        distance.textContent = `${cells}マス`;
        lastCells = cells;
      }
      if (card.hidden) card.hidden = false;
    },
    hide,
  };
}
