import { METRIC_TARGET } from './metrics.js';

export const ISSUES = {
  trash: { level: 13, metric: 'trash' },
  traffic: { level: 14, metric: 'traffic' },
  flood: { level: 15, metric: 'flood' },
  sick: { level: 16, metric: 'sick' },
  power: { level: 17, metric: 'power' },
};

export function visibleMetrics(town) {
  return Object.values(ISSUES).filter(issue => town.level >= issue.level).map(issue => issue.metric);
}

export function tickRecur(town, metrics, quests, seconds) {
  const { recur } = town;
  recur.rest = Math.max(0, recur.rest - seconds);
  if (recur.open !== null || recur.rest > 0) return null;

  for (const [kind, { level, metric }] of Object.entries(ISSUES)) {
    if (town.level < level || (metrics[metric] ?? 0) < METRIC_TARGET) continue;
    const required = quests.find(quest => !quest.recur && quest.level === level && quest.required === true);
    if (!required || !town.cleared.includes(required.id)) continue;

    const quest = quests.find(quest => quest.recur === kind);
    if (!quest) continue;
    town.open.push({ questId: quest.id, residentId: null });
    recur.open = kind;
    return { type: 'recur', questId: quest.id };
  }
  return null;
}
