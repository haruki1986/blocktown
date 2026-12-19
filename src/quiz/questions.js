import { rubyProblems } from './ruby.js';

export const SUBJECTS = ['kokugo', 'sansu', 'rika', 'shakai'];
export const LEVELS = ['easy', 'normal', 'hard'];
export const SCENES = ['build', 'bridge', 'water', 'disaster', 'letter', 'map', 'energy', 'garbage', 'traffic', 'health', 'nature'];
export const SUBJECT_LABELS = { kokugo: '国語', sansu: '算数', rika: '理科', shakai: '社会' };

const gradeRanges = { easy: [1, 3], normal: [3, 5], hard: [5, 9] };

function isText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

export function validateQuestion(q) {
  if (q === null || typeof q !== 'object' || Array.isArray(q)) return ['問題はオブジェクトで指定してください'];

  const problems = [];
  const validSubject = SUBJECTS.includes(q.subject);
  const validLevel = LEVELS.includes(q.level);
  if (!validSubject) problems.push('subject が不正です');
  if (!validLevel) problems.push('level が不正です');
  if (!SCENES.includes(q.scene)) problems.push('scene が不正です');

  const id = typeof q.id === 'string' && /^([a-z]+)-([a-z]+)-[0-9]{2}$/.exec(q.id);
  if (!id || id[1] !== q.subject || id[2] !== q.level || !validSubject || !validLevel) {
    problems.push('id は教科・難しさ・2けたの番号で指定してください');
  }
  const [min, max] = validLevel ? gradeRanges[q.level] : [1, 9];
  if (!Number.isInteger(q.grade) || q.grade < min || q.grade > max) {
    problems.push(`grade は ${min}〜${max} の整数で指定してください`);
  }

  let noRuby = [];
  if (q.noRuby !== undefined) {
    if (Array.isArray(q.noRuby) && [...q.noRuby].every(value => typeof value === 'string' && /^\p{Script=Han}+$/u.test(value))) {
      noRuby = q.noRuby;
    } else {
      problems.push('noRuby は漢字の文字列の配列で指定してください');
    }
  }

  function checkText(field, value) {
    if (!isText(value)) {
      problems.push(`${field} は空でない文字列で指定してください`);
      return;
    }
    for (const problem of rubyProblems(value, noRuby)) problems.push(`${field}: ${problem}`);
  }

  for (const field of ['question', 'hint', 'explanation']) checkText(field, q[field]);

  if (q.type === 'choice') {
    if (!Array.isArray(q.choices) || q.choices.length < 3 || q.choices.length > 4) {
      problems.push('choices は3〜4個で指定してください');
    } else {
      for (const [index, choice] of q.choices.entries()) checkText(`choices[${index}]`, choice);
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.choices.length) {
        problems.push('answer は正解の選択肢を指す番号で指定してください');
      }
    }
  } else if (q.type === 'number') {
    if (!Number.isFinite(q.answer)) problems.push('answer は有限の数で指定してください');
    if (q.unit !== undefined && typeof q.unit !== 'string') problems.push('unit は文字列で指定してください');
  } else {
    problems.push('type は choice または number で指定してください');
  }
  return problems;
}

export async function loadQuestions(fetchJson) {
  const paths = SUBJECTS.flatMap(subject => LEVELS.map(level => `src/quiz/data/${subject}-${level}.json`));
  const files = await Promise.all(paths.map(async path => {
    const questions = await fetchJson(path);
    if (!Array.isArray(questions)) throw new TypeError(`${path}: 問題の配列が必要です`);
    return questions;
  }));
  return files.flat().filter(question => validateQuestion(question).length === 0);
}
