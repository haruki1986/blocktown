import { SUBJECTS } from './questions.js';

export const QUIZ_KEY_PREFIX = 'blocktown:quiz:';
const SEEN_LIMIT = 60;

export class QuizHistory {
  seen = [];
  #subjectIndex = 0;
  #storage;
  #key;

  constructor(storage, profileId) {
    this.#storage = storage;
    this.#key = QUIZ_KEY_PREFIX + profileId;
    try {
      const saved = JSON.parse(storage.getItem(this.#key));
      if (!Array.isArray(saved?.seen) || !saved.seen.every(id => typeof id === 'string' && id.length > 0)) return;
      const subjectIndex = saved.subjectIndex ?? 0;
      if (!Number.isInteger(subjectIndex) || subjectIndex < 0 || subjectIndex >= SUBJECTS.length) return;

      this.seen = [...new Set(saved.seen.slice().reverse())].slice(0, SEEN_LIMIT).reverse();
      this.#subjectIndex = subjectIndex;
    } catch {
      // Start with an empty history when storage cannot be read.
    }
  }

  nextSubject() {
    const subject = SUBJECTS[this.#subjectIndex];
    this.#subjectIndex = (this.#subjectIndex + 1) % SUBJECTS.length;
    return subject;
  }

  record(id) {
    this.seen = [...this.seen.filter(previous => previous !== id), id].slice(-SEEN_LIMIT);
    try {
      const saved = { seen: this.seen, subjectIndex: this.#subjectIndex };
      this.#storage.setItem(this.#key, JSON.stringify(saved));
    } catch {
      // Keep tracking questions in memory when storage cannot be written.
    }
  }
}
