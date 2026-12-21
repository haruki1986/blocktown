let audio;

export function sharedAudio() {
  if (audio) return audio;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (Audio) audio = new Audio();
  } catch {
    // 音が出せない環境でも遊べる。
  }
  return audio ?? null;
}
