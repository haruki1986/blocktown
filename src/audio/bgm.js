export const LOOP = { start: 0.1, seconds: 43.6356 };
export const VOLUME = 0.25;

const storageKey = 'blocktown:bgm';
const fadeSeconds = 0.3;

export function createBgm({ url, getAudio, fetch, storage, document }) {
  let enabled = true;
  try {
    enabled = storage?.getItem(storageKey) !== 'off';
  } catch {
    // 保存できないときも、この画面では切りかえられる。
  }

  let inTown = false;
  let availability;
  let audio;
  let buffer;
  let playing;
  let fading;

  function available() {
    availability ??= checkFile();
    return availability;
  }

  async function checkFile() {
    try {
      return (await fetch(url, { method: 'HEAD' })).ok;
    } catch {
      // 通信が切れただけかもしれないので、次にもう一度調べる。
      availability = undefined;
      return false;
    }
  }

  function canPlay() {
    return inTown && enabled && !document.hidden;
  }

  async function resume() {
    document.addEventListener('pointerup', retryResume);
    try {
      await audio.resume();
    } catch {
      // 自動再生が止められたら、次のタップで試す。
    }
    if (audio.state === 'running') {
      document.removeEventListener('pointerup', retryResume);
    }
  }

  function retryResume() {
    if (!canPlay()) return;
    if (audio.state === 'running') {
      document.removeEventListener('pointerup', retryResume);
    } else {
      void resume();
    }
  }

  async function load(audio) {
    try {
      const response = await fetch(url);
      if (!response.ok) return null;
      return await audio.decodeAudioData(await response.arrayBuffer());
    } catch {
      return null;
    }
  }

  function disconnect({ source, volume }) {
    source.disconnect();
    volume.disconnect();
  }

  async function play() {
    if (!canPlay() || playing) return;
    try {
      audio ??= getAudio();
      if (!audio) return;
      // 読み込みを待つ前に、街を開くタップで再生を許可してもらう。
      if (audio.state !== 'running') void resume();
      if (!await available()) {
        document.removeEventListener('pointerup', retryResume);
        return;
      }
      if (!canPlay()) return;
      buffer ??= load(audio);
      const song = await buffer;
      if (!song) {
        buffer = undefined;
        document.removeEventListener('pointerup', retryResume);
        return;
      }
      if (!canPlay() || playing) return;

      if (fading) {
        disconnect(fading);
        fading = undefined;
      }
      const source = audio.createBufferSource();
      const volume = audio.createGain();
      const loopEnd = LOOP.start + LOOP.seconds;
      source.buffer = song;
      source.loop = true;
      source.loopStart = song.duration < loopEnd ? 0 : LOOP.start;
      source.loopEnd = Math.min(song.duration, loopEnd);
      volume.gain.setValueAtTime(VOLUME, audio.currentTime);
      source.connect(volume).connect(audio.destination);
      source.start();
      playing = { source, volume };
      if (audio.state !== 'running') document.addEventListener('pointerup', retryResume);
    } catch {
      document.removeEventListener('pointerup', retryResume);
      // 再生できないときも遊べる。
    }
  }

  function quiet() {
    document.removeEventListener('pointerup', retryResume);
    const track = playing;
    playing = undefined;
    if (!track) return;

    const { source, volume } = track;
    source.onended = () => {
      if (fading === track) fading = undefined;
      disconnect(track);
    };
    try {
      const time = audio.currentTime;
      if (document.hidden || audio.state !== 'running') {
        disconnect(track);
        source.stop();
      } else {
        volume.gain.setValueAtTime(VOLUME, time);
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
        // 音を止められない環境でも遊べる。
      }
    } else if (canPlay()) {
      if (playing) {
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
      // メニューを開いたときに切りかえがあとから出て、ボタンの位置がずれないようにする。
      void available();
      void play();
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
        // 読み書きできなくても、今の切りかえは有効。
      }
      if (on) void play();
      else quiet();
    },
  };
}
