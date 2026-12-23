import { isComparison } from '../news/compare.js';
import { isProfile, readTown } from './save.js';

const APP = 'blocktown';

function backupData(profile, town) {
  const copy = { ...town };
  if (Array.isArray(town.comparisons)) {
    copy.comparisons = town.comparisons.filter(isComparison).map(record => ({
      ...record, beforePicture: null, afterPicture: null,
    }));
  }
  return { app: APP, exportedAt: Date.now(), profile, town: copy };
}

export function exportText(profile, town) {
  return JSON.stringify(backupData(profile, town));
}

export function importText(text) {
  try {
    const data = JSON.parse(text);
    if (data?.app === 'blocktown-all') return { ok: false, reason: 'all' };
    if (data?.app !== APP || !Number.isFinite(data.exportedAt) || !isProfile(data.profile)) {
      return { ok: false, reason: 'broken' };
    }
    const result = readTown(data.town);
    return result.ok || result.reason === 'old' ? { ...result, profile: data.profile } : result;
  } catch {
    return { ok: false, reason: 'broken' };
  }
}

export function downloadBackup(profile, town) {
  const backup = backupData(profile, town);
  const name = profile.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  downloadJson(JSON.stringify(backup), `blocktown-${name}`, backup.exportedAt);
}

export function downloadJson(text, name, exportedAt = Date.now()) {
  const now = new Date(exportedAt);
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  link.href = url;
  link.download = `${name}-${now.getFullYear()}${month}${day}.json`;
  link.hidden = true;
  try {
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
