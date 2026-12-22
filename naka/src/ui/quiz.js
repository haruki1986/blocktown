import { sfx } from '../audio/sfx.js';
import { arrangeChoices, isCorrect, normalizeNumber, pickQuestion } from '../quiz/picker.js';
import { SUBJECT_LABELS } from '../quiz/questions.js';
import { appendRuby } from '../quiz/ruby.js';
import { notices } from './notices.js';

function makeButton(label, onClick, primary = false) {
  const button = document.createElement('button');
  button.type = 'button';
  if (primary) button.className = 'primary';
  appendRuby(button, label);
  button.addEventListener('click', onClick);
  return button;
}

function numberControls(question, checkAnswer) {
  const readout = document.createElement('div');
  readout.className = 'quiz-readout';
  const answer = document.createElement('output');
  answer.setAttribute('aria-label', 'こたえ');
  readout.append(answer);
  if (question.unit) {
    const unit = document.createElement('span');
    appendRuby(unit, question.unit);
    readout.append(unit);
  }

  let value = '';
  const submit = makeButton('こたえる', () => checkAnswer(value), true);
  submit.disabled = true;
  const keypad = document.createElement('div');
  keypad.className = 'quiz-keypad';
  for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'けす']) {
    keypad.append(makeButton(key, () => {
      if (key === '.' && value.includes('.')) return;
      value = key === 'けす' ? value.slice(0, -1) : value + key;
      answer.value = value;
      submit.disabled = normalizeNumber(value) === null;
    }));
  }
  return [readout, keypad, submit];
}

export function openQuiz(container, { questions, level, history, scene, onSolved, onClose }) {
  const subject = history.nextSubject();
  const pick = exclude => pickQuestion(questions, { level, subject, history, exclude, scene });
  const first = pick();
  if (!first) {
    notices.show('もんだいを よみこめませんでした', { kind: 'warn' });
    onClose();
    return;
  }

  const dialog = document.createElement('dialog');
  dialog.className = 'quiz-panel';
  dialog.setAttribute('aria-labelledby', 'quiz-title');
  dialog.innerHTML = `
    <h2 id="quiz-title">${scene ? 'たてるには もんだいに こたえよう' : 'ビルを たてるには もんだいに こたえよう'}</h2>
    <p class="quiz-subject"></p>
    <p class="quiz-question" tabindex="-1" autofocus></p>
    <div class="quiz-feedback" role="status" tabindex="-1"></div>
    <div class="quiz-answers"></div>
    <div class="quiz-actions"></div>`;
  const prompt = dialog.querySelector('.quiz-question');
  const feedback = dialog.querySelector('.quiz-feedback');
  const answers = dialog.querySelector('.quiz-answers');
  const actions = dialog.querySelector('.quiz-actions');
  const subjectLabel = dialog.querySelector('.quiz-subject');

  let finished = false;
  function finish(callback) {
    if (finished || !dialog.open) return;
    finished = true;
    try {
      callback();
    } finally {
      dialog.close();
      dialog.remove();
    }
  }
  dialog.append(makeButton('やめる', () => finish(onClose)));
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    finish(onClose);
  });

  function showFeedback(label, text) {
    const title = document.createElement('strong');
    title.textContent = label;
    const message = document.createElement('p');
    appendRuby(message, text);
    feedback.replaceChildren(title, message);
  }

  function showQuestion(question) {
    subjectLabel.textContent = SUBJECT_LABELS[question.subject];
    prompt.replaceChildren();
    appendRuby(prompt, question.question);
    feedback.replaceChildren();
    actions.replaceChildren();

    function checkAnswer(input, choiceButton) {
      if (isCorrect(question, input)) {
        showFeedback('せいかい！', question.explanation);
        answers.replaceChildren();
        actions.replaceChildren(makeButton(scene ? 'たてる' : 'ビルを たてる', () => finish(onSolved), true));
        feedback.focus();
        return;
      }

      sfx.play('blocked');
      if (choiceButton) choiceButton.disabled = true;
      showFeedback('おしい！', question.hint);
      feedback.scrollIntoView({ block: 'nearest' });
      if (actions.childElementCount) return;
      const next = pick(question.id);
      if (!next) return;
      actions.append(makeButton('べつの もんだいに する', () => {
        const answer = question.type === 'choice' ? question.choices[question.answer] : `${question.answer}${question.unit ?? ''}`;
        showFeedback('こたえ', answer);
        const explanation = document.createElement('p');
        appendRuby(explanation, question.explanation);
        feedback.append(explanation);
        answers.replaceChildren();
        actions.replaceChildren(makeButton('つぎの もんだいへ', () => showQuestion(next), true));
        feedback.focus();
      }));
    }

    if (question.type === 'choice') {
      const { choices } = arrangeChoices(question);
      answers.replaceChildren(...choices.map(choice => {
        const button = makeButton(choice, () => checkAnswer(choice, button));
        return button;
      }));
    } else {
      answers.replaceChildren(...numberControls(question, checkAnswer));
    }

    if (!dialog.open) dialog.showModal();
    history.record(question.id);
    dialog.scrollTop = 0;
    prompt.focus({ preventScroll: true });
  }

  container.append(dialog);
  showQuestion(first);
}
