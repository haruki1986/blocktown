import { FUN, IDEA_KINDS, IDEA_MAX, REPLIES, TROUBLE, sanitizeIdea } from '../notes/notebook.js';
import { appendRuby, plainRuby } from '../quiz/ruby.js';

const questions = [
  'きょう たのしかった ことは？',
  'こまった ことは あった？',
  'どうしたら もっと よく なる？',
];
const choices = [FUN, TROUBLE, IDEA_KINDS];
const dateFormat = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'long' });

const TAP_GUARD_MS = 400;

export function acceptsTap(shownAt, now) {
  return now - shownAt >= TAP_GUARD_MS;
}

export function readAloudText(page) {
  return plainRuby(questions[page]);
}

export function showReflection(dialog, { difficulty, title, onDone }) {
  const selected = choices.map(() => new Set());
  const speech = 'speechSynthesis' in window ? window.speechSynthesis : null;
  let page = 0;

  function finish(answers) {
    speech?.cancel();
    dialog.removeEventListener('cancel', skip);
    onDone(answers);
  }

  function skip(event) {
    event.preventDefault();
    finish(null);
  }

  function render() {
    const shownAt = performance.now();
    dialog.innerHTML = `
      <h2></h2>
      <p class="reflection-question" tabindex="-1"></p>
      <div class="reflection-choices"></div>
      <button type="button" class="primary"></button>
      <button type="button">またこんど</button>`;
    appendRuby(dialog.querySelector('h2'), title);
    const question = dialog.querySelector('.reflection-question');
    appendRuby(question, questions[page]);
    const grid = dialog.querySelector('.reflection-choices');
    const [next, later] = dialog.querySelectorAll('button');
    if (speech) {
      const read = document.createElement('button');
      read.type = 'button';
      read.textContent = '🔊 よむ';
      read.addEventListener('click', () => {
        speech.cancel();
        const utterance = new SpeechSynthesisUtterance(readAloudText(page));
        utterance.lang = 'ja-JP';
        speech.speak(utterance);
      });
      grid.before(read);
    }

    const current = selected[page];
    for (const [id, emoji, label] of choices[page]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.choice = id;
      appendRuby(button, `${emoji} ${label}`);
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => {
        const wasSelected = current.has(id);
        if (page === 2 || id === 'none') current.clear();
        else current.delete('none');
        if (wasSelected) current.delete(id);
        else current.add(id);
        for (const choice of grid.children) {
          choice.setAttribute('aria-pressed', String(current.has(choice.dataset.choice)));
        }
      });
      grid.append(button);
    }

    let text;
    if (page === 2) {
      const label = document.createElement('label');
      label.append('もっと よく');
      text = document.createElement('textarea');
      text.rows = 3;
      text.maxLength = IDEA_MAX;
      label.append(text);
      next.before(label);
      if (difficulty === 'easy') {
        label.hidden = true;
        const write = document.createElement('button');
        write.type = 'button';
        write.textContent = 'おうちの人と かく';
        label.before(write);
        write.addEventListener('click', () => {
          label.hidden = false;
          write.remove();
          text.focus();
        });
      }
    }
    next.textContent = page === 2 ? 'できた' : 'つぎへ';
    next.addEventListener('click', () => {
      if (!acceptsTap(shownAt, performance.now())) return;
      if (page < 2) {
        speech?.cancel();
        page++;
        render();
        return;
      }
      const [fun, trouble, kinds] = selected.map(values => [...values]);
      const ideaKind = kinds[0] ?? null;
      const idea = sanitizeIdea(text.value);
      finish(fun.length || trouble.length || ideaKind || idea ? { fun, trouble, ideaKind, idea } : null);
    });
    later.addEventListener('click', skip);
    question.focus();
  }

  dialog.addEventListener('cancel', skip);
  render();
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('.reflection-question').focus();
}

export function showNotebook(dialog, entries, { onWrite, onBack }) {
  dialog.innerHTML = `
    <h2>📝 アイデアノート</h2>
    <div class="notebook-entries"></div>
    <button type="button" class="primary">あたらしく かく</button>
    <button type="button">もどる</button>`;
  const list = dialog.querySelector('.notebook-entries');
  if (!entries.length) list.textContent = 'まだ ないよ。『きょうは おしまい』の ときに かけるよ';
  for (const entry of [...entries].sort((a, b) => b.at - a.at)) {
    const article = document.createElement('article');
    const date = document.createElement('h3');
    date.textContent = dateFormat.format(entry.at);
    article.append(date);
    if (entry.type === 'reply') {
      const [, emoji, label] = REPLIES.find(([id]) => id === entry.answer);
      const line = document.createElement('p');
      appendRuby(line, `📰 {改善|かいぜん}だより：${emoji} ${label}`);
      article.append(line);
      list.append(article);
      continue;
    }
    for (const [label, options, ids, idea] of [
      ['たのしかった', FUN, entry.fun, ''],
      ['こまった', TROUBLE, entry.trouble, ''],
      ['もっと よく', IDEA_KINDS, [entry.ideaKind], entry.idea],
    ]) {
      const answers = options.filter(([id]) => ids.includes(id));
      if (!answers.length && !idea) continue;
      const line = document.createElement('p');
      line.append(`${label}：`);
      appendRuby(line, answers.map(([, icon, text]) => `${icon} ${text}`).join('、'));
      if (idea) line.append(`「${idea}」`);
      article.append(line);
    }
    list.append(article);
  }
  const [write, back] = dialog.querySelectorAll('button');
  write.addEventListener('click', onWrite);
  back.addEventListener('click', onBack);
  write.focus();
}
