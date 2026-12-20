export function pickQuestion(questions, { level, subject, history, exclude, scene }, rand = Math.random) {
  const atLevel = questions.filter(q => q.level === level);
  const inScene = scene ? atLevel.filter(q => q.scene === scene) : [];
  const pool = inScene.length > 0 ? inScene : atLevel.filter(q => q.subject === subject);
  const candidates = pool.filter(q => q.id !== exclude);
  if (candidates.length === 0) return null;

  const seen = new Set(history.seen);
  const unseen = candidates.filter(q => !seen.has(q.id));
  if (unseen.length > 0) return unseen[Math.floor(rand() * unseen.length)];

  const byId = new Map(candidates.map(q => [q.id, q]));
  for (const id of history.seen) {
    if (byId.has(id)) return byId.get(id);
  }
  return null;
}

export function arrangeChoices(question, rand = Math.random) {
  const indices = question.choices.map((_, index) => index);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return {
    choices: indices.map(index => question.choices[index]),
    answer: indices.indexOf(question.answer),
  };
}

export function normalizeNumber(input) {
  if (typeof input !== 'string' || !/^(?:[0-9]+\.?[0-9]*|\.[0-9]+)$/.test(input)) return null;
  const value = Number(input);
  return Number.isFinite(value) ? value : null;
}

export function isCorrect(question, input) {
  if (question.type === 'choice') return input === question.choices[question.answer];
  if (question.type !== 'number') return false;
  const value = normalizeNumber(input);
  return value !== null && Math.abs(value - question.answer) < 1e-9;
}
