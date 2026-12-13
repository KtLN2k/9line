/**
 * A short, soft two-note sound when a booking notification arrives while 9line is open. Made with
 * Web Audio, so there is no sound file to load. The owner can switch it off in Settings.
 */

const SETTING = '9line:push-sound';

export function chimeEnabled(): boolean {
  try {
    return localStorage.getItem(SETTING) !== 'off';
  } catch {
    return true;
  }
}

export function setChimeEnabled(on: boolean): void {
  try {
    if (on) localStorage.removeItem(SETTING);
    else localStorage.setItem(SETTING, 'off');
  } catch {
    // Storage may be unavailable; the sound then stays on.
  }
}

let ctx: AudioContext | undefined;

export function playChime(force = false): void {
  if (!force && !chimeEnabled()) return;
  if (document.visibilityState !== 'visible') return;
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    ctx ??= new Ctx();
    void ctx.resume?.().catch(() => {});
    const start = ctx.currentTime + 0.02;
    // E6 then A6: bright, short, and quiet.
    [1318.5, 1760].forEach((freq, i) => {
      if (!ctx) return;
      const t = start + i * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  } catch {
    // Some browsers refuse sound before the person has touched the page; nothing to do.
  }
}
