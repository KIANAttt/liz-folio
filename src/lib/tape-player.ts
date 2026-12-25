import { SITE, type TapeTrackMeta } from '@/config/site';
import { connectAudioAnalyser } from '@/lib/ambient-canvas';
import { getMasterVolume, subscribeVolume } from '@/lib/sound';
import {
  createNoiseBuffer,
  createReverbImpulse,
  createTapeSaturationCurve,
  createTrackFxRack,
  scheduleTrackStep,
  type TrackFxRack,
} from '@/lib/tape-synth';

export interface TapePlayerState {
  trackIndex: number;
  track: TapeTrackMeta;
  playing: boolean;
  currentTime: number;
  duration: number;
  progress: number;
}

type Listener = (state: TapePlayerState) => void;

const TRACKS: TapeTrackMeta[] = SITE.tapeTracks;
const MASTER_NOMINAL_GAIN = 0.17;
const PRE_BUS_NOMINAL_GAIN = 1.55;

export function formatTimecode(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

class TapePlayerEngine {
  private trackIndex = 0;
  private playing = false;
  private pendingPlay: symbol | null = null;
  private currentTime = 0;
  private lastTickPerf = 0;

  private audioCtx: AudioContext | null = null;
  private mixBus: GainNode | null = null;
  private preBus: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBins: Uint8Array<ArrayBuffer> | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private reverbIR: AudioBuffer | null = null;
  private activeRack: TrackFxRack | null = null;

  private schedulerTimer: number | null = null;
  private progressTimer: number | null = null;
  private nextStepAudioTime = 0;
  private stepIndex = 0;

  private audioEl: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;

  private listeners = new Set<Listener>();
  private volumeUnsub: (() => void) | null = null;

  private applyOutputVolume(vol: number): void {
    const safeVol = Math.min(1, Math.max(0, Number.isFinite(vol) ? vol : 0.75));
    if (this.audioEl) {
      this.audioEl.volume = safeVol;
    }
    if (this.audioCtx && this.masterGain) {
      const now = this.audioCtx.currentTime;
      const target = this.playing ? MASTER_NOMINAL_GAIN * safeVol : 0;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(target, now + 0.045);
    }
  }

  private getCurrentTrack(): TapeTrackMeta {
    return TRACKS[this.trackIndex] ?? TRACKS[0];
  }

  private getDuration(): number {
    const track = this.getCurrentTrack();
    if (
      track.src &&
      this.audioEl &&
      Number.isFinite(this.audioEl.duration) &&
      this.audioEl.duration > 0
    ) {
      return this.audioEl.duration;
    }
    return Math.max(1, track.durationSec || 120);
  }

  private syncClockAdvance(): void {
    if (!this.playing) return;
    const track = this.getCurrentTrack();
    if (track.src && this.audioEl) {
      if (Number.isFinite(this.audioEl.currentTime)) {
        this.currentTime = this.audioEl.currentTime;
      }
      return;
    }
    const now = performance.now();
    if (this.lastTickPerf > 0) {
      const dt = Math.min(0.25, Math.max(0, (now - this.lastTickPerf) / 1000));
      this.currentTime += dt;
    }
    this.lastTickPerf = now;

    const dur = this.getDuration();
    if (this.currentTime >= dur) {
      this.selectTrack((this.trackIndex + 1) % TRACKS.length, true);
    }
  }

  getState(): TapePlayerState {
    this.syncClockAdvance();
    const track = this.getCurrentTrack();
    const duration = this.getDuration();
    const clampedTime = Math.min(duration, Math.max(0, this.currentTime));
    return {
      trackIndex: this.trackIndex,
      track,
      playing: this.playing,
      currentTime: clampedTime,
      duration,
      progress: duration > 0 ? clampedTime / duration : 0,
    };
  }

  subscribe(cb: Listener): () => void {
    this.listeners.add(cb);
    try {
      cb(this.getState());
    } catch (err) {
      // A failed initial notification cannot return an unsubscribe function.
      this.listeners.delete(cb);
      throw err;
    }
    return () => {
      this.listeners.delete(cb);
    };
  }

  private emit(): void {
    const snap = this.getState();
    this.listeners.forEach((cb) => cb(snap));
  }

  private ensureAudioGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.audioCtx) return this.audioCtx;
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    const ctx = new Ctx();
    try {
      const mixBus = ctx.createGain();
      mixBus.gain.setValueAtTime(1.0, ctx.currentTime);

      const tapeShaper = ctx.createWaveShaper();
      tapeShaper.curve = createTapeSaturationCurve(1.18);
      tapeShaper.oversample = '2x';

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-14, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(3.5, ctx.currentTime);
      compressor.attack.setValueAtTime(0.008, ctx.currentTime);
      compressor.release.setValueAtTime(0.18, ctx.currentTime);

      const preBus = ctx.createGain();
      preBus.gain.setValueAtTime(PRE_BUS_NOMINAL_GAIN, ctx.currentTime);

      const master = ctx.createGain();
      master.gain.setValueAtTime(0, ctx.currentTime);

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.62;
      analyser.minDecibels = -84;
      analyser.maxDecibels = -16;

      mixBus.connect(tapeShaper);
      tapeShaper.connect(compressor);
      compressor.connect(preBus);
      preBus.connect(master);
      master.connect(ctx.destination);
      // Pre-fader unity-gain tap feeds visualizer/meter with full dynamic range
      preBus.connect(analyser);

      ctx.onstatechange = () => {
        if (this.audioCtx === ctx && this.playing && ctx.state !== 'running') this.pause();
      };
      this.mixBus = mixBus;
      this.preBus = preBus;
      this.masterGain = master;
      this.analyser = analyser;
      this.freqBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      if (!this.volumeUnsub) {
        this.volumeUnsub = subscribeVolume((vol) => this.applyOutputVolume(vol));
      }
      this.audioCtx = ctx;
      return ctx;
    } catch (err) {
      ctx.close().catch(() => {});
      throw err;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    this.noiseBuffer = createNoiseBuffer(ctx);
    return this.noiseBuffer;
  }

  private getReverbIR(ctx: AudioContext): AudioBuffer {
    if (this.reverbIR && this.reverbIR.sampleRate === ctx.sampleRate) {
      return this.reverbIR;
    }
    this.reverbIR = createReverbImpulse(ctx);
    return this.reverbIR;
  }

  private releaseActiveRack(fadeSec = 0.045): void {
    if (this.activeRack) {
      this.activeRack.dispose(fadeSec);
      this.activeRack = null;
    }
  }

  private stopSynthScheduler(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.progressTimer !== null) {
      window.clearInterval(this.progressTimer);
      this.progressTimer = null;
    }
  }

  private stopAudioElement(): void {
    if (this.audioEl) {
      this.audioEl.pause();
    }
  }

  private async startAudioElement(src: string, ctx: AudioContext): Promise<void> {
    if (!this.preBus) return;
    this.releaseActiveRack(0.045);
    if (!this.audioEl) {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.preload = 'metadata';
      el.addEventListener('ended', () => {
        if (this.playing) {
          this.selectTrack((this.trackIndex + 1) % TRACKS.length, true);
        }
      });
      this.mediaSource = ctx.createMediaElementSource(el);
      this.mediaSource.connect(this.preBus);
      this.audioEl = el;
    }

    if (this.audioEl.src !== new URL(src, window.location.origin).href) {
      this.audioEl.src = src;
    }
    this.audioEl.volume = getMasterVolume();
    this.audioEl.currentTime = Math.min(this.getDuration(), Math.max(0, this.currentTime));
    await this.audioEl.play();
  }

  private startSynthScheduler(ctx: AudioContext): void {
    this.stopSynthScheduler();
    this.releaseActiveRack(0.045);
    if (!this.mixBus) return;

    const track = this.getCurrentTrack();
    const rack = createTrackFxRack(ctx, this.mixBus, track.synthPreset, track.bpm, this.getReverbIR(ctx));
    this.activeRack = rack;

    const stepDur = 60 / Math.max(60, track.bpm) / 4; // 16th-note step duration
    this.stepIndex = Math.floor(this.currentTime / stepDur);
    this.nextStepAudioTime = ctx.currentTime + 0.03;

    const tickSchedule = () => {
      if (!this.playing || ctx.state !== 'running' || this.activeRack !== rack) return;
      const now = ctx.currentTime;
      if (now - this.nextStepAudioTime > 1) this.nextStepAudioTime = now + 0.05;
      const horizon = now + 0.14;
      for (let steps = 0; steps < 8 && this.nextStepAudioTime < horizon; steps++) {
        scheduleTrackStep(
          ctx,
          rack,
          this.getNoiseBuffer(ctx),
          track.synthPreset,
          this.stepIndex,
          this.nextStepAudioTime,
          stepDur
        );
        this.nextStepAudioTime += stepDur;
        this.stepIndex += 1;
      }
    };

    tickSchedule();
    this.schedulerTimer = window.setInterval(tickSchedule, 45);
    this.progressTimer = window.setInterval(() => {
      if (!this.playing) return;
      this.emit();
    }, 250);
  }

  async play(): Promise<void> {
    if (this.playing) return;
    // A pause or track change can supersede either asynchronous start.
    const request = Symbol();
    this.pendingPlay = request;
    try {
      const ctx = this.ensureAudioGraph();
      if (!ctx || !this.preBus || !this.masterGain || !this.analyser || !this.mixBus) {
        return this.pause();
      }
      if (ctx.state !== 'running') await ctx.resume();
      if (this.pendingPlay !== request) return;
      if (ctx.state !== 'running') return this.pause();

      const track = this.getCurrentTrack();
      if (track.src) {
        this.stopSynthScheduler();
        await this.startAudioElement(track.src, ctx);
        if (this.pendingPlay !== request) return;
        if (ctx.state !== 'running') return this.pause();
      } else {
        this.stopAudioElement();
      }

      const now = ctx.currentTime;
      this.preBus.gain.cancelScheduledValues(now);
      this.preBus.gain.setValueAtTime(this.preBus.gain.value, now);
      this.preBus.gain.linearRampToValueAtTime(PRE_BUS_NOMINAL_GAIN, now + 0.045);

      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(MASTER_NOMINAL_GAIN * getMasterVolume(), now + 0.06);

      connectAudioAnalyser(this.analyser);
      this.playing = true;
      this.lastTickPerf = performance.now();
      if (!track.src) this.startSynthScheduler(ctx);
    } catch {
      if (this.pendingPlay === request) this.pause();
      return;
    }

    this.pendingPlay = null;
    this.emit();
  }

  pause(): void {
    this.syncClockAdvance();
    this.pendingPlay = null;
    this.playing = false;
    this.lastTickPerf = 0;
    this.stopSynthScheduler();
    this.releaseActiveRack(0.05);
    this.stopAudioElement();

    if (this.audioCtx?.state === 'running' && this.preBus && this.masterGain) {
      const now = this.audioCtx.currentTime;
      this.preBus.gain.cancelScheduledValues(now);
      this.preBus.gain.setValueAtTime(this.preBus.gain.value, now);
      this.preBus.gain.linearRampToValueAtTime(0, now + 0.05);

      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(0, now + 0.055);
    }

    connectAudioAnalyser(null);
    this.emit();
  }

  toggle(): boolean {
    if (this.playing || this.pendingPlay) {
      this.pause();
    } else {
      void this.play();
    }
    return this.playing;
  }

  selectTrack(index: number, autoPlay?: boolean): void {
    const len = TRACKS.length;
    const nextIdx = ((index % len) + len) % len;
    const shouldPlay = autoPlay ?? (this.playing || this.pendingPlay !== null);

    this.pendingPlay = null;
    this.playing = false;
    this.stopSynthScheduler();
    this.releaseActiveRack(0.045);
    this.stopAudioElement();
    this.trackIndex = nextIdx;
    this.currentTime = 0;
    this.lastTickPerf = 0;

    if (shouldPlay) {
      void this.play();
      if (this.pendingPlay) this.emit();
    } else {
      this.emit();
    }
  }

  next(): void {
    this.selectTrack(this.trackIndex + 1);
  }

  prev(): void {
    this.selectTrack(this.trackIndex - 1);
  }

  seekProgress(ratio: number): void {
    const clamped = Math.min(1, Math.max(0, Number.isFinite(ratio) ? ratio : 0));
    const dur = this.getDuration();
    this.currentTime = clamped * dur;
    this.lastTickPerf = this.playing ? performance.now() : 0;

    const track = this.getCurrentTrack();
    const stepDur = 60 / Math.max(60, track.bpm) / 4;
    this.stepIndex = Math.floor(this.currentTime / stepDur);

    if (track.src && this.audioEl && Number.isFinite(this.audioEl.duration)) {
      this.audioEl.currentTime = this.currentTime;
    }
    this.emit();
  }

  scrubByDeltaSec(deltaSec: number): void {
    this.syncClockAdvance();
    const dur = this.getDuration();
    const nextTime = Math.min(dur, Math.max(0, this.currentTime + deltaSec));
    this.seekProgress(dur > 0 ? nextTime / dur : 0);
  }

  getMeterLevels(): [number, number, number] {
    if (!this.playing || !this.analyser || !this.freqBins) {
      return [0, 0, 0];
    }
    const len = this.analyser.frequencyBinCount;
    if (len <= 0) return [0, 0, 0];
    if (this.freqBins.length !== len) {
      this.freqBins = new Uint8Array(new ArrayBuffer(len));
    }
    this.analyser.getByteFrequencyData(this.freqBins);

    const avgRange = (start: number, end: number) => {
      let sum = 0;
      const hi = Math.min(len, Math.max(start + 1, end));
      for (let i = start; i < hi; i++) sum += this.freqBins![i] ?? 0;
      return Math.min(1, sum / Math.max(1, hi - start) / 185);
    };

    const lowEnd = Math.max(2, Math.floor(len * 0.1));
    const midEnd = Math.max(lowEnd + 2, Math.floor(len * 0.34));
    const hiEnd = Math.max(midEnd + 2, Math.floor(len * 0.72));

    return [
      avgRange(0, lowEnd),
      avgRange(lowEnd, midEnd),
      avgRange(midEnd, hiEnd),
    ];
  }
}

let singleton: TapePlayerEngine | null = null;

export function getTapePlayer(): TapePlayerEngine {
  if (!singleton) {
    singleton = new TapePlayerEngine();
  }
  return singleton;
}
