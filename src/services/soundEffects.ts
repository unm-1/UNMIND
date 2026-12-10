/**
 * Cute retro pixel-café Web Audio sound effects (visitor-triggered only).
 * Never autoplays; only fires inside direct user interaction handlers.
 */

let sharedSfxCtx: AudioContext | null = null;

function getSfxContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedSfxCtx) {
    sharedSfxCtx = new AudioCtx();
  }
  if (sharedSfxCtx.state === 'suspended') {
    void sharedSfxCtx.resume();
  }
  return sharedSfxCtx;
}

/**
 * Play an adorable double-chirp "찍찍!" mouse barista squeak + soft pop chime.
 */
export function playCuteMouseSqueak() {
  const ctx = getSfxContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  const chirps = [
    {offset: 0, startFreq: 920, endFreq: 1480, dur: 0.085, gain: 0.11},
    {offset: 0.105, startFreq: 1120, endFreq: 1760, dur: 0.095, gain: 0.12},
  ];

  chirps.forEach(({offset, startFreq, endFreq, dur, gain}) => {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(startFreq, now + offset);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + offset + dur * 0.72);
    osc.frequency.exponentialRampToValueAtTime(endFreq * 0.9, now + offset + dur);

    amp.gain.setValueAtTime(0.0001, now + offset);
    amp.gain.exponentialRampToValueAtTime(gain, now + offset + 0.015);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);

    osc.connect(amp);
    amp.connect(ctx.destination);

    osc.start(now + offset);
    osc.stop(now + offset + dur + 0.01);
  });
}

/**
 * Play a tiny soft footstep pop when dropping or relocating the mouse barista.
 */
export function playCuteStepPop() {
  const ctx = getSfxContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(660, now);
  osc.frequency.exponentialRampToValueAtTime(980, now + 0.065);

  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.exponentialRampToValueAtTime(0.09, now + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);

  osc.connect(amp);
  amp.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + 0.09);
}
