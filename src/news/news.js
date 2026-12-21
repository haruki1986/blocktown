import { isChangeId } from '../notes/notebook.js';

function endOfDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const date = new Date(`${value}T00:00:00`);
  const [year, month, day] = value.split('-').map(Number);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return NaN;
  return date.setDate(day + 1);
}

const nonempty = value => typeof value === 'string' && value.trim().length > 0;

export function validChanges(data) {
  if (!Array.isArray(data)) return [];
  const ids = new Set();
  return data.filter(change => {
    if (!change || !isChangeId(change.id) || ids.has(change.id) || !Number.isFinite(endOfDay(change.date))
      || !Array.isArray(change.ideas) || !change.ideas.every(nonempty)
      || ![change.who, change.title, change.text].every(nonempty) || typeof change.ask !== 'boolean') return false;
    ids.add(change.id);
    return true;
  });
}

export function unseenChanges(changes, newsSeen, createdAt) {
  const seen = new Set(newsSeen);
  return changes.filter(change => !seen.has(change.id) && endOfDay(change.date) > createdAt)
    .reverse().sort((a, b) => b.date.localeCompare(a.date));
}

export function ideaOwners(change, groups) {
  const ideas = new Set(change.ideas);
  const owners = new Map();
  for (const { profile, notebook } of groups) {
    if (!owners.has(profile.id) && notebook.some(entry => entry.type !== 'reply' && ideas.has(entry.id))) {
      owners.set(profile.id, profile);
    }
  }
  return [...owners.values()];
}

export function whoText(change, owners) {
  const names = owners.map(profile => `${profile.name}さん`).join('と ');
  return `${names || change.who}の`;
}
