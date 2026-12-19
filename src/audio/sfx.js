const notes = {
  place: [510, 790],
  erase: [440, 195],
  turn: [610, 880],
  blocked: [250, 165],
  claim: [620, 930],
  levelUp: [520, 1320],
};
let audio;

export const sfx = {
  play(kind) {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      audio ??= new Audio();
      if (audio.state !== 'running') audio.resume().catch(() => {});
      const time = audio.currentTime;
      const [from, to] = notes[kind];
      const note = audio.createOscillator();
      const volume = audio.createGain();
      note.type = 'triangle';
      note.frequency.setValueAtTime(from, time);
      note.frequency.exponentialRampToValueAtTime(to, time + 0.09);
      volume.gain.setValueAtTime(0.0001, time);
      volume.gain.exponentialRampToValueAtTime(0.08, time + 0.012);
      volume.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);
      note.connect(volume).connect(audio.destination);
      note.start(time);
      note.stop(time + 0.13);
    } catch {
      // 音が出せない環境でも遊べる。
    }
  },
};
