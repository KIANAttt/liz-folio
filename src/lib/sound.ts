// Physical acoustic micro-sound synthesizer for tactile hardware controls.
// Uses short filtered noise transients & damped chassis thuds (zero electronic synth beeps).
// Sound is ENABLED by default unless explicitly muted.

export type MechSoundType = 'click' | 'latch' | 'zip' | 'toggle' | 'tick' | 'microTick' | 'shutter';

const STORAGE_KEY = 'archive-sound';
const VOLUME_STORAGE_KEY = 'archive-volume';
const EVENT_NAME = 'archive:sound-change';
const VOLUME_STEPS = [0, 0.25, 0.5, 0.75, 1] as const;
const DEFAULT_VOLUME = 0.75;

let audioCtx: AudioContext | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;
let lastMicroTickMs = 0;
let lastNonZeroVolume = DEFAULT_VOLUME;
let memVolume = readInitialVolume();

function clampVolume(vol: number): number {
  return Number.isFinite(vol) ? Math.min(1, Math.max(0, Math.round(vol * 100) / 100)) : DEFAULT_VOLUME;
}

function readInitialVolume(): number {
  if (typeof window === 'undefined') return DEFAULT_VOLUME;
  try {
    const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    const volume = raw === null ? DEFAULT_VOLUME : clampVolume(Number(raw));
    if (volume > 0) lastNonZeroVolume = volume;
    return window.localStorage.getItem(STORAGE_KEY) === 'off' ? 0 : volume;
  } catch {
    return DEFAULT_VOLUME;
  }
}

export function getMasterVolume(): number {
  return memVolume;
}

export function setMasterVolume(vol: number): number {
  const clamped = clampVolume(vol);
  if (typeof window === 'undefined') return clamped;
  // Zero encodes mute. A failed or partial storage write must not undo it.
  memVolume = clamped;
  if (clamped > 0) {
    lastNonZeroVolume = clamped;
  }
  try {
    window.localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
    window.localStorage.setItem(STORAGE_KEY, clamped > 0 ? 'on' : 'off');
  } catch {}
  window.dispatchEvent(
    new CustomEvent<{ enabled: boolean; volume: number }>(EVENT_NAME, {
      detail: { enabled: clamped > 0, volume: clamped },
    })
  );
  return clamped;
}

export function stepMasterVolume(delta: 1 | -1): number {
  const cur = getMasterVolume();
  let nearestIdx = 0;
  let minDiff = Infinity;
  for (let i = 0; i < VOLUME_STEPS.length; i++) {
    const diff = Math.abs(VOLUME_STEPS[i] - cur);
    if (diff < minDiff) {
      minDiff = diff;
      nearestIdx = i;
    }
  }
  const nextIdx = Math.min(VOLUME_STEPS.length - 1, Math.max(0, nearestIdx + delta));
  return setMasterVolume(VOLUME_STEPS[nextIdx]);
}

export function isSoundEnabled(): boolean {
  return getMasterVolume() > 0;
}

export function setSoundEnabled(enabled: boolean): void {
  setMasterVolume(enabled ? lastNonZeroVolume : 0);
}

export function toggleSound(): boolean {
  const next = !isSoundEnabled();
  if (next) {
    setSoundEnabled(true);
    playSound('toggle');
  } else {
    playSound('toggle');
    setSoundEnabled(false);
  }
  return next;
}

export function subscribeSound(cb: (enabled: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => {
    const custom = e as CustomEvent<{ enabled: boolean; volume?: number }>;
    cb(custom.detail?.enabled ?? isSoundEnabled());
  };
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}

export function subscribeVolume(cb: (volume: number) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => {
    const custom = e as CustomEvent<{ enabled?: boolean; volume?: number }>;
    cb(typeof custom.detail?.volume === 'number' ? custom.detail.volume : getMasterVolume());
  };
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}

function getContext(): AudioContext | null {
  if (typeof window === 'undefined' || !isSoundEnabled()) return null;
  try {
    if (!audioCtx || audioCtx.state === 'closed') {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.08);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    // Exponentially decaying white noise burst for crisp mechanical transients
    const env = Math.exp(-i / (ctx.sampleRate * 0.008));
    data[i] = (Math.random() * 2 - 1) * env;
  }
  cachedNoiseBuffer = buffer;
  return buffer;
}

// Fire a single filtered physical transient impulse
function fireNoiseTransient(
  ctx: AudioContext,
  startTime: number,
  filterType: BiquadFilterType,
  freqHz: number,
  q: number,
  durationSec: number,
  volume: number
) {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freqHz, startTime);
  filter.Q.setValueAtTime(q, startTime);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(Math.max(0.0015, volume), startTime);
  gain.gain.exponentialRampToValueAtTime(0.0008, startTime + durationSec);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  src.start(startTime);
  src.stop(startTime + durationSec + 0.005);
}

