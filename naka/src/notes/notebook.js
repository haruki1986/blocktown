export const FUN = [
  ['build', '🏠', 'たてる'], ['quest', '📮', 'いらい'], ['quiz', '✏️', 'もんだい'],
  ['farm', '🐄', 'どうぶつや はたけ'], ['dig', '⛏️', 'ほる'], ['weather', '🌦️', '天気'],
  ['grow', '🌱', 'まちが そだつ'], ['other', '💬', 'そのほか'],
];
export const TROUBLE = [
  ['control', '👆', 'うごかしかた'], ['what', '❓', 'なにを すれば いいか'],
  ['quiz', '✏️', 'もんだいが むずかしい'], ['short', '💰', 'お金や ざいりょうが たりない'],
  ['wait', '⏳', 'まつのが ながい'], ['read', '📖', '字が よめない'], ['none', '😊', 'とくに ない'],
];
export const IDEA_KINDS = [
  ['building', '🏢', 'たてもの'], ['creature', '🐾', 'いきもの'], ['vehicle', '🚗', 'のりもの'],
  ['quiz', '✏️', 'もんだい'], ['play', '🎮', 'あそびかた'], ['other', '💬', 'そのほか'],
];
export const REPLIES = [['better', '😊', 'よく なった'], ['some', '😐', 'すこし'], ['still', '😟', 'まだ こまってる']];
export const NOTE_LIMIT = 200;
export const IDEA_MAX = 80;
export const ASK_SECONDS = 300;

const metricLabels = { trash: 'ゴミ', traffic: '道', flood: '洪水', sick: '病気', power: '電気' };
const difficultyLabels = { easy: 'かんたん', normal: 'ふつう', hard: 'むずかしい' };
const fullDate = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'long' });
const shortDate = new Intl.DateTimeFormat('ja-JP', { month: 'long', day: 'numeric' });

/** @typedef {{id: string, type: 'reply', at: number, change: string, answer: string, exported: boolean}} Reply */
/** @typedef {{id: string, at: number, level: number, metrics: Record<string, number>, fun: string[], trouble: string[], ideaKind: string|null, idea: string, exported: boolean}} Reflection */
/** @typedef {Reflection|Reply} Entry */
/** @typedef {{played: number, asked: boolean}} LastSession */

export function sanitizeIdea(text) {
  const singleLine = text.split(/\r\n|\r|\n/).map(line => line.replace(/^[\s#-]+/u, '')).join(' ');
  return [...singleLine.replace(/\s+/gu, ' ').trim()].slice(0, IDEA_MAX).join('').trimEnd();
}

function orderedIds(options, selected) {
  return options.map(([id]) => id).filter(id => selected.includes(id));
}

function entryId(rand) {
  return `i-${Math.floor(rand() * 36 ** 6).toString(36).padStart(6, '0')}`;
}

export function createReply(change, answer, { now = Date.now(), rand = Math.random } = {}) {
  return { id: entryId(rand), type: 'reply', at: now, change, answer, exported: false };
}

export function createEntry({ level, metrics = {}, fun = [], trouble = [], ideaKind, idea = '' },
  { now = Date.now(), rand = Math.random } = {}) {
  return {
    id: entryId(rand),
    at: now, level, metrics: { ...metrics },
    fun: orderedIds(FUN, fun),
    trouble: orderedIds(TROUBLE, trouble),
    ideaKind: IDEA_KINDS.some(([id]) => id === ideaKind) ? ideaKind : null,
    idea: sanitizeIdea(idea),
    exported: false,
  };
}

export function addEntry(town, entry) {
  town.notebook.push(entry);
  if (town.notebook.length > NOTE_LIMIT) town.notebook.splice(0, town.notebook.length - NOTE_LIMIT);
}

export function shouldAskOnOpen(lastSession, playCount) {
  return lastSession?.played >= ASK_SECONDS && lastSession.asked === false && playCount % 3 === 0;
}

function validChoices(options, choices) {
  return Array.isArray(choices) && choices.every(id => options.some(([known]) => known === id));
}

export function isChangeId(id) {
  return typeof id === 'string' && /^c[0-9]{1,6}$/.test(id);
}

export function isEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)
    || typeof entry.id !== 'string' || !/^i-[0-9a-z]{6}$/.test(entry.id)
    || !Number.isFinite(entry.at) || !Number.isFinite(new Date(entry.at).getTime())
    || typeof entry.exported !== 'boolean') return false;
  if (entry.type === 'reply') {
    return isChangeId(entry.change)
      && REPLIES.some(([id]) => id === entry.answer);
  }
  return Number.isSafeInteger(entry.level) && entry.level >= 1
    && entry.metrics !== null && typeof entry.metrics === 'object' && !Array.isArray(entry.metrics)
    && Object.entries(entry.metrics).every(([key, value]) => Object.hasOwn(metricLabels, key) && Number.isFinite(value))
    && validChoices(FUN, entry.fun) && validChoices(TROUBLE, entry.trouble)
    && (entry.ideaKind === null || IDEA_KINDS.some(([id]) => id === entry.ideaKind))
    && typeof entry.idea === 'string' && sanitizeIdea(entry.idea) === entry.idea;
}

function labels(options, ids) {
  return options.filter(([id]) => ids.includes(id)).map(([, , label]) => label).join('、');
}

export function notebookText(groups, { all, now }) {
  const lines = [`# ブロックのまち アイデアノート（${fullDate.format(now)} 書き出し）`];
  for (const { profile, entries } of groups) {
    const included = entries.filter(entry => all || !entry.exported);
    if (included.length === 0) continue;
    const { name, age, difficulty } = profile;
    lines.push(`## ${sanitizeIdea(name)}（${age}さい・${difficultyLabels[difficulty]}）`);
    for (const entry of included) {
      if (entry.type === 'reply') {
        lines.push(`- ${shortDate.format(entry.at)} 改善だより ${entry.change} への返事：${labels(REPLIES, [entry.answer])}`);
        continue;
      }
      const { id, at, level, fun, trouble, ideaKind, idea, metrics } = entry;
      lines.push(`- ${shortDate.format(at)} レベル${level} 番号 ${id}`);
      const better = labels(IDEA_KINDS, [ideaKind]) + (idea ? `「${idea}」` : '');
      if (fun.length) lines.push(`  - たのしかった：${labels(FUN, fun)}`);
      if (trouble.length) lines.push(`  - こまった：${labels(TROUBLE, trouble)}`);
      if (better) lines.push(`  - もっと よく：${better}`);
      const numbers = Object.entries(metrics).map(([key, value]) => `${metricLabels[key]} ${value}`);
      if (numbers.length) lines.push(`  - 街の数字：${numbers.join('、')}`);
    }
  }
  return lines.length > 1 ? [...lines, ''].join('\n') : '';
}

export function markExported(town, ids) {
  const copied = new Set(ids);
  for (const entry of town.notebook) {
    if (copied.has(entry.id)) entry.exported = true;
  }
}
