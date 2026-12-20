export const SEASON_SECONDS = 300;
export const DAY_SECONDS = 60;
export const STORM_SECONDS = 60;
export const FORECAST_SECONDS = 60;

const seasons = ['spring', 'summer', 'autumn', 'winter'];
export const YEAR_SECONDS = SEASON_SECONDS * seasons.length;
const stormSeasons = new Set(['summer', 'autumn']);
const dailyWeather = {
  spring: [0.5, 0.8, 'rain'],
  summer: [0.6, 0.8, 'rain'],
  autumn: [0.4, 0.7, 'rain'],
  winter: [0.4, 0.7, 'snow'],
};
const afterStorm = { heavy: 'rain', typhoon: 'cloudy' };

/** @typedef {{kind: 'heavy'|'typhoon', left: number}} Storm */
/** @typedef {{clock: number, today: 'sunny'|'cloudy'|'rain'|'snow'|'heavy'|'typhoon', forecast: Storm|null, storm: Storm|null, flooded: string[], lastFlooded: number|null}} Weather */

/** @returns {Weather} */
export function createWeather() {
  return { clock: 0, today: 'sunny', forecast: null, storm: null, flooded: [], lastFlooded: null };
}

function seasonAt(clock) {
  return seasons[Math.floor((clock % YEAR_SECONDS) / SEASON_SECONDS)];
}

export function season(town) {
  return seasonAt(town.weather.clock);
}

export function createSession() {
  return { played: 0, storms: 0 };
}

function forecast(weather, kind) {
  weather.forecast = { kind, left: FORECAST_SECONDS };
  return { type: 'forecast', kind };
}

export function tickWeather(town, seconds, { rand, session, forced }) {
  const { weather } = town;
  const events = [];
  const nextClock = weather.clock + seconds;
  const newDay = Math.floor(nextClock / DAY_SECONDS) !== Math.floor(weather.clock / DAY_SECONDS);
  session.played += seconds;
  weather.clock = Math.min(nextClock % YEAR_SECONDS, YEAR_SECONDS - 1);

  if (weather.storm) {
    weather.storm.left -= seconds;
    if (weather.storm.left <= 0) {
      const { kind } = weather.storm;
      weather.storm = null;
      weather.today = afterStorm[kind];
      events.push({ type: 'stormEnd', kind });
    }
  }
  if (weather.forecast) {
    weather.forecast.left -= seconds;
    if (weather.forecast.left <= 0) {
      const { kind } = weather.forecast;
      weather.forecast = null;
      weather.storm = { kind, left: STORM_SECONDS };
      weather.today = kind;
      session.storms++;
      events.push({ type: 'storm', kind });
    }
  }

  const canForecast = town.level >= 15 && session.storms === 0 && !weather.storm && !weather.forecast;
  if (newDay && !weather.storm) {
    const currentSeason = season(town);
    const [sunny, cloudy, wet] = dailyWeather[currentSeason];
    const roll = rand();
    weather.today = roll < sunny ? 'sunny' : roll < cloudy ? 'cloudy' : wet;
    if (canForecast && !forced && stormSeasons.has(currentSeason)
      && stormSeasons.has(seasonAt(weather.clock + FORECAST_SECONDS)) && rand() < 0.2) {
      events.push(forecast(weather, rand() < 0.5 ? 'heavy' : 'typhoon'));
    }
    events.push({ type: 'day', today: weather.today });
  }
  if (!forced) session.forcedSince = undefined;
  else session.forcedSince ??= session.played - seconds;
  if (canForecast && forced && session.played - session.forcedSince >= 120) events.push(forecast(weather, 'heavy'));
  return events;
}

export function resumeWeather(town) {
  const { weather } = town;
  const kind = weather.storm?.kind ?? weather.forecast?.kind;
  if (!kind) return null;
  if (weather.storm) weather.today = afterStorm[kind];
  weather.storm = null;
  weather.flooded = [];
  return forecast(weather, kind);
}