// Damped low-frequency aluminum chassis thud (non-tonal physical body)
function fireChassisThud(ctx: AudioContext, startTime: number, startHz: number, endHz: number, durSec: number, vol: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(startHz, startTime);
  osc.frequency.exponentialRampToValueAtTime(endHz, startTime + durSec);

  gain.gain.setValueAtTime(Math.max(0.0015, vol), startTime);
  gain.gain.exponentialRampToValueAtTime(0.0008, startTime + durSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + durSec + 0.004);
}

export function playSound(type: MechSoundType = 'click'): void {
  const masterVol = getMasterVolume();
  if (masterVol <= 0) return;
  const ctx = getContext();
  if (!ctx) return;

  try {
    const t = ctx.currentTime;
    if (type === 'click') {
      // Physical micro-switch keycap click: crisp contact + matte housing thud
      fireNoiseTransient(ctx, t, 'bandpass', 3200, 1.4, 0.007, 0.28 * masterVol);
      fireChassisThud(ctx, t, 155, 62, 0.014, 0.16 * masterVol);
    } else if (type === 'tick') {
      // Precision ball-bearing detent tick (TP-7 flywheel / lens aperture ring)
      fireNoiseTransient(ctx, t, 'bandpass', 4600, 2.8, 0.0045, 0.22 * masterVol);
      fireChassisThud(ctx, t, 190, 85, 0.008, 0.07 * masterVol);
    } else if (type === 'microTick') {
      // Ultra-short physical filtered noise escapement micro-tick (no oscillator tone)
      const now = performance.now();
      if (now - lastMicroTickMs < 26) return;
      lastMicroTickMs = now;
      fireNoiseTransient(ctx, t, 'bandpass', 5800, 3.6, 0.0028, 0.065 * masterVol);
    } else if (type === 'latch') {
      // Solid mechanical transport key lock (down-stroke + internal latch return)
      fireNoiseTransient(ctx, t, 'bandpass', 2400, 1.2, 0.009, 0.32 * masterVol);
      fireChassisThud(ctx, t, 135, 52, 0.02, 0.22 * masterVol);
      fireNoiseTransient(ctx, t + 0.022, 'bandpass', 1450, 1.6, 0.008, 0.18 * masterVol);
    } else if (type === 'toggle') {
      // Crisp metal toggle switch snap
      fireNoiseTransient(ctx, t, 'highpass', 2900, 1.1, 0.006, 0.26 * masterVol);
      fireChassisThud(ctx, t, 210, 75, 0.012, 0.14 * masterVol);
    } else if (type === 'shutter') {
      // Hasselblad 503 mechanical leaf shutter: blade cut + spring return
      fireNoiseTransient(ctx, t, 'bandpass', 2600, 1.0, 0.011, 0.34 * masterVol);
      fireChassisThud(ctx, t, 145, 54, 0.018, 0.20 * masterVol);
      fireNoiseTransient(ctx, t + 0.034, 'bandpass', 1100, 1.2, 0.016, 0.22 * masterVol);
      fireChassisThud(ctx, t + 0.034, 110, 48, 0.022, 0.16 * masterVol);
    } else if (type === 'zip') {
      // Double mechanical detent click (zero electronic sweep)
      fireNoiseTransient(ctx, t, 'bandpass', 4200, 2.4, 0.0045, 0.2 * masterVol);
      fireNoiseTransient(ctx, t + 0.024, 'bandpass', 4800, 2.6, 0.0045, 0.22 * masterVol);
    }
  } catch {}
}
