// Short tones made in the browser, so there is nothing to download.
let audio: AudioContext | undefined;
const KEY = 'bigday-sound';

export function soundOn(): boolean {
  try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; }
}
export function setSound(on: boolean): void {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* Applies to this visit only. */ }
}
/** Browsers allow sound only after a tap, so call this from one. */
export function wakeSound(): void {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume().catch(() => {});
  } catch { audio = undefined; }
}
function tone(hz: number, seconds: number, level: number, delay = 0, wave: OscillatorType = 'sine'): void {
  if (audio?.state !== 'running') return;
  const at = audio.currentTime + delay;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = wave;
  osc.frequency.value = hz;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(level, at + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  osc.connect(gain).connect(audio.destination);
  osc.start(at);
  osc.stop(at + seconds + 0.01);
}
export const tick = () => tone(990, 0.058, 0.076, 0, 'triangle');
export const chime = () => [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((hz, i) => tone(hz, 0.63, i > 3 ? 0.066 : 0.098, i * 0.082));
