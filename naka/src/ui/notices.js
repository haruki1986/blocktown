import { gameStorage } from '../save/storage.js';

const timers = new WeakMap();
const safariHintKey = 'blocktown:home-screen-hint';
const weekMs = 7 * 24 * 60 * 60 * 1000;
let safariHintDismissed = false;

export function needsBackupReminder(profile, now = Date.now()) {
  return (profile.playCount ?? 0) >= 3
    && (profile.lastBackupAt === null || now - profile.lastBackupAt > weekMs);
}

export function showHomeScreenHint(container) {
  const { userAgent, platform, maxTouchPoints, standalone } = navigator;
  const isIPadDesktop = platform === 'MacIntel' && maxTouchPoints > 1;
  const isSafari = /Version\/.*Safari\//.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(userAgent);
  if (!isSafari || (!/iPhone|iPad/.test(userAgent) && !isIPadDesktop)
    || standalone === true || window.matchMedia('(display-mode: standalone)').matches
    || safariHintDismissed) return;
  const storage = gameStorage();
  try {
    if (storage?.getItem(safariHintKey)) return;
  } catch {
    // The hint can still be dismissed for this session.
  }

  const hint = document.createElement('aside');
  hint.className = 'screen-notice';
  const text = document.createElement('p');
  text.textContent = 'ホーム画面についかすると、まちが消えにくくなります。';
  const steps = document.createElement('p');
  steps.textContent = 'Safari の「きょうゆう」ボタン（□に上むきの矢じるし）をおして、「ホーム画面についか」をえらんでね。';
  const before = document.createElement('p');
  before.textContent = 'ついかした アイコンで ひらくと、まちは 入っていません。先に メニューの「バックアップをとる」をしてね。';
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.textContent = 'わかった';
  dismiss.addEventListener('click', () => {
    safariHintDismissed = true;
    try {
      storage?.setItem(safariHintKey, '1');
    } catch {
      // The in-memory dismissal is enough for this session.
    }
    hint.remove();
  });
  hint.append(text, steps, before, dismiss);
  container.append(hint);
}

export const notices = {
  show(text, { kind = 'info' } = {}) {
    const message = document.querySelector('#message');
    if (!message || (kind === 'info' && message.dataset.kind === 'warn')) return;
    clearTimeout(timers.get(message));
    message.textContent = text;
    message.dataset.kind = kind;
    timers.set(message, setTimeout(() => {
      message.textContent = '';
      delete message.dataset.kind;
    }, kind === 'warn' ? 5000 : 1800));
  },
};
