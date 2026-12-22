import { METRIC_TARGET } from '../town/metrics.js';

export const COUNTERMEASURES = {
  trash: ['gomibako', 'collection', 'recycle'], traffic: ['busstop', 'signal'], flood: ['levee', 'pond'],
  sick: ['hospital', 'purifier', 'park'], power: ['thermal', 'solar', 'windmill'],
};
export const COMPARE_LIMIT = 4;
export const TRY_SECONDS = 120;
export const SETTLE_SECONDS = 2;

export function overTarget(metric, value) {
  return metric === 'power' ? value > 0 : value >= METRIC_TARGET;
}

export function comparisonFor(kind, metrics, visible) {
  return visible.find(metric => Object.hasOwn(COUNTERMEASURES, metric)
    && COUNTERMEASURES[metric].includes(kind) && overTarget(metric, metrics[metric])) ?? null;
}

export function recordBuild(town, kind, metric, { before, view, picture, now = Date.now(), rand = Math.random }) {
  const active = town.comparisons.find(record => record.metric === metric && record.status !== 'better');
  if (active) {
    if (!active.kinds.includes(kind)) active.kinds.push(kind);
    return;
  }
  town.comparisons.push({
    id: `k-${Math.floor(rand() * 36 ** 6).toString(36).padStart(6, '0')}`,
    metric, kinds: [kind], status: 'pending', before, after: null,
    beforePicture: picture(), afterPicture: null, view: { ...view }, seconds: 0, at: now, seen: false,
    weather: town.weather?.today,
  });
}

export function tickComparisons(town, metrics, seconds, takePicture, now, metricsUnder = () => metrics) {
  const changed = [];
  for (const record of town.comparisons) {
    if (record.status === 'better') continue;
    record.seconds += seconds;
    const { metric, weather } = record;
    const solved = value => Number.isFinite(value) && !overTarget(metric, value);
    let value = metrics[metric];
    // 天気が変わっただけの改善を建物のおかげにしないよう、建てた日の天気でも下がったかを見る
    if (record.seconds >= SETTLE_SECONDS && solved(value) && weather) value = metricsUnder(weather)[metric];
    if (record.seconds >= SETTLE_SECONDS && solved(value)) {
      Object.assign(record, { status: 'better', after: value, afterPicture: takePicture(record.view), seen: false, at: now });
      changed.push(record);
    } else if (record.status === 'pending' && record.seconds >= TRY_SECONDS) {
      Object.assign(record, { status: 'try', seen: false });
      changed.push(record);
    }
  }

  const better = town.comparisons.filter(record => record.status === 'better');
  if (better.length > COMPARE_LIMIT) {
    better.sort((a, b) => a.at - b.at);
    const expired = new Set(better.slice(0, better.length - COMPARE_LIMIT));
    town.comparisons = town.comparisons.filter(record => !expired.has(record));
  }
  return changed;
}

export function dropOldestPicture(town) {
  let oldest = null;
  for (const record of town.comparisons) {
    if ((record.beforePicture !== null || record.afterPicture !== null) && (!oldest || record.at < oldest.at)) oldest = record;
  }
  if (!oldest) return false;
  oldest.beforePicture = null;
  oldest.afterPicture = null;
  return true;
}

/** @typedef {{id: string, metric: string, kinds: string[], status: 'pending'|'try'|'better', before: number, after: number|null, beforePicture: string|null, afterPicture: string|null, view: {x: number, z: number, yaw: number}, seconds: number, at: number, seen: boolean, weather?: string}} Comparison */

const validPicture = picture => picture === null
  || (typeof picture === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(picture)
    && !/\s/.test(picture));
const weathers = ['sunny', 'cloudy', 'rain', 'snow', 'heavy', 'typhoon'];
const nonNegative = value => Number.isFinite(value) && value >= 0;

/** @returns {value is Comparison} */
export function isComparison(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { id, metric, kinds, status, before, after, beforePicture, afterPicture, view, seconds, at, seen, weather } = value;
  return typeof id === 'string' && /^k-[0-9a-z]{6}$/.test(id)
    && typeof metric === 'string' && Object.hasOwn(COUNTERMEASURES, metric)
    && Array.isArray(kinds) && kinds.length > 0
    && kinds.every(kind => COUNTERMEASURES[metric].includes(kind))
    && ['pending', 'try', 'better'].includes(status)
    && nonNegative(before) && (status === 'better' ? nonNegative(after) : after === null)
    && validPicture(beforePicture) && validPicture(afterPicture)
    && view !== null && typeof view === 'object' && !Array.isArray(view) && [view.x, view.z, view.yaw].every(Number.isFinite)
    && nonNegative(seconds) && Number.isFinite(at) && typeof seen === 'boolean'
    && (weather === undefined || weathers.includes(weather));
}
