export const TRACKS = [
  { file: 'bgm.mp3', start: 0.1, seconds: 43.6356, times: 3 },
  { file: 'bgm-2.mp3' },
  { file: 'bgm-3.mp3' },
];
export const VOLUME = 0.25;

const storageKey = 'blocktown:bgm';
const fadeSeconds = 0.3;
const loopFadeSeconds = 2;

export function createBgm({ tracks = [], getAudio, fetch, storage, document, random = Math.random }) {
  let enabled = true;
  try {
    enabled = storage?.getItem(storageKey) !== 'off';
  } catch {
    // 保存できないときも、この画面では切りかえられる。
  }

  let inTown = false;
  let availability;
  let audio;
  let nextIndex;
  let run;
  let selecting;
  let prepared;
  let loadQueue = Promise.resolve();
  let playing;
  let fading;

  function available() {
    availability ??= checkFiles().then(found => {
      if (!found) availability = undefined;
      return found;
    });
    return availability;
  }

  async function checkFiles() {
    for (const { url } of tracks) {
      try {
        if ((await fetch(url, { method: 'HEAD' })).ok) return true;
      } catch {
        // 通信に失敗しても次の曲を調べる。
      }
    }
    return false;
  }

  function canPlay() {
    return inTown && enabled && !document.hidden;
  }

  async function resume() {
    document.addEventListener('pointerup', retryResume);
    try {
      await audio.resume();
    } catch {
      // 自動再生が拒まれたら次のタップで試す。
    }
    if (audio.state === 'running') {
      document.removeEventListener('pointerup', retryResume);
      prefetch();
    }
  }

  function retryResume() {
    if (!canPlay()) return;
    if (audio.state === 'running') {
      document.removeEventListener('pointerup', retryResume);
      prefetch();
    } else {
      void resume();
    }
  }

  async function load(index, signal) {
    try {
      if (signal.aborted) return null;
      const response = await fetch(tracks[index].url, { signal });
      if (!response.ok || signal.aborted) return null;
      const data = await response.arrayBuffer();
      if (signal.aborted) return null;
      const song = await audio.decodeAudioData(data);
      return signal.aborted ? null : song;
    } catch {
      return null;
    }
  }

  function prepare(index) {
    if (!prepared) {
      const controller = new AbortController();
      // 中断できないデコードが残っていれば、終わってから次を読む。
      const song = loadQueue.then(() => load(index, controller.signal));
      loadQueue = song.then(() => {});
      prepared = { song, controller };
    }
    return prepared.song;
  }

  function nextTrack(failed) {
    for (let offset = 0; offset < tracks.length; offset++) {
      const index = (nextIndex + offset) % tracks.length;
      if (!failed.has(index)) return index;
    }
    return -1;
  }

  function prefetch() {
    if (!playing || !canPlay() || audio.state !== 'running') return;
    const index = nextTrack(run.failed);
    if (index !== playing.index) void prepare(index);
  }

  function disconnect({ source, volume }) {
    source.onended = null;
    source.disconnect();
    volume.disconnect();
  }

  function ended(track) {
    if (playing === track) {
      playing = undefined;
      disconnect(track);
      void play();
    } else if (fading === track) {
      fading = undefined;
      disconnect(track);
    }
  }

  function startSong(song, index) {
    if (fading) {
      const previous = fading;
      fading = undefined;
      disconnect(previous);
      previous.source.stop();
    }

    const { start = 0, seconds, times } = tracks[index];
    const source = audio.createBufferSource();
    const volume = audio.createGain();
    const time = audio.currentTime;
    const track = { index, source, volume };
    source.buffer = song;
    source.onended = () => ended(track);
    volume.gain.setValueAtTime(VOLUME, time);
    source.connect(volume).connect(audio.destination);

    if (times && seconds) {
      const loopEnd = start + seconds;
      source.loop = true;
      source.loopStart = song.duration < loopEnd ? 0 : start;
      source.loopEnd = Math.min(song.duration, loopEnd);
      track.end = time + (source.loopEnd - source.loopStart) * times;
      track.fadeAt = Math.max(time, track.end - loopFadeSeconds);
      volume.gain.setValueAtTime(VOLUME, track.fadeAt);
      volume.gain.linearRampToValueAtTime(0, track.end);
      source.start(time, source.loopStart);
      source.stop(track.end);
    } else {
      source.start(time);
    }
    playing = track;
  }

  async function play() {
    const attempt = run;
    if (!attempt || !canPlay() || playing || selecting === attempt || attempt.failed.size === tracks.length) return;
    selecting = attempt;
    try {
      audio ??= getAudio();
      if (!audio) return;
      if (audio.state !== 'running') void resume();

      let index = nextTrack(attempt.failed);
      while (index !== -1) {
        const song = await prepare(index);
        if (run !== attempt || !canPlay()) return;
        prepared = undefined;
        if (song) {
          startSong(song, index);
          nextIndex = (index + 1) % tracks.length;
          prefetch();
          return;
        }
        attempt.failed.add(index);
        index = nextTrack(attempt.failed);
      }
      document.removeEventListener('pointerup', retryResume);
    } catch {
      document.removeEventListener('pointerup', retryResume);
      // 再生できないときも街で遊べる。
    } finally {
      if (selecting === attempt) selecting = undefined;
    }
  }

  function begin() {
    run = { failed: new Set() };
    void available();
    void play();
  }

  function quiet() {
    run = undefined;
    prepared?.controller.abort();
    prepared = undefined;
    document.removeEventListener('pointerup', retryResume);
    const track = playing;
    playing = undefined;
    if (!track) return;

    const { source, volume, end, fadeAt } = track;
    try {
      const time = audio.currentTime;
      if (document.hidden || audio.state !== 'running') {
        disconnect(track);
        source.stop();
      } else {
        const level = end !== undefined && time > fadeAt
          ? VOLUME * Math.max(0, end - time) / (end - fadeAt)
          : VOLUME;
        volume.gain.cancelScheduledValues(time);
        volume.gain.setValueAtTime(level, time);
        volume.gain.linearRampToValueAtTime(0, time + fadeSeconds);
        source.stop(time + fadeSeconds);
        fading = track;
      }
    } catch {
      disconnect(track);
    }
  }

  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) {
      document.removeEventListener('pointerup', retryResume);
      try {
        if (playing) await audio.suspend();
      } catch {
        // 音を止められない場合でも遊べる。
      }
    } else if (canPlay()) {
      if (playing || (selecting && selecting === run && audio)) {
        void resume();
      } else {
        void play();
      }
    }
  });

  return {
    available,
    get enabled() { return enabled; },
    start() {
      if (inTown) return;
      inTown = true;
      nextIndex = Math.floor(random() * tracks.length);
      // メニューを開く前に切りかえを表示できるか調べておく。
      if (enabled) begin();
      else void available();
    },
    stop() {
      inTown = false;
      quiet();
    },
    setEnabled(on) {
      if (enabled === on) return;
      enabled = on;
      try {
        if (on) storage?.removeItem(storageKey);
        else storage?.setItem(storageKey, 'off');
      } catch {
        // 読み書きできなくても今は切りかえられる。
      }
      if (!on) quiet();
      else if (inTown) begin();
    },
  };
}
