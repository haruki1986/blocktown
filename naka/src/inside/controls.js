// 画面の下のボタンのまわり。ここをさわっても、ブロックは置かない。
export const STICK_MARGIN = 48;
export const JUMP_MARGIN = 36;
const NAV_MARGIN = 10;

const gap = (rect, x, y) => Math.hypot(
  Math.max(rect.left - x, 0, x - rect.right), Math.max(rect.top - y, 0, y - rect.bottom),
);

export function zoneAt(x, y, { stick, jump, nav }) {
  if (y > nav.top - NAV_MARGIN) return 'nav';
  const toStick = gap(stick, x, y);
  const toJump = gap(jump, x, y);
  if (toStick <= STICK_MARGIN && toStick <= toJump) return 'stick';
  if (toJump <= JUMP_MARGIN) return 'jump';
  return null;
}

// 指が丸の外へ出たら、丸のほうがついていく。
export function pushStick(base, x, y, reach = 56) {
  const dx = x - base.x;
  const dy = y - base.y;
  const length = Math.hypot(dx, dy);
  const range = Math.min(1, Math.max(0, (length - 6) / 34));
  const slip = Math.max(0, length - reach) / (length || 1);
  return {
    x: range && range * dx / length,
    z: range && range * dy / length,
    base: { x: base.x + dx * slip, y: base.y + dy * slip },
  };
}
