import type { TapeSynthPreset } from '@/config/site';

export interface TrackFxRack {
  dryBus: GainNode;
  reverbSend: GainNode;
  delaySend: GainNode;
  dispose: (fadeSec?: number) => void;
}

interface PresetFxProfile {
  reverbGain: number;
  reverbLpHz: number;
  delayStepsL: number;
  delayStepsR: number;
  delayFeedback: number;
  delayGain: number;
  delayLpHz: number;
  wowRateHz?: number;
  wowDepthSec?: number;
  tapeLpHz?: number;
}

const PRESET_FX_PROFILES: Record<TapeSynthPreset, PresetFxProfile> = {
  tape07: {
    reverbGain: 0.56,
    reverbLpHz: 3200,
    delayStepsL: 3, // dotted 8th
    delayStepsR: 6, // dotted quarter
    delayFeedback: 0.34,
    delayGain: 0.36,
    delayLpHz: 2100,
  },
  nordic: {
    reverbGain: 0.7,
    reverbLpHz: 4600,
    delayStepsL: 3,
    delayStepsR: 4, // quarter
    delayFeedback: 0.38,
    delayGain: 0.42,
    delayLpHz: 3400,
  },
  pulse907: {
    reverbGain: 0.52,
    reverbLpHz: 3500,
    delayStepsL: 3,
    delayStepsR: 6,
    delayFeedback: 0.48,
    delayGain: 0.5,
    delayLpHz: 2400,
  },
  nightlab: {
    reverbGain: 0.44,
    reverbLpHz: 2900,
    delayStepsL: 4,
    delayStepsR: 6,
    delayFeedback: 0.25,
    delayGain: 0.26,
    delayLpHz: 1950,
  },
  op1field: {
    reverbGain: 0.42,
    reverbLpHz: 4800,
    delayStepsL: 2, // 8th
    delayStepsR: 3, // dotted 8th
    delayFeedback: 0.3,
    delayGain: 0.34,
    delayLpHz: 3600,
  },
  halide: {
    reverbGain: 0.86,
    reverbLpHz: 3600,
    delayStepsL: 6,
    delayStepsR: 8, // half note
    delayFeedback: 0.44,
    delayGain: 0.46,
    delayLpHz: 2000,
  },
  rainreel: {
    reverbGain: 0.62,
    reverbLpHz: 3300,
    delayStepsL: 3, // dotted 8th
    delayStepsR: 4, // quarter
    delayFeedback: 0.32,
    delayGain: 0.3,
    delayLpHz: 2100,
    wowRateHz: 0.52,
    wowDepthSec: 0.00095,
    tapeLpHz: 9500,
  },
  midnight84: {
    reverbGain: 0.66,
    reverbLpHz: 4300,
    delayStepsL: 2, // 8th
    delayStepsR: 3, // dotted 8th
    delayFeedback: 0.36,
    delayGain: 0.38,
    delayLpHz: 3200,
    wowRateHz: 0.38,
    wowDepthSec: 0.00055,
    tapeLpHz: 11500,
  },
  feltnocturne: {
    reverbGain: 0.84,
    reverbLpHz: 3600,
    delayStepsL: 4, // quarter
    delayStepsR: 6, // dotted quarter
    delayFeedback: 0.28,
    delayGain: 0.24,
    delayLpHz: 2000,
    wowRateHz: 0.32,
    wowDepthSec: 0.00065,
    tapeLpHz: 7800,
  },
  cassettebossa: {
    reverbGain: 0.54,
    reverbLpHz: 3600,
    delayStepsL: 3, // dotted 8th
    delayStepsR: 4, // quarter
    delayFeedback: 0.28,
    delayGain: 0.26,
    delayLpHz: 2400,
    wowRateHz: 0.58,
    wowDepthSec: 0.00105,
    tapeLpHz: 9000,
  },
};

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Deterministic pseudo-random in [0, 1) so scrubbing/seeking stays repeatable. */
export function hashStep(seed: number, step: number): number {
  let x = (Math.imul(step + 1, 0x9e3779b1) ^ Math.imul(seed + 17, 0x85ebca6b)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x / 4294967296;
}

export function createNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * 0.45);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let state = 0x51a70709;
  for (let i = 0; i < len; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    data[i] = (state / 2147483648) - 1;
  }
  return buf;
}

export function createReverbImpulse(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const durationSec = 2.2;
  const len = Math.floor(sr * durationSec);
  const buf = ctx.createBuffer(2, len, sr);
  const earlyTapsMs = [18, 31, 47, 68];

  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    let seed = ch === 0 ? 0x243f6a88 : 0x85a308d3;
    let lpState = 0;
    // 1-pole lowpass damping coefficient around ~4.2 kHz
    const alpha = Math.min(0.95, (2 * Math.PI * 4200) / (sr + 2 * Math.PI * 4200));
    const fadeSamples = Math.max(1, Math.floor(sr * 0.012));

    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = (seed / 2147483648) - 1;
      const sec = i / sr;
      const decay = Math.exp(-sec * 2.55) * 0.72 + Math.exp(-sec * 7.2) * 0.28;
      const fadeIn = i < fadeSamples ? i / fadeSamples : 1;
      lpState += alpha * (white * decay * fadeIn - lpState);
      out[i] = lpState * 0.42;
    }

    for (let k = 0; k < earlyTapsMs.length; k++) {
      const tapOffset = Math.floor(((earlyTapsMs[k] + ch * 3.5) / 1000) * sr);
      if (tapOffset < len) {
        const polarity = (k + ch) % 2 === 0 ? 1 : -1;
        out[tapOffset] += polarity * (0.28 - k * 0.045);
      }
    }
  }

  return buf;
}

export function createTapeSaturationCurve(amount = 1.18): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const k = Math.max(0.25, amount);
  const norm = Math.tanh(k);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  return curve;
}

export function createTrackFxRack(
  ctx: AudioContext,
  dest: AudioNode,
  preset: TapeSynthPreset,
  bpm: number,
  reverbIR: AudioBuffer
): TrackFxRack {
  const profile = PRESET_FX_PROFILES[preset];
  const stepDur = 60 / Math.max(50, bpm) / 4;
  const now = ctx.currentTime;

  const outGain = ctx.createGain();
  outGain.gain.setValueAtTime(0.0001, now);
  outGain.gain.linearRampToValueAtTime(1.0, now + 0.035);
  outGain.connect(dest);

  const hasTapeStage = Boolean((profile.wowRateHz && profile.wowDepthSec) || profile.tapeLpHz);
  const sumBus = ctx.createGain();
  sumBus.gain.setValueAtTime(1.0, now);

  let wowDelay: DelayNode | null = null;
  let wowLfo: OscillatorNode | null = null;
  let wowDepth: GainNode | null = null;
  let tapeLp: BiquadFilterNode | null = null;

  if (hasTapeStage) {
    let stageTap: AudioNode = sumBus;
    if (profile.wowRateHz && profile.wowDepthSec) {
      wowDelay = ctx.createDelay(0.05);
      wowDelay.delayTime.setValueAtTime(0.012, now);
      wowLfo = ctx.createOscillator();
      wowLfo.type = 'sine';
      wowLfo.frequency.setValueAtTime(Math.max(0.05, profile.wowRateHz), now);
      wowDepth = ctx.createGain();
      wowDepth.gain.setValueAtTime(Math.min(0.004, Math.max(0.00005, profile.wowDepthSec)), now);
      wowLfo.connect(wowDepth);
      wowDepth.connect(wowDelay.delayTime);
      wowLfo.start(now);

      stageTap.connect(wowDelay);
      stageTap = wowDelay;
    }
    if (profile.tapeLpHz) {
      tapeLp = ctx.createBiquadFilter();
      tapeLp.type = 'lowpass';
      tapeLp.frequency.setValueAtTime(Math.max(1200, profile.tapeLpHz), now);
      tapeLp.Q.setValueAtTime(0.55, now);
      stageTap.connect(tapeLp);
      stageTap = tapeLp;
    }
    stageTap.connect(outGain);
  } else {
    sumBus.connect(outGain);
  }

  const dryBus = ctx.createGain();
  dryBus.gain.setValueAtTime(1.0, now);
  dryBus.connect(sumBus);

  // Stereo Algorithmic Reverb Send
  const reverbSend = ctx.createGain();
  reverbSend.gain.setValueAtTime(1.0, now);
  const convolver = ctx.createConvolver();
  convolver.buffer = reverbIR;
  const reverbLp = ctx.createBiquadFilter();
  reverbLp.type = 'lowpass';
  reverbLp.frequency.setValueAtTime(profile.reverbLpHz, now);
  const reverbReturn = ctx.createGain();
  reverbReturn.gain.setValueAtTime(profile.reverbGain, now);

  reverbSend.connect(convolver);
  convolver.connect(reverbLp);
  reverbLp.connect(reverbReturn);
  reverbReturn.connect(sumBus);

  // BPM-Synced Stereo Ping-Pong Delay Send
  const delaySend = ctx.createGain();
  delaySend.gain.setValueAtTime(1.0, now);
  const delayInLp = ctx.createBiquadFilter();
  delayInLp.type = 'lowpass';
  delayInLp.frequency.setValueAtTime(profile.delayLpHz, now);

  const delayL = ctx.createDelay(2.5);
  delayL.delayTime.setValueAtTime(Math.min(2.2, stepDur * profile.delayStepsL), now);
  const delayR = ctx.createDelay(2.5);
  delayR.delayTime.setValueAtTime(Math.min(2.2, stepDur * profile.delayStepsR), now);

  const fbLtoR = ctx.createGain();
  fbLtoR.gain.setValueAtTime(profile.delayFeedback, now);
  const fbRtoL = ctx.createGain();
  fbRtoL.gain.setValueAtTime(profile.delayFeedback * 0.88, now);

  const delayReturn = ctx.createGain();
  delayReturn.gain.setValueAtTime(profile.delayGain, now);

  const hasStereoPanner = typeof ctx.createStereoPanner === 'function';
  let panL: StereoPannerNode | null = null;
  let panR: StereoPannerNode | null = null;

  delaySend.connect(delayInLp);
  delayInLp.connect(delayL);
  delayL.connect(fbLtoR);
  fbLtoR.connect(delayR);
  delayR.connect(fbRtoL);
  fbRtoL.connect(delayInLp);

  if (hasStereoPanner) {
    panL = ctx.createStereoPanner();
    panL.pan.setValueAtTime(-0.72, now);
    panR = ctx.createStereoPanner();
    panR.pan.setValueAtTime(0.72, now);
    delayL.connect(panL);
    panL.connect(delayReturn);
    delayR.connect(panR);
    panR.connect(delayReturn);
  } else {
    delayL.connect(delayReturn);
    delayR.connect(delayReturn);
  }
  delayReturn.connect(sumBus);

  let disposed = false;
  const nodesToClean: AudioNode[] = [
    dryBus,
    reverbSend,
    convolver,
    reverbLp,
    reverbReturn,
    delaySend,
    delayInLp,
    delayL,
    delayR,
    fbLtoR,
    fbRtoL,
    delayReturn,
    sumBus,
    outGain,
  ];
  if (panL) nodesToClean.push(panL);
  if (panR) nodesToClean.push(panR);
  if (wowDelay) nodesToClean.push(wowDelay);
  if (wowLfo) nodesToClean.push(wowLfo);
  if (wowDepth) nodesToClean.push(wowDepth);
  if (tapeLp) nodesToClean.push(tapeLp);

  return {
    dryBus,
    reverbSend,
    delaySend,
    dispose(fadeSec = 0.045) {
      if (disposed) return;
      disposed = true;
      const t0 = ctx.currentTime;
      const safeFade = Math.max(0.015, fadeSec);
      try {
        outGain.gain.cancelScheduledValues(t0);
        outGain.gain.setValueAtTime(Math.max(0.0001, outGain.gain.value), t0);
        outGain.gain.exponentialRampToValueAtTime(0.0001, t0 + safeFade);
      } catch {}
      if (wowLfo) {
        try {
          wowLfo.stop(t0 + safeFade + 0.03);
        } catch {}
      }
      window.setTimeout(() => {
        for (const n of nodesToClean) {
          try {
            n.disconnect();
          } catch {}
        }
      }, Math.ceil((safeFade + 0.05) * 1000));
    },
  };
}

function attachSendsWithCleanup(
  ctx: AudioContext,
  sourceNode: AudioNode,
  rack: TrackFxRack,
  start: number,
  pan = 0,
  reverbAmt = 0,
  delayAmt = 0
): AudioNode[] {
  const created: AudioNode[] = [];
  let tap: AudioNode = sourceNode;

  if (Math.abs(pan) > 0.02 && typeof ctx.createStereoPanner === 'function') {
    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), start);
    sourceNode.connect(p);
    created.push(p);
    tap = p;
  }

  tap.connect(rack.dryBus);

  if (reverbAmt > 0.005) {
    const rev = ctx.createGain();
    rev.gain.setValueAtTime(Math.min(1.5, reverbAmt), start);
    tap.connect(rev);
    rev.connect(rack.reverbSend);
    created.push(rev);
  }

  if (delayAmt > 0.005) {
    const del = ctx.createGain();
    del.gain.setValueAtTime(Math.min(1.5, delayAmt), start);
    tap.connect(del);
    del.connect(rack.delaySend);
    created.push(del);
  }

  return created;
}

interface WarmVoiceOpts {
  type: OscillatorType;
  freq: number;
  detune?: number;
  dualDetuneCents?: number;
  subType?: OscillatorType;
  subMix?: number;
  glideFromFreq?: number;
  glideTime?: number;
  start: number;
  attack: number;
  duration: number;
  gain: number;
  filterFreq: number;
  filterPeakFreq?: number;
  filterQ?: number;
  filterDecay?: number;
  pan?: number;
  reverb?: number;
  delay?: number;
}

function triggerWarmVoice(ctx: AudioContext, rack: TrackFxRack, opts: WarmVoiceOpts): void {
  const dur = Math.max(0.03, opts.duration);
  const atk = Math.min(Math.max(0.003, opts.attack), dur * 0.45);
  const attackEnd = opts.start + atk;
  const stopAt = opts.start + dur;
  const peakGain = Math.max(0.0005, opts.gain);

  const osc1 = ctx.createOscillator();
  osc1.type = opts.type;
  if (opts.glideFromFreq && opts.glideFromFreq > 20) {
    osc1.frequency.setValueAtTime(opts.glideFromFreq, opts.start);
    osc1.frequency.exponentialRampToValueAtTime(
      Math.max(20, opts.freq),
      opts.start + Math.min(dur * 0.6, opts.glideTime ?? 0.045)
    );
  } else {
    osc1.frequency.setValueAtTime(Math.max(20, opts.freq), opts.start);
  }
  if (opts.detune) {
    osc1.detune.setValueAtTime(opts.detune, opts.start);
  }

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  const baseCut = Math.max(60, opts.filterFreq);
  const peakCut = Math.max(baseCut, opts.filterPeakFreq ?? baseCut);
  if (peakCut > baseCut + 20) {
    filter.frequency.setValueAtTime(peakCut, opts.start);
    filter.frequency.exponentialRampToValueAtTime(
      baseCut,
      opts.start + Math.min(dur, Math.max(0.02, opts.filterDecay ?? dur * 0.65))
    );
  } else {
    filter.frequency.setValueAtTime(baseCut, opts.start);
  }
  if (opts.filterQ !== undefined) {
    filter.Q.setValueAtTime(Math.max(0.4, opts.filterQ), opts.start);
  }

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, opts.start);
  env.gain.linearRampToValueAtTime(peakGain, attackEnd);
  env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

  osc1.connect(filter);
  const extraNodes: AudioNode[] = [osc1, filter, env];

  if (opts.dualDetuneCents && opts.dualDetuneCents > 0) {
    const osc2 = ctx.createOscillator();
    osc2.type = opts.type;
    osc2.frequency.setValueAtTime(Math.max(20, opts.freq), opts.start);
    osc2.detune.setValueAtTime((opts.detune ?? 0) + opts.dualDetuneCents, opts.start);
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.75, opts.start);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    osc2.start(opts.start);
    osc2.stop(stopAt + 0.025);
    extraNodes.push(osc2, osc2Gain);
  }

  if (opts.subType && (opts.subMix ?? 0) > 0.01) {
    const subOsc = ctx.createOscillator();
    subOsc.type = opts.subType;
    subOsc.frequency.setValueAtTime(Math.max(20, opts.freq * 0.5), opts.start);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(opts.subMix ?? 0.35, opts.start);
    subOsc.connect(subGain);
    subGain.connect(filter);
    subOsc.start(opts.start);
    subOsc.stop(stopAt + 0.025);
    extraNodes.push(subOsc, subGain);
  }

  filter.connect(env);
  const routeNodes = attachSendsWithCleanup(
    ctx,
    env,
    rack,
    opts.start,
    opts.pan ?? 0,
    opts.reverb ?? 0,
    opts.delay ?? 0
  );
  extraNodes.push(...routeNodes);

  osc1.onended = () => {
    for (const node of extraNodes) {
      try {
        node.disconnect();
      } catch {}
    }
  };
  osc1.start(opts.start);
  osc1.stop(stopAt + 0.025);
}

interface ElectricPianoOpts {
  freq: number;
  start: number;
  duration: number;
  gain: number;
  tineMix?: number;
  warmthHz?: number;
  feltHammer?: boolean;
  noiseBuf?: AudioBuffer;
  pan?: number;
  reverb?: number;
  delay?: number;
}

function triggerElectricPiano(ctx: AudioContext, rack: TrackFxRack, opts: ElectricPianoOpts): void {
  const dur = Math.max(0.08, opts.duration);
  const stopAt = opts.start + dur;
  const peakGain = Math.max(0.0005, opts.gain);
  const tineAmt = opts.tineMix ?? 0.24;

  const bodyOsc = ctx.createOscillator();
  bodyOsc.type = 'sine';
  bodyOsc.frequency.setValueAtTime(opts.freq, opts.start);

  const tineOsc = ctx.createOscillator();
  tineOsc.type = 'triangle';
  tineOsc.frequency.setValueAtTime(opts.freq * 2, opts.start);

  const tineEnv = ctx.createGain();
  tineEnv.gain.setValueAtTime(0.0001, opts.start);
  tineEnv.gain.linearRampToValueAtTime(tineAmt, opts.start + 0.008);
  tineEnv.gain.exponentialRampToValueAtTime(0.0001, opts.start + Math.min(dur * 0.55, 0.32));

  const overOsc = ctx.createOscillator();
  overOsc.type = 'sine';
  overOsc.frequency.setValueAtTime(opts.freq * 3, opts.start);

  const overEnv = ctx.createGain();
  overEnv.gain.setValueAtTime(0.0001, opts.start);
  overEnv.gain.linearRampToValueAtTime(tineAmt * 0.28, opts.start + 0.005);
  overEnv.gain.exponentialRampToValueAtTime(0.0001, opts.start + Math.min(dur * 0.28, 0.14));

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(opts.warmthHz ?? 2100, opts.start);
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(380, (opts.warmthHz ?? 2100) * 0.42),
    stopAt
  );

  const mainEnv = ctx.createGain();
  mainEnv.gain.setValueAtTime(0.0001, opts.start);
  mainEnv.gain.linearRampToValueAtTime(peakGain, opts.start + 0.012);
  mainEnv.gain.exponentialRampToValueAtTime(Math.max(0.0001, peakGain * 0.38), opts.start + dur * 0.42);
  mainEnv.gain.exponentialRampToValueAtTime(0.0001, stopAt);

  bodyOsc.connect(filter);
  tineOsc.connect(tineEnv);
  tineEnv.connect(filter);
  overOsc.connect(overEnv);
  overEnv.connect(filter);
  filter.connect(mainEnv);

  const nodes: AudioNode[] = [bodyOsc, tineOsc, tineEnv, overOsc, overEnv, filter, mainEnv];

  if (opts.feltHammer && opts.noiseBuf) {
    const hSrc = ctx.createBufferSource();
    hSrc.buffer = opts.noiseBuf;
    const hFilter = ctx.createBiquadFilter();
    hFilter.type = 'bandpass';
    hFilter.frequency.setValueAtTime(920, opts.start);
    hFilter.Q.setValueAtTime(1.4, opts.start);
    const hGain = ctx.createGain();
    hGain.gain.setValueAtTime(peakGain * 0.22, opts.start);
    hGain.gain.exponentialRampToValueAtTime(0.0001, opts.start + 0.028);
    hSrc.connect(hFilter);
    hFilter.connect(hGain);
    hGain.connect(mainEnv);
    hSrc.start(opts.start);
    hSrc.stop(opts.start + 0.035);
    nodes.push(hSrc, hFilter, hGain);
  }

  const routeNodes = attachSendsWithCleanup(
    ctx,
    mainEnv,
    rack,
    opts.start,
    opts.pan ?? 0,
    opts.reverb ?? 0.35,
    opts.delay ?? 0.15
  );
  nodes.push(...routeNodes);

  bodyOsc.onended = () => {
    for (const n of nodes) {
      try {
        n.disconnect();
      } catch {}
    }
  };

  bodyOsc.start(opts.start);
  tineOsc.start(opts.start);
  overOsc.start(opts.start);
  bodyOsc.stop(stopAt + 0.02);
  tineOsc.stop(stopAt + 0.02);
  overOsc.stop(stopAt + 0.02);
}

interface FmBellOpts {
  freq: number;
  ratio?: number;
  modIndexHz?: number;
  modDecay?: number;
  start: number;
  duration: number;
  gain: number;
  pan?: number;
  reverb?: number;
  delay?: number;
}

function triggerFmBell(ctx: AudioContext, rack: TrackFxRack, opts: FmBellOpts): void {
  const dur = Math.max(0.05, opts.duration);
  const stopAt = opts.start + dur;
  const peakGain = Math.max(0.0005, opts.gain);
  const ratio = opts.ratio ?? 2.0;
  const modDepth = Math.max(1, opts.modIndexHz ?? opts.freq * 1.4);
  const modDecay = Math.min(dur * 0.85, Math.max(0.03, opts.modDecay ?? dur * 0.35));

  const mod = ctx.createOscillator();
  mod.type = 'sine';
  mod.frequency.setValueAtTime(opts.freq * ratio, opts.start);

  const modGain = ctx.createGain();
  modGain.gain.setValueAtTime(modDepth, opts.start);
  modGain.gain.exponentialRampToValueAtTime(0.0001, opts.start + modDecay);

  const carrier = ctx.createOscillator();
  carrier.type = 'sine';
  carrier.frequency.setValueAtTime(opts.freq, opts.start);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, opts.start);
  env.gain.linearRampToValueAtTime(peakGain, opts.start + 0.006);
  env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

  mod.connect(modGain);
  modGain.connect(carrier.frequency);
  carrier.connect(env);

  const routeNodes = attachSendsWithCleanup(
    ctx,
    env,
    rack,
    opts.start,
    opts.pan ?? 0,
    opts.reverb ?? 0.3,
    opts.delay ?? 0.25
  );
  const nodes: AudioNode[] = [mod, modGain, carrier, env, ...routeNodes];

  carrier.onended = () => {
    for (const n of nodes) {
      try {
        n.disconnect();
      } catch {}
    }
  };

  mod.start(opts.start);
  carrier.start(opts.start);
  mod.stop(stopAt + 0.02);
  carrier.stop(stopAt + 0.02);
}

interface KickOpts {
  startFreq?: number;
  endFreq?: number;
  pitchDecay?: number;
  duration?: number;
  gain: number;
  clickGain?: number;
  noiseBuf?: AudioBuffer;
}

function triggerKick(ctx: AudioContext, rack: TrackFxRack, start: number, opts: KickOpts): void {
  const dur = Math.max(0.14, opts.duration ?? 0.25);
  const stopAt = start + dur;

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(opts.startFreq ?? 124, start);
  osc.frequency.exponentialRampToValueAtTime(
    Math.max(28, opts.endFreq ?? 42),
    start + Math.min(dur * 0.7, opts.pitchDecay ?? 0.11)
  );

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0005, start);
  env.gain.linearRampToValueAtTime(Math.max(0.001, opts.gain), start + 0.006);
  env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

  osc.connect(env);
  env.connect(rack.dryBus);

  const nodes: AudioNode[] = [osc, env];

  if (opts.clickGain && opts.clickGain > 0.005 && opts.noiseBuf) {
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = opts.noiseBuf;
    const nFilter = ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.setValueAtTime(2200, start);
    nFilter.Q.setValueAtTime(1.2, start);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(opts.clickGain, start);
    nGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.014);
    nSrc.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(rack.dryBus);
    nSrc.start(start);
    nSrc.stop(start + 0.02);
    nodes.push(nSrc, nFilter, nGain);
  }

  osc.onended = () => {
    for (const n of nodes) {
      try {
        n.disconnect();
      } catch {}
    }
  };
  osc.start(start);
  osc.stop(stopAt + 0.02);
}

interface SnareRimOpts {
  bodyFreq: number;
  noiseFreq: number;
  q?: number;
  duration: number;
  gain: number;
  pan?: number;
  reverb?: number;
  delay?: number;
}

function triggerSnareRim(
  ctx: AudioContext,
  rack: TrackFxRack,
  noiseBuf: AudioBuffer,
  start: number,
  opts: SnareRimOpts
): void {
  const dur = Math.max(0.035, opts.duration);
  const stopAt = start + dur;
  const peak = Math.max(0.0005, opts.gain);

  const bodyOsc = ctx.createOscillator();
  bodyOsc.type = 'triangle';
  bodyOsc.frequency.setValueAtTime(opts.bodyFreq, start);
  bodyOsc.frequency.exponentialRampToValueAtTime(Math.max(60, opts.bodyFreq * 0.58), start + 0.045);

  const bodyEnv = ctx.createGain();
  bodyEnv.gain.setValueAtTime(0.0001, start);
  bodyEnv.gain.linearRampToValueAtTime(peak * 0.65, start + 0.003);
  bodyEnv.gain.exponentialRampToValueAtTime(0.0001, start + Math.min(dur, 0.075));

  const noiseSrc = ctx.createBufferSource();
  noiseSrc.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(opts.noiseFreq, start);
  filter.Q.setValueAtTime(opts.q ?? 1.2, start);

  const noiseEnv = ctx.createGain();
  noiseEnv.gain.setValueAtTime(0.0001, start);
  noiseEnv.gain.linearRampToValueAtTime(peak, start + 0.004);
  noiseEnv.gain.exponentialRampToValueAtTime(0.0001, stopAt);

  const mixOut = ctx.createGain();
  mixOut.gain.setValueAtTime(1.0, start);

  bodyOsc.connect(bodyEnv);
  bodyEnv.connect(mixOut);
  noiseSrc.connect(filter);
  filter.connect(noiseEnv);
  noiseEnv.connect(mixOut);

  const routeNodes = attachSendsWithCleanup(
    ctx,
    mixOut,
    rack,
    start,
    opts.pan ?? 0,
    opts.reverb ?? 0.22,
    opts.delay ?? 0
  );
  const nodes: AudioNode[] = [bodyOsc, bodyEnv, noiseSrc, filter, noiseEnv, mixOut, ...routeNodes];

  noiseSrc.onended = () => {
    for (const n of nodes) {
      try {
        n.disconnect();
      } catch {}
    }
  };
  bodyOsc.start(start);
  noiseSrc.start(start);
  bodyOsc.stop(stopAt + 0.02);
  noiseSrc.stop(stopAt + 0.02);
}

interface HatPercOpts {
  start: number;
  duration: number;
  filterType: BiquadFilterType;
  freq: number;
  q: number;
  gain: number;
  pan?: number;
  reverb?: number;
  delay?: number;
}

function triggerHatPerc(
  ctx: AudioContext,
  rack: TrackFxRack,
  noiseBuf: AudioBuffer,
  opts: HatPercOpts
): void {
  const dur = Math.max(0.015, opts.duration);
  const stopAt = opts.start + dur;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType;
  filter.frequency.setValueAtTime(opts.freq, opts.start);
  filter.Q.setValueAtTime(opts.q, opts.start);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, opts.start);
  env.gain.linearRampToValueAtTime(Math.max(0.0005, opts.gain), opts.start + 0.0035);
  env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

  src.connect(filter);
  filter.connect(env);

  const routeNodes = attachSendsWithCleanup(
    ctx,
    env,
    rack,
    opts.start,
    opts.pan ?? 0,
    opts.reverb ?? 0.12,
    opts.delay ?? 0
  );
  const nodes: AudioNode[] = [src, filter, env, ...routeNodes];

  src.onended = () => {
    for (const n of nodes) {
      try {
        n.disconnect();
      } catch {}
    }
  };
  src.start(opts.start);
  src.stop(stopAt + 0.02);
}

function triggerReverseSwell(
  ctx: AudioContext,
  rack: TrackFxRack,
  opts: {
    freq: number;
    start: number;
    duration: number;
    gain: number;
    filterFreq: number;
    pan?: number;
    reverb?: number;
    delay?: number;
  }
): void {
  const dur = Math.max(0.4, opts.duration);
  const peakTime = opts.start + dur * 0.86;
  const stopAt = opts.start + dur;

  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(opts.freq, opts.start);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(260, opts.start);
  filter.frequency.exponentialRampToValueAtTime(Math.max(400, opts.filterFreq), peakTime);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, opts.start);
  env.gain.exponentialRampToValueAtTime(Math.max(0.0008, opts.gain), peakTime);
  env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

  osc.connect(filter);
  filter.connect(env);

  const routeNodes = attachSendsWithCleanup(
    ctx,
    env,
    rack,
    opts.start,
    opts.pan ?? 0,
    opts.reverb ?? 0.65,
    opts.delay ?? 0.35
  );
  const nodes: AudioNode[] = [osc, filter, env, ...routeNodes];

  osc.onended = () => {
    for (const n of nodes) {
      try {
        n.disconnect();
      } catch {}
    }
  };
  osc.start(opts.start);
  osc.stop(stopAt + 0.02);
}

function normalizeBassMidi(midi: number): number {
  let m = midi;
  while (m >= 48) m -= 12;
  while (m < 36) m += 12;
  return m;
}

interface PluckedStringOpts {
  freq: number;
  start: number;
  duration: number;
  gain: number;
  brightnessHz?: number;
  decayRatio?: number;
  pickGain?: number;
  pan?: number;
  reverb?: number;
  delay?: number;
}

function triggerPluckedString(
  ctx: AudioContext,
  rack: TrackFxRack,
  noiseBuf: AudioBuffer,
  opts: PluckedStringOpts
): void {
  const dur = Math.max(0.06, opts.duration);
  const freq = Math.max(20, opts.freq);
  const peakGain = Math.max(0.0005, opts.gain);
  const stopAt = opts.start + dur;
  const settleEnd = opts.start + Math.min(0.024, dur * 0.25);

  const triOsc = ctx.createOscillator();
  triOsc.type = 'triangle';
  triOsc.frequency.setValueAtTime(freq, opts.start);
  triOsc.detune.setValueAtTime(10, opts.start);
  triOsc.detune.linearRampToValueAtTime(0, settleEnd);

  const sawOsc = ctx.createOscillator();
  sawOsc.type = 'sawtooth';
  sawOsc.frequency.setValueAtTime(freq, opts.start);
  sawOsc.detune.setValueAtTime(10, opts.start);
  sawOsc.detune.linearRampToValueAtTime(0, settleEnd);

  const sawGain = ctx.createGain();
  sawGain.gain.setValueAtTime(0.36, opts.start);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  const brightStart = Math.max(420, opts.brightnessHz ?? 2500);
  const brightEnd = Math.max(220, Math.min(brightStart, freq * 1.45));
  filter.frequency.setValueAtTime(brightStart, opts.start);
  filter.frequency.exponentialRampToValueAtTime(
    brightEnd,
    opts.start + Math.max(0.03, dur * (opts.decayRatio ?? 0.48))
  );
  filter.Q.setValueAtTime(1.5, opts.start);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, opts.start);
  env.gain.linearRampToValueAtTime(peakGain, opts.start + 0.0045);
  env.gain.exponentialRampToValueAtTime(
    Math.max(0.0001, peakGain * 0.28),
    opts.start + Math.max(0.015, dur * 0.36)
  );
  env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

  triOsc.connect(filter);
  sawOsc.connect(sawGain);
  sawGain.connect(filter);
  filter.connect(env);

  const nodes: AudioNode[] = [triOsc, sawOsc, sawGain, filter, env];

  const pickAmt = opts.pickGain ?? 0.16;
  if (pickAmt > 0.005) {
    const pSrc = ctx.createBufferSource();
    pSrc.buffer = noiseBuf;
    const pFilter = ctx.createBiquadFilter();
    pFilter.type = 'bandpass';
    pFilter.frequency.setValueAtTime(Math.min(4600, Math.max(1100, freq * 4.2)), opts.start);
    pFilter.Q.setValueAtTime(1.8, opts.start);
    const pGain = ctx.createGain();
    pGain.gain.setValueAtTime(Math.max(0.0001, peakGain * pickAmt), opts.start);
    pGain.gain.exponentialRampToValueAtTime(0.0001, opts.start + 0.015);
    pSrc.connect(pFilter);
    pFilter.connect(pGain);
    pGain.connect(filter);
    pSrc.start(opts.start);
    pSrc.stop(opts.start + 0.02);
    nodes.push(pSrc, pFilter, pGain);
  }

  const routeNodes = attachSendsWithCleanup(
    ctx,
    env,
    rack,
    opts.start,
    opts.pan ?? 0,
    opts.reverb ?? 0.38,
    opts.delay ?? 0.22
  );
  nodes.push(...routeNodes);

  triOsc.onended = () => {
    for (const n of nodes) {
      try {
        n.disconnect();
      } catch {}
    }
  };

  triOsc.start(opts.start);
  sawOsc.start(opts.start);
  triOsc.stop(stopAt + 0.02);
  sawOsc.stop(stopAt + 0.02);
}

interface FeltPianoOpts {
  freq: number;
  start: number;
  duration: number;
  gain: number;
  warmthHz?: number;
  hammerGain?: number;
  detuneCents?: number;
  pan?: number;
  reverb?: number;
  delay?: number;
}

function triggerFeltPiano(
  ctx: AudioContext,
  rack: TrackFxRack,
  noiseBuf: AudioBuffer,
  opts: FeltPianoOpts
): void {
  const dur = Math.max(0.08, opts.duration);
  const freq = Math.max(20, opts.freq);
  const peakGain = Math.max(0.0005, opts.gain);
  const stopAt = opts.start + dur;
  const detune = opts.detuneCents ?? 0;

  const bodyOsc = ctx.createOscillator();
  bodyOsc.type = 'sine';
  bodyOsc.frequency.setValueAtTime(freq, opts.start);
  if (detune) bodyOsc.detune.setValueAtTime(detune, opts.start);

  const unisonOsc = ctx.createOscillator();
  unisonOsc.type = 'triangle';
  unisonOsc.frequency.setValueAtTime(freq, opts.start);
  unisonOsc.detune.setValueAtTime(detune + 4, opts.start);
  const unisonGain = ctx.createGain();
  unisonGain.gain.setValueAtTime(0.26, opts.start);

  const overOsc = ctx.createOscillator();
  overOsc.type = 'sine';
  overOsc.frequency.setValueAtTime(freq * 2, opts.start);
  if (detune) overOsc.detune.setValueAtTime(detune, opts.start);
  const overEnv = ctx.createGain();
  overEnv.gain.setValueAtTime(0.0001, opts.start);
  overEnv.gain.linearRampToValueAtTime(0.18, opts.start + 0.008);
  overEnv.gain.exponentialRampToValueAtTime(0.0001, opts.start + Math.max(0.03, Math.min(dur * 0.5, 0.36)));

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  const warmStart = Math.max(420, opts.warmthHz ?? 1380);
  filter.frequency.setValueAtTime(warmStart, opts.start);
  filter.frequency.exponentialRampToValueAtTime(Math.max(280, warmStart * 0.38), stopAt);
  filter.Q.setValueAtTime(0.7, opts.start);

  const mainEnv = ctx.createGain();
  mainEnv.gain.setValueAtTime(0.0001, opts.start);
  mainEnv.gain.linearRampToValueAtTime(peakGain, opts.start + 0.014);
  mainEnv.gain.exponentialRampToValueAtTime(
    Math.max(0.0001, peakGain * 0.34),
    opts.start + Math.max(0.03, dur * 0.38)
  );
  mainEnv.gain.exponentialRampToValueAtTime(0.0001, stopAt);

  bodyOsc.connect(filter);
  unisonOsc.connect(unisonGain);
  unisonGain.connect(filter);
  overOsc.connect(overEnv);
  overEnv.connect(filter);
  filter.connect(mainEnv);

  const nodes: AudioNode[] = [bodyOsc, unisonOsc, unisonGain, overOsc, overEnv, filter, mainEnv];

  const hAmt = opts.hammerGain ?? 0.24;
  if (hAmt > 0.005) {
    // Soft wool-felt thump
    const feltSrc = ctx.createBufferSource();
    feltSrc.buffer = noiseBuf;
    const feltBp = ctx.createBiquadFilter();
    feltBp.type = 'bandpass';
    feltBp.frequency.setValueAtTime(580, opts.start);
    feltBp.Q.setValueAtTime(1.2, opts.start);
    const feltGain = ctx.createGain();
    feltGain.gain.setValueAtTime(Math.max(0.0001, peakGain * hAmt), opts.start);
    feltGain.gain.exponentialRampToValueAtTime(0.0001, opts.start + 0.034);
    feltSrc.connect(feltBp);
    feltBp.connect(feltGain);
    feltGain.connect(mainEnv);
    feltSrc.start(opts.start);
    feltSrc.stop(opts.start + 0.04);
    nodes.push(feltSrc, feltBp, feltGain);

    // Subtle wooden key-bed knock
    const keySrc = ctx.createBufferSource();
    keySrc.buffer = noiseBuf;
    const keyBp = ctx.createBiquadFilter();
    keyBp.type = 'bandpass';
    keyBp.frequency.setValueAtTime(1450, opts.start);
    keyBp.Q.setValueAtTime(1.6, opts.start);
    const keyGain = ctx.createGain();
    keyGain.gain.setValueAtTime(Math.max(0.0001, peakGain * hAmt * 0.48), opts.start);
    keyGain.gain.exponentialRampToValueAtTime(0.0001, opts.start + 0.018);
    keySrc.connect(keyBp);
    keyBp.connect(keyGain);
    keyGain.connect(mainEnv);
    keySrc.start(opts.start);
    keySrc.stop(opts.start + 0.024);
    nodes.push(keySrc, keyBp, keyGain);
  }

  const routeNodes = attachSendsWithCleanup(
    ctx,
    mainEnv,
    rack,
    opts.start,
    opts.pan ?? 0,
    opts.reverb ?? 0.62,
    opts.delay ?? 0.18
  );
  nodes.push(...routeNodes);

  bodyOsc.onended = () => {
    for (const n of nodes) {
      try {
        n.disconnect();
      } catch {}
    }
  };

  bodyOsc.start(opts.start);
  unisonOsc.start(opts.start);
  overOsc.start(opts.start);
  bodyOsc.stop(stopAt + 0.02);
  unisonOsc.stop(stopAt + 0.02);
  overOsc.stop(stopAt + 0.02);
}

interface WarmOrganOpts {
  freq: number;
  start: number;
  duration: number;
  gain: number;
  brightnessHz?: number;
  clickMix?: number;
  pan?: number;
  reverb?: number;
  delay?: number;
}

function triggerWarmOrgan(ctx: AudioContext, rack: TrackFxRack, opts: WarmOrganOpts): void {
  const dur = Math.max(0.08, opts.duration);
  const freq = Math.max(20, opts.freq);
  const peakGain = Math.max(0.0005, opts.gain);
  const stopAt = opts.start + dur;
  const atkEnd = opts.start + Math.min(0.018, dur * 0.25);
  const holdEnd = Math.max(atkEnd + 0.01, opts.start + dur * 0.82);

  const osc1 = ctx.createOscillator();
  osc1.type = 'sine';
  osc1.frequency.setValueAtTime(freq, opts.start);

  const osc2 = ctx.createOscillator();
  osc2.type = 'sine';
  osc2.frequency.setValueAtTime(freq * 2, opts.start);
  const g2 = ctx.createGain();
  g2.gain.setValueAtTime(0.38, opts.start);

  const osc3 = ctx.createOscillator();
  osc3.type = 'sine';
  osc3.frequency.setValueAtTime(freq * 3, opts.start);
  osc3.detune.setValueAtTime(3, opts.start);
  const g3 = ctx.createGain();
  g3.gain.setValueAtTime(0.14 + (opts.clickMix ?? 0) * 0.1, opts.start);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(Math.max(360, opts.brightnessHz ?? 1650), opts.start);
  filter.Q.setValueAtTime(0.7, opts.start);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, opts.start);
  env.gain.linearRampToValueAtTime(peakGain, atkEnd);
  env.gain.linearRampToValueAtTime(peakGain * 0.88, holdEnd);
  env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

  osc1.connect(filter);
  osc2.connect(g2);
  g2.connect(filter);
  osc3.connect(g3);
  g3.connect(filter);
  filter.connect(env);

  const routeNodes = attachSendsWithCleanup(
    ctx,
    env,
    rack,
    opts.start,
    opts.pan ?? 0,
    opts.reverb ?? 0.44,
    opts.delay ?? 0.18
  );
  const nodes: AudioNode[] = [osc1, osc2, g2, osc3, g3, filter, env, ...routeNodes];

  osc1.onended = () => {
    for (const n of nodes) {
      try {
        n.disconnect();
      } catch {}
    }
  };

  osc1.start(opts.start);
  osc2.start(opts.start);
  osc3.start(opts.start);
  osc1.stop(stopAt + 0.02);
  osc2.stop(stopAt + 0.02);
  osc3.stop(stopAt + 0.02);
}

interface TonalPercOpts {
  startFreq: number;
  endFreq: number;
  pitchDecay?: number;
  duration: number;
  gain: number;
  overtoneRatio?: number;
  overtoneMix?: number;
  clickGain?: number;
  pan?: number;
  reverb?: number;
  delay?: number;
}

function triggerTonalPerc(
  ctx: AudioContext,
  rack: TrackFxRack,
  noiseBuf: AudioBuffer,
  start: number,
  opts: TonalPercOpts
): void {
  const dur = Math.max(0.03, opts.duration);
  const stopAt = start + dur;
  const peakGain = Math.max(0.0005, opts.gain);
  const fStart = Math.max(30, opts.startFreq);
  const fEnd = Math.max(25, opts.endFreq);
  const pDecay = Math.max(0.012, Math.min(dur * 0.85, opts.pitchDecay ?? dur * 0.45));

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(fStart, start);
  osc.frequency.exponentialRampToValueAtTime(fEnd, start + pDecay);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(peakGain, start + 0.003);
  env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

  const mixOut = ctx.createGain();
  mixOut.gain.setValueAtTime(1.0, start);

  osc.connect(env);
  env.connect(mixOut);

  const nodes: AudioNode[] = [osc, env, mixOut];

  if (opts.overtoneRatio && (opts.overtoneMix ?? 0) > 0.01) {
    const ovOsc = ctx.createOscillator();
    ovOsc.type = 'triangle';
    ovOsc.frequency.setValueAtTime(Math.max(30, fStart * opts.overtoneRatio), start);
    ovOsc.frequency.exponentialRampToValueAtTime(Math.max(25, fEnd * opts.overtoneRatio), start + pDecay);
    const ovEnv = ctx.createGain();
    ovEnv.gain.setValueAtTime(0.0001, start);
    ovEnv.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain * (opts.overtoneMix ?? 0.3)), start + 0.0025);
    ovEnv.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(0.02, dur * 0.55));
    ovOsc.connect(ovEnv);
    ovEnv.connect(mixOut);
    ovOsc.start(start);
    ovOsc.stop(stopAt + 0.02);
    nodes.push(ovOsc, ovEnv);
  }

  if (opts.clickGain && opts.clickGain > 0.005) {
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = noiseBuf;
    const nFilter = ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.setValueAtTime(2400, start);
    nFilter.Q.setValueAtTime(1.5, start);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(Math.max(0.0001, opts.clickGain), start);
    nGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.012);
    nSrc.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(mixOut);
    nSrc.start(start);
    nSrc.stop(start + 0.018);
    nodes.push(nSrc, nFilter, nGain);
  }

  const routeNodes = attachSendsWithCleanup(
    ctx,
    mixOut,
    rack,
    start,
    opts.pan ?? 0,
    opts.reverb ?? 0.24,
    opts.delay ?? 0.1
  );
  nodes.push(...routeNodes);

  osc.onended = () => {
    for (const n of nodes) {
      try {
        n.disconnect();
      } catch {}
    }
  };
  osc.start(start);
  osc.stop(stopAt + 0.02);
}

// ============================================================================
// Track 01 · TAPE 07 · DRIFT (84 BPM · A Minor Lo-Fi Analog Ambient)
// ============================================================================

const TAPE07_CHORDS_A: readonly number[][] = [
  [57, 60, 64, 67, 71], // Am9
  [53, 57, 60, 64, 67], // Fmaj9
  [55, 59, 62, 64, 69], // G6/9
  [52, 55, 59, 62, 66], // Em9
];

const TAPE07_CHORDS_B: readonly number[][] = [
  [50, 53, 57, 60, 64], // Dm9
  [55, 59, 64, 65, 69], // G13
  [48, 55, 59, 62, 64], // Cmaj9
  [53, 57, 60, 64, 69], // Fmaj7(13)
  [50, 53, 57, 60, 64], // Dm9
  [47, 53, 57, 60, 62], // Bm7b5(11)
  [52, 57, 59, 62, 64], // E7sus4
  [52, 56, 59, 62, 67], // E7#9
];

const TAPE07_BELL_MOTIF_A: ReadonlyArray<number | null> = [
  76, null, null, 72, null, null, 74, null, null, 79, null, 76, null, 74, null, 72,
];

const TAPE07_BELL_MOTIF_B: ReadonlyArray<number | null> = [
  79, null, 76, null, 81, null, 79, null, 76, null, 74, null, 72, null, 76, null,
];

function scheduleTape07Step(
  ctx: AudioContext,
  rack: TrackFxRack,
  noiseBuf: AudioBuffer,
  step: number,
  t: number,
  stepDur: number
): void {
  const bar = Math.floor(step / 16);
  const s = step % 16;
  const cycleBar = bar % 32;
  const section = Math.floor(cycleBar / 8); // 0: Intro/A1, 1: A2, 2: B, 3: Breakdown->Return
  const isBreakdown = section === 3 && cycleBar < 28;
  const isIntro = section === 0 && cycleBar < 2;
  const swing = s % 2 === 1 ? stepDur * 0.08 : 0;
  const ts = t + swing;

  const chord =
    section === 2
      ? TAPE07_CHORDS_B[cycleBar % 8] ?? TAPE07_CHORDS_A[0]
      : TAPE07_CHORDS_A[cycleBar % 4] ?? TAPE07_CHORDS_A[0];

  // Warm analog chord pad + strummed EP voicing on beat 1
  if (s === 0) {
    const padDur = stepDur * 15.6;
    chord.forEach((midi, idx) => {
      const drift = (hashStep(101 + idx, bar) - 0.5) * 9;
      triggerWarmVoice(ctx, rack, {
        type: idx % 2 === 0 ? 'triangle' : 'sine',
        freq: midiToFreq(midi),
        detune: (idx - 2) * 5 + drift,
        dualDetuneCents: idx < 2 ? 7 : 0,
        start: t + idx * 0.015,
        attack: 0.16,
        duration: padDur,
        gain: 0.056,
        filterFreq: isBreakdown ? 620 : 880,
        pan: (idx - 2) * 0.16,
        reverb: 0.52,
        delay: 0.18,
      });

      if (!isIntro && idx >= 1) {
        triggerElectricPiano(ctx, rack, {
          freq: midiToFreq(midi),
          start: t + idx * 0.018,
          duration: stepDur * 9.5,
          gain: 0.042,
          tineMix: 0.18,
          warmthHz: 1550,
          pan: (idx - 2.5) * 0.18,
          reverb: 0.42,
          delay: 0.22,
        });
      }
    });
  }

  // Soft EP chord ghost comping in A2 & B
  if ((section === 1 || section === 2) && s === 10 && hashStep(103, bar) > 0.28) {
    [chord[1], chord[2], chord[4]].forEach((midi, idx) => {
      if (midi === undefined) return;
      triggerElectricPiano(ctx, rack, {
        freq: midiToFreq(midi),
        start: ts + idx * 0.012,
        duration: stepDur * 4.5,
        gain: 0.036,
        tineMix: 0.22,
        warmthHz: 1700,
        pan: 0.25,
        reverb: 0.48,
        delay: 0.34,
      });
    });
  }

  // Deep Sub & Fifth Bassline
  if (!isBreakdown) {
    const rootMidi = (chord[0] ?? 57) - 24;
    if (s === 0 || s === 10) {
      const bassMidi = s === 10 && cycleBar % 2 === 1 ? rootMidi + 7 : rootMidi;
      triggerWarmVoice(ctx, rack, {
        type: 'sine',
        subType: 'triangle',
        subMix: 0.22,
        freq: midiToFreq(bassMidi),
        start: ts,
        attack: 0.022,
        duration: stepDur * (s === 0 ? 7.5 : 4.2),
        gain: s === 0 ? 0.22 : 0.15,
        filterFreq: 310,
        reverb: 0.04,
      });
    } else if (s === 14 && (section === 1 || section === 2)) {
      triggerWarmVoice(ctx, rack, {
        type: 'sine',
        freq: midiToFreq(rootMidi + 12),
        start: ts,
        attack: 0.016,
        duration: stepDur * 2.1,
        gain: 0.11,
        filterFreq: 380,
      });
    }
  }

  // Polyphonic Bell / Kalimba Counter-Melody
  if (!isIntro) {
    const motif = section === 2 ? TAPE07_BELL_MOTIF_B : TAPE07_BELL_MOTIF_A;
    const bellMidi = motif[s];
    if (bellMidi !== null && bellMidi !== undefined) {
      const octaveOffset = isBreakdown ? 12 : 0;
      const panShift = ((s % 8) - 3.5) * 0.12;
      triggerFmBell(ctx, rack, {
        freq: midiToFreq(bellMidi + octaveOffset),
        ratio: 2.0,
        modIndexHz: midiToFreq(bellMidi) * 0.9,
        modDecay: stepDur * 1.4,
        start: ts,
        duration: stepDur * (isBreakdown ? 4.4 : 3.0),
        gain: isBreakdown ? 0.075 : 0.068,
        pan: panShift,
        reverb: 0.56,
        delay: 0.45,
      });
    }
  }

  // Dusty Analog Drums & Tape Air
  if (!isBreakdown && !isIntro) {
    if (s === 0 || s === 10 || (cycleBar % 4 === 3 && s === 7)) {
      triggerKick(ctx, rack, ts, {
        startFreq: 108,
        endFreq: 42,
        pitchDecay: 0.1,
        duration: 0.24,
        gain: s === 0 ? 0.24 : 0.16,
        clickGain: 0.02,
        noiseBuf,
      });
    }

    if (s === 4 || s === 12 || (cycleBar % 8 === 7 && (s === 14 || s === 15))) {
      const isFill = s >= 14;
      triggerSnareRim(ctx, rack, noiseBuf, ts, {
        bodyFreq: isFill ? 210 : 185,
        noiseFreq: 2600,
        q: 1.15,
        duration: isFill ? 0.065 : 0.11,
        gain: isFill ? 0.055 : 0.085,
        pan: -0.08,
        reverb: 0.34,
        delay: isFill ? 0.25 : 0.08,
      });
    }
  }

  // Soft brushed tape shaker + subtle vinyl crackle
  if (s % 2 === 0 || (s % 4 === 3 && hashStep(109, step) > 0.45)) {
    const accent = s % 4 === 2 ? 0.048 : 0.025;
    triggerHatPerc(ctx, rack, noiseBuf, {
      start: ts,
      duration: 0.042,
      filterType: 'bandpass',
      freq: 3800 + (s % 4) * 350,
      q: 1.4,
      gain: isBreakdown ? accent * 0.55 : accent,
      pan: 0.18,
      reverb: 0.2,
    });
  }

  if (hashStep(113, step) > 0.72) {
    triggerHatPerc(ctx, rack, noiseBuf, {
      start: ts + stepDur * 0.25,
      duration: 0.016,
      filterType: 'highpass',
      freq: 6200,
      q: 1.8,
      gain: 0.018,
      pan: -0.35,
      reverb: 0.12,
    });
  }
}

// ============================================================================
// Track 02 · NORDIC GLASS (96 BPM · D Dorian / G Major Crystal Arp)
// ============================================================================

const NORDIC_CHORDS_A: readonly number[][] = [
  [62, 69, 72, 76], // Dadd9 / Dm9 feel
  [60, 67, 71, 78], // Cmaj7#11
  [57, 64, 67, 72, 74], // Am11
  [55, 62, 67, 71, 76], // G6/9
];

const NORDIC_CHORDS_B: readonly number[][] = [
  [59, 66, 69, 74, 76], // Bm11
  [55, 62, 66, 69, 74], // Gmaj9
  [52, 59, 64, 67, 74], // Em11
  [57, 62, 64, 69, 76], // A7sus4
];

const NORDIC_ARP_STEPS = [0, 2, 4, 3, 5, 4, 2, 7, 1, 3, 5, 4, 6, 4, 3, 2] as const;
const NORDIC_SCALE_DORIAN = [62, 64, 65, 69, 72, 74, 76, 79] as const;
const NORDIC_SCALE_BRIGHT = [62, 66, 69, 71, 74, 78, 81, 83] as const;
const NORDIC_LEAD_B: ReadonlyArray<number | null> = [
  83, null, null, 81, null, 79, null, null, 78, null, 74, null, 76, null, null, null,
];

function scheduleNordicStep(
  ctx: AudioContext,
  rack: TrackFxRack,
  noiseBuf: AudioBuffer,
  step: number,
  t: number,
  stepDur: number
): void {
  const bar = Math.floor(step / 16);
  const s = step % 16;
  const cycleBar = bar % 32;
  const section = Math.floor(cycleBar / 8); // 0: Intro/A1, 1: A2, 2: B, 3: Sparse Breakdown->Return
  const isBreakdown = section === 3 && cycleBar < 28;
  const isIntro = section === 0 && cycleBar < 2;

  const chord =
    section === 2
      ? NORDIC_CHORDS_B[cycleBar % 4] ?? NORDIC_CHORDS_A[0]
      : NORDIC_CHORDS_A[cycleBar % 4] ?? NORDIC_CHORDS_A[0];

  // Ethereal Nordic String Pad Swell on bar downbeat
  if (s === 0 && (cycleBar % 2 === 0 || section === 2)) {
    chord.forEach((midi, idx) => {
      triggerWarmVoice(ctx, rack, {
        type: 'triangle',
        freq: midiToFreq(midi),
        dualDetuneCents: 9,
        detune: (idx - 1.5) * 4,
        start: t,
        attack: 0.28,
        duration: stepDur * 28,
        gain: isBreakdown ? 0.044 : 0.036,
        filterFreq: section === 2 ? 1550 : 1120,
        pan: (idx - 1.5) * 0.22,
        reverb: 0.72,
        delay: 0.14,
      });
    });
  }

  // FM Glass Marimba Arpeggio
  const arpPlay =
    s % 2 === 0 || s === 11 || (section >= 1 && !isBreakdown && s === 7) || (section === 2 && s === 15);
  if (arpPlay) {
    const scale = section === 2 ? NORDIC_SCALE_BRIGHT : NORDIC_SCALE_DORIAN;
    const deg = NORDIC_ARP_STEPS[(s + (cycleBar % 2) * 4) % NORDIC_ARP_STEPS.length] ?? 0;
    const baseMidi = scale[deg] ?? 69;
    const finalMidi = section === 2 && s % 8 === 6 ? baseMidi + 12 : baseMidi;
    const panSweep = Math.sin((step * 0.35)) * 0.45;

    triggerFmBell(ctx, rack, {
      freq: midiToFreq(finalMidi),
      ratio: 3.0,
      modIndexHz: midiToFreq(finalMidi) * (section === 2 ? 1.85 : 1.25),
      modDecay: stepDur * 1.15,
      start: t,
      duration: stepDur * (isBreakdown ? 4.0 : 2.5),
      gain: isBreakdown ? 0.08 : 0.095,
      pan: panSweep,
      reverb: 0.5,
      delay: 0.38,
    });
  }

  // Singing High Lead Melody in Section 2 & Echoes in Section 3
  if (section === 2 || (section === 3 && cycleBar >= 28)) {
    const leadMidi = NORDIC_LEAD_B[s];
    if (leadMidi !== null && leadMidi !== undefined) {
      triggerWarmVoice(ctx, rack, {
        type: 'sine',
        freq: midiToFreq(leadMidi),
        glideFromFreq: midiToFreq(leadMidi - 2),
        glideTime: 0.035,
        start: t,
        attack: 0.025,
        duration: stepDur * 5.2,
        gain: 0.072,
        filterFreq: 3200,
        pan: -0.18,
        reverb: 0.68,
        delay: 0.42,
      });
    }
  }

  // Polyrhythmic 6-step upper fifth harmonic chime
  if (!isIntro && step % 6 === 0) {
    const chimeMidi = (chord[2] ?? 69) + 19; // octave + fifth shimmer
    triggerFmBell(ctx, rack, {
      freq: midiToFreq(chimeMidi),
      ratio: 2.0,
      modIndexHz: midiToFreq(chimeMidi) * 0.45,
      modDecay: stepDur * 0.9,
      start: t,
      duration: stepDur * 3.4,
      gain: 0.034,
      pan: step % 12 === 0 ? 0.48 : -0.48,
      reverb: 0.78,
      delay: 0.48,
    });
  }

  // Melodic Triangle + Sub Bass
  if (!isBreakdown) {
    const rootMidi = (chord[0] ?? 62) - 24;
    if (s === 0 || s === 8) {
      triggerWarmVoice(ctx, rack, {
        type: 'triangle',
        subType: 'sine',
        subMix: 0.48,
        freq: midiToFreq(s === 8 && section >= 1 ? rootMidi + 7 : rootMidi),
        start: t,
        attack: 0.018,
        duration: stepDur * 6.8,
        gain: 0.16,
        filterFreq: 460,
      });
    } else if (s === 14 && section >= 1) {
      triggerWarmVoice(ctx, rack, {
        type: 'triangle',
        freq: midiToFreq(rootMidi + 12),
        start: t,
        attack: 0.012,
        duration: stepDur * 1.8,
        gain: 0.1,
        filterFreq: 540,
      });
    }
  }

  // Crisp Glass Clicks & Soft Mechanical Pulse
  if (!isBreakdown && !isIntro && (s === 0 || s === 10)) {
    triggerKick(ctx, rack, t, {
      startFreq: 96,
      endFreq: 44,
      pitchDecay: 0.08,
      duration: 0.18,
      gain: s === 0 ? 0.16 : 0.1,
      clickGain: 0.025,
      noiseBuf,
    });
  }

  if (s % 4 === 0 || (section >= 1 && s % 4 === 2)) {
    const isAccent = s % 4 === 0;
    triggerHatPerc(ctx, rack, noiseBuf, {
      start: t,
      duration: isAccent ? 0.03 : 0.018,
      filterType: 'highpass',
      freq: isAccent ? 4800 : 6400,
      q: 1.3,
      gain: isAccent ? 0.036 : 0.018,
      pan: isAccent ? -0.22 : 0.26,
      reverb: 0.25,
    });
  }
}

// ============================================================================
// Track 03 · 907X SHUTTER (108 BPM · G Minor Berlin Deep Dub Techno)
// ============================================================================

const DUB_CHORDS: readonly number[][] = [
  [55, 58, 62, 65, 69], // Gm9
  [53, 56, 60, 63, 67], // Fm9
  [51, 55, 58, 62, 65], // Ebmaj9
  [50, 55, 57, 60, 65], // D7sus4
];

const DUB_BASS_PATTERN: ReadonlyArray<number | null> = [
  null, null, 0, null, null, null, 0, 7, null, null, 3, null, null, 0, null, 5,
];

function schedulePulse907Step(
  ctx: AudioContext,
  rack: TrackFxRack,
  noiseBuf: AudioBuffer,
  step: number,
  t: number,
  stepDur: number
): void {
  const bar = Math.floor(step / 16);
  const s = step % 16;
  const cycleBar = bar % 32;
  const section = Math.floor(cycleBar / 8); // 0: Build, 1: Full Drive, 2: Atmospheric Peak, 3: 2-bar Dub Drop -> Return
  const isDubDrop = section === 3 && cycleBar < 26;
  const isIntro = section === 0 && cycleBar < 2;

  const chord = DUB_CHORDS[Math.floor(cycleBar / 2) % DUB_CHORDS.length] ?? DUB_CHORDS[0];
  const rootMidi = (chord[0] ?? 55) - 12;

  // 4-on-the-floor deep punchy kick (drops out for 2-bar dub tension in section 3)
  if (!isDubDrop && s % 4 === 0) {
    triggerKick(ctx, rack, t, {
      startFreq: 128,
      endFreq: 40,
      pitchDecay: 0.095,
      duration: 0.25,
      gain: 0.27,
      clickGain: 0.045,
      noiseBuf,
    });
  }

  // Rolling syncopated sub-bass avoiding beat 1 for natural pumping
  if (!isDubDrop) {
    const bassOffset = DUB_BASS_PATTERN[s];
    if (bassOffset !== null && bassOffset !== undefined) {
      triggerWarmVoice(ctx, rack, {
        type: 'triangle',
        subType: 'sine',
        subMix: 0.65,
        freq: midiToFreq(rootMidi + bassOffset - 12),
        start: t,
        attack: 0.008,
        duration: stepDur * 1.9,
        gain: 0.17,
        filterFreq: 280,
        filterPeakFreq: 520,
        filterQ: 2.0,
        filterDecay: stepDur * 1.2,
      });
    }
  }

  // Resonant Lowpass-Swept Dub Techno Chord Stabs into Stereo Ping-Pong Delay
  const stabTrigger = s === 2 || s === 10 || (section >= 1 && cycleBar % 2 === 1 && s === 14);
  if (stabTrigger) {
    // Slowly modulate filter cutoff across bars for classic Berlin dub evolution
    const cutoffSweep = 640 + ((cycleBar % 8) / 7) * 920 + (section === 2 ? 360 : 0);
    const stabNotes = [chord[0], chord[1], chord[2], chord[3]].filter(
      (n): n is number => n !== undefined
    );
    stabNotes.forEach((midi, idx) => {
      triggerWarmVoice(ctx, rack, {
        type: 'sawtooth',
        freq: midiToFreq(midi),
        detune: (idx - 1.5) * 7,
        dualDetuneCents: 6,
        start: t,
        attack: 0.008,
        duration: stepDur * 2.1,
        gain: 0.048,
        filterFreq: 320,
        filterPeakFreq: cutoffSweep,
        filterQ: 3.6,
        filterDecay: stepDur * 1.7,
        pan: (idx - 1.5) * 0.18,
        reverb: 0.45,
        delay: 0.72,
      });
    });
  }

  // Dark Atmospheric Minor9 Pad in Section 2 & Dub Drop
  if ((section === 2 || isDubDrop) && s === 0 && cycleBar % 2 === 0) {
    chord.slice(0, 4).forEach((midi, idx) => {
      triggerWarmVoice(ctx, rack, {
        type: 'sawtooth',
        freq: midiToFreq(midi),
        dualDetuneCents: 11,
        start: t,
        attack: 0.35,
        duration: stepDur * 29,
        gain: 0.028,
        filterFreq: 680,
        pan: (idx - 1.5) * 0.25,
        reverb: 0.62,
      });
    });
  }

  // Crisp Mechanical Shutter Snare / Rim + Occasional Delay Throw
  if (!isIntro) {
    if (s === 4 || s === 12) {
      const isThrow = cycleBar % 4 === 3 && s === 12;
      triggerSnareRim(ctx, rack, noiseBuf, t, {
        bodyFreq: 225,
        noiseFreq: 1950,
        q: 1.25,
        duration: 0.09,
        gain: isDubDrop ? 0.075 : 0.115,
        pan: 0.06,
        reverb: 0.32,
        delay: isThrow ? 0.58 : 0.08,
      });
    } else if (cycleBar === 25 && s >= 12) {
      // Pre-drop mechanical shutter ratchet fill
      triggerSnareRim(ctx, rack, noiseBuf, t, {
        bodyFreq: 260 + (s - 12) * 35,
        noiseFreq: 2800,
        q: 1.8,
        duration: 0.045,
        gain: 0.075,
        reverb: 0.28,
        delay: 0.35,
      });
    }
  }

  // Offbeat Open Hat + 16th Metallic Micro-Ticks
  if (s % 4 === 2 && !isIntro) {
    triggerHatPerc(ctx, rack, noiseBuf, {
      start: t,
      duration: 0.085,
      filterType: 'highpass',
      freq: 5600,
      q: 1.4,
      gain: 0.062,
      pan: -0.24,
      reverb: 0.22,
      delay: 0.14,
    });
  } else if (s % 2 === 1) {
    triggerHatPerc(ctx, rack, noiseBuf, {
      start: t,
      duration: 0.022,
      filterType: 'highpass',
      freq: 7200,
      q: 1.5,
      gain: s % 4 === 3 ? 0.036 : 0.022,
      pan: 0.28,
      reverb: 0.1,
    });
  }
}

// ============================================================================
// Track 04 · NIGHT LAB · 04 (76 BPM · C Major / A Minor Midnight Jazz-Hop Rhodes)
// ============================================================================

const NIGHTLAB_CHORDS: readonly number[][] = [
  [60, 64, 67, 71, 74], // Cmaj9
  [57, 65, 67, 72, 76], // A7b13-ish lush voicing
  [62, 65, 69, 72, 76], // Dm9
  [55, 65, 69, 71, 76], // G13
  [64, 67, 71, 74, 79], // Em9
  [57, 60, 64, 67, 74], // Am11
  [53, 60, 64, 69, 72], // Fmaj9
  [53, 60, 63, 68, 72], // Fm9 (classic neo-soul turnaround)
];

const NIGHTLAB_SOLO_NOTES: ReadonlyArray<number | null> = [
  79, null, 76, null, null, 74, 72, null, 74, null, null, 76, null, 79, 83, null,
];

function scheduleNightLabStep(
  ctx: AudioContext,
  rack: TrackFxRack,
  noiseBuf: AudioBuffer,
  step: number,
  t: number,
  stepDur: number
): void {
  const bar = Math.floor(step / 16);
  const s = step % 16;
  const cycleBar = bar % 32;
  const section = Math.floor(cycleBar / 8); // 0: Intro/A1, 1: A2, 2: Solo/B, 3: Intimate Breakdown->Return
  const isBreakdown = section === 3 && cycleBar < 28;
  const isIntro = section === 0 && cycleBar < 2;

  const swing = s % 2 === 1 ? stepDur * 0.14 : 0;
  const ts = t + swing;

  const chordIdx = cycleBar % NIGHTLAB_CHORDS.length;
  const chord = NIGHTLAB_CHORDS[chordIdx] ?? NIGHTLAB_CHORDS[0];
  const nextChord = NIGHTLAB_CHORDS[(chordIdx + 1) % NIGHTLAB_CHORDS.length] ?? chord;

  // Lush Strummed Midnight Rhodes Electric Piano
  if (s === 0) {
    chord.forEach((midi, idx) => {
      triggerElectricPiano(ctx, rack, {
        freq: midiToFreq(midi),
        start: t + idx * 0.022,
        duration: stepDur * 13.8,
        gain: 0.068,
        tineMix: 0.28,
        warmthHz: 1950,
        feltHammer: idx === 0,
        noiseBuf,
        pan: (idx - 2) * 0.16,
        reverb: 0.4,
        delay: 0.16,
      });
    });
  } else if (s === 14 && (cycleBar % 2 === 1 || section >= 1)) {
    // Syncopated chord anticipation into next bar
    nextChord.slice(1, 4).forEach((midi, idx) => {
      triggerElectricPiano(ctx, rack, {
        freq: midiToFreq(midi),
        start: ts + idx * 0.015,
        duration: stepDur * 3.0,
        gain: 0.044,
        tineMix: 0.25,
        warmthHz: 1750,
        pan: 0.22,
        reverb: 0.42,
        delay: 0.22,
      });
    });
  }

  // Walking Upright-Style Sine Bass
  const rootMidi = (chord[0] ?? 60) - 24;
  const nextRootMidi = (nextChord[0] ?? 60) - 24;
  if (s === 0) {
    triggerWarmVoice(ctx, rack, {
      type: 'sine',
      subType: 'triangle',
      subMix: 0.16,
      freq: midiToFreq(rootMidi),
      start: t,
      attack: 0.02,
      duration: stepDur * 7.8,
      gain: 0.22,
      filterFreq: 340,
      reverb: 0.06,
    });
  } else if (s === 8) {
    triggerWarmVoice(ctx, rack, {
      type: 'sine',
      freq: midiToFreq(rootMidi + 7),
      start: t,
      attack: 0.018,
      duration: stepDur * 5.2,
      gain: 0.17,
      filterFreq: 360,
    });
  } else if (s === 14 && !isBreakdown) {
    // Approach note one semitone/step toward next root
    const approach = nextRootMidi > rootMidi ? nextRootMidi - 1 : nextRootMidi + 2;
    triggerWarmVoice(ctx, rack, {
      type: 'sine',
      freq: midiToFreq(approach),
      start: ts,
      attack: 0.014,
      duration: stepDur * 2.2,
      gain: 0.13,
      filterFreq: 360,
    });
  }

  // Rhodes Bell-Tine Solo in Section 2 & Return
  if (section === 2 || (section === 3 && cycleBar >= 29)) {
    const soloMidi = NIGHTLAB_SOLO_NOTES[(s + cycleBar * 3) % NIGHTLAB_SOLO_NOTES.length];
    if (soloMidi !== null && soloMidi !== undefined) {
      triggerElectricPiano(ctx, rack, {
        freq: midiToFreq(soloMidi),
        start: ts,
        duration: stepDur * 3.8,
        gain: 0.068,
        tineMix: 0.36,
        warmthHz: 2450,
        pan: -0.22,
        reverb: 0.48,
        delay: 0.3,
      });
    }
  }

  // Dusty Boom-Bap Kick & Brushed Snare + Ghost Notes
  if (!isBreakdown && !isIntro) {
    if (s === 0 || s === 7 || s === 10) {
      triggerKick(ctx, rack, ts, {
        startFreq: 102,
        endFreq: 42,
        pitchDecay: 0.09,
        duration: 0.23,
        gain: s === 0 ? 0.23 : 0.15,
        clickGain: 0.018,
        noiseBuf,
      });
    }
    if (s === 4 || s === 12) {
      triggerSnareRim(ctx, rack, noiseBuf, ts, {
        bodyFreq: 175,
        noiseFreq: 2150,
        q: 1.0,
        duration: 0.12,
        gain: 0.095,
        pan: -0.05,
        reverb: 0.3,
      });
    } else if ((s === 9 || s === 15) && hashStep(409, step) > 0.42) {
      triggerSnareRim(ctx, rack, noiseBuf, ts, {
        bodyFreq: 195,
        noiseFreq: 2700,
        q: 1.4,
        duration: 0.045,
        gain: 0.032,
        pan: -0.1,
        reverb: 0.22,
      });
    }
  }

  // Swung Jazz-Hop Hat + Vinyl Crackle
  if (s % 2 === 0 || s === 15) {
    const isQuarter = s % 4 === 0;
    triggerHatPerc(ctx, rack, noiseBuf, {
      start: ts,
      duration: isQuarter ? 0.036 : 0.022,
      filterType: 'bandpass',
      freq: isQuarter ? 4200 : 5400,
      q: 1.3,
      gain: isBreakdown ? 0.018 : isQuarter ? 0.042 : 0.024,
      pan: 0.24,
      reverb: 0.16,
    });
  }

  if (hashStep(421, step) > 0.78) {
    triggerHatPerc(ctx, rack, noiseBuf, {
      start: ts + stepDur * 0.3,
      duration: 0.014,
      filterType: 'highpass',
      freq: 6800,
      q: 2.0,
      gain: 0.016,
      pan: -0.4,
    });
  }
}

// ============================================================================
// Track 05 · OP-1 FIELD (118 BPM · F Major / D Minor Modular Synth-Pop)
// ============================================================================

const OP1_CHORDS_A: readonly number[][] = [
  [53, 60, 64, 69], // Fmaj7
  [55, 62, 64, 71], // G6
  [52, 59, 62, 67], // Em7
  [57, 64, 67, 71], // Am9
];

const OP1_CHORDS_B: readonly number[][] = [
  [50, 57, 60, 64], // Dm9
  [55, 62, 65, 69], // G13
  [48, 55, 59, 62], // Cmaj9
  [57, 62, 64, 69], // A7sus4
  [58, 62, 65, 69], // Bbmaj7
  [48, 55, 57, 64], // C6
  [50, 57, 60, 64], // Dm9
  [52, 55, 60, 67], // C/E
];

const OP1_LEAD_A: ReadonlyArray<number | null> = [
  76, null, 79, null, 81, null, null, 79, 76, null, 74, null, 72, null, 74, null,
];

const OP1_LEAD_B: ReadonlyArray<number | null> = [
  84, null, 81, null, 79, null, 81, null, 84, null, 88, null, 86, null, 81, null,
];

function scheduleOp1FieldStep(
  ctx: AudioContext,
  rack: TrackFxRack,
  noiseBuf: AudioBuffer,
  step: number,
  t: number,
  stepDur: number
): void {
  const bar = Math.floor(step / 16);
  const s = step % 16;
  const cycleBar = bar % 32;
  const section = Math.floor(cycleBar / 8); // 0: Intro/A1, 1: A2, 2: B Chorus, 3: Modular Perc Break->Return
  const isPercBreak = section === 3 && cycleBar < 28;
  const isIntro = section === 0 && cycleBar < 2;

  const chord =
    section === 2
      ? OP1_CHORDS_B[cycleBar % 8] ?? OP1_CHORDS_A[0]
      : OP1_CHORDS_A[cycleBar % 4] ?? OP1_CHORDS_A[0];
  const rootMidi = (chord[0] ?? 53) - 12;

  // Snappy Resonant Filter-Pluck Octave Synth Bass
  if (!isPercBreak) {
    const bassHit = s === 0 || s === 3 || s === 6 || s === 8 || s === 11 || s === 14;
    if (bassHit) {
      const oct = s === 3 || s === 11 || s === 14 ? 12 : 0;
      triggerWarmVoice(ctx, rack, {
        type: 'sawtooth',
        subType: 'sine',
        subMix: 0.45,
        freq: midiToFreq(rootMidi + oct - 12),
        start: t,
        attack: 0.006,
        duration: stepDur * 1.45,
        gain: s === 0 || s === 8 ? 0.165 : 0.125,
        filterFreq: 260,
        filterPeakFreq: 1350,
        filterQ: 3.4,
        filterDecay: stepDur * 0.9,
      });
    }
  }

  // Modular FM Woodblock / Kalimba 16th Micro-Arps
  const arpDegree = (step * 3 + cycleBar) % chord.length;
  const arpMidi = (chord[arpDegree] ?? 64) + (s % 4 === 2 ? 12 : 0);
  if (s % 2 === 0 || (section >= 1 && s % 4 === 3)) {
    triggerFmBell(ctx, rack, {
      freq: midiToFreq(arpMidi),
      ratio: 1.5,
      modIndexHz: midiToFreq(arpMidi) * 1.65,
      modDecay: stepDur * 0.65,
      start: t,
      duration: stepDur * 1.35,
      gain: isPercBreak ? 0.075 : 0.058,
      pan: ((s % 4) - 1.5) * 0.34,
      reverb: 0.35,
      delay: 0.36,
    });
  }

  // Bright Warm Lead Synth Melody (A2 & B)
  if (!isPercBreak && (section === 1 || section === 2 || (section === 3 && cycleBar >= 28))) {
    const leadArr = section === 2 ? OP1_LEAD_B : OP1_LEAD_A;
    const leadMidi = leadArr[s];
    if (leadMidi !== null && leadMidi !== undefined) {
      triggerWarmVoice(ctx, rack, {
        type: 'square',
        freq: midiToFreq(leadMidi),
        dualDetuneCents: 8,
        glideFromFreq: s > 0 ? midiToFreq(leadMidi - 2) : undefined,
        glideTime: 0.025,
        start: t,
        attack: 0.01,
        duration: stepDur * 2.2,
        gain: 0.056,
        filterFreq: 1450,
        filterPeakFreq: 3400,
        filterQ: 1.5,
        filterDecay: stepDur * 1.5,
        pan: 0.12,
        reverb: 0.4,
        delay: 0.32,
      });
    }
  }

  // Warm Chord Pad Support in B Chorus
  if (section === 2 && s === 0) {
    chord.forEach((midi, idx) => {
      triggerWarmVoice(ctx, rack, {
        type: 'triangle',
        freq: midiToFreq(midi),
        dualDetuneCents: 6,
        start: t,
        attack: 0.08,
        duration: stepDur * 14.5,
        gain: 0.036,
        filterFreq: 1200,
        pan: (idx - 1.5) * 0.2,
        reverb: 0.45,
      });
    });
  }

  // Tight Electro Kick + Snare + Phrase-End Fills
  if (!isIntro) {
    if (s === 0 || s === 8 || (!isPercBreak && s === 10)) {
      triggerKick(ctx, rack, t, {
        startFreq: 138,
        endFreq: 46,
        pitchDecay: 0.075,
        duration: 0.2,
        gain: isPercBreak ? 0.16 : 0.24,
        clickGain: 0.04,
        noiseBuf,
      });
    }

    const isFill = cycleBar % 8 === 7 && s >= 13;
    if (s === 4 || s === 12 || isFill) {
      triggerSnareRim(ctx, rack, noiseBuf, t, {
        bodyFreq: isFill ? 245 + (s - 13) * 30 : 210,
        noiseFreq: 3100,
        q: 1.2,
        duration: isFill ? 0.05 : 0.095,
        gain: isFill ? 0.07 : 0.1,
        pan: -0.06,
        reverb: 0.26,
        delay: isFill ? 0.28 : 0.06,
      });
    }
  }

  // Crisp 16th Electro Hats
  if (s % 2 === 1 || (s % 4 === 2 && section >= 1)) {
    const open = s === 10;
    triggerHatPerc(ctx, rack, noiseBuf, {
      start: t,
      duration: open ? 0.07 : 0.02,
      filterType: 'highpass',
      freq: open ? 6000 : 7800,
      q: 1.3,
      gain: open ? 0.055 : 0.03,
      pan: s % 4 === 1 ? -0.25 : 0.25,
      reverb: 0.14,
    });
  }
}

// ============================================================================
// Track 06 · SILVER HALIDE (68 BPM · Eb Lydian / C Minor Darkroom Ambient)
// ============================================================================

const HALIDE_CHORDS_A: readonly number[][] = [
  [51, 58, 62, 65, 67], // Ebmaj9
  [46, 53, 58, 60, 65], // Bbadd9
  [48, 55, 58, 62, 67], // Cm9(11)
  [44, 51, 55, 60, 62], // Abmaj7#11
];

const HALIDE_CHORDS_B: readonly number[][] = [
  [41, 48, 51, 55, 60], // Fm9
  [43, 50, 53, 58, 60], // Gm11
  [44, 51, 55, 58, 63], // Abmaj9
  [46, 53, 55, 60, 65], // Bb6/9
];

const HALIDE_PIANO_STEPS = [0, 3, 7, 10, 14] as const;

function scheduleHalideStep(
  ctx: AudioContext,
  rack: TrackFxRack,
  noiseBuf: AudioBuffer,
  step: number,
  t: number,
  stepDur: number
): void {
  const bar = Math.floor(step / 16);
  const s = step % 16;
  const cycleBar = bar % 32;
  const section = Math.floor(cycleBar / 8); // 0: Wash, 1: Felt Piano, 2: Lydian Swell Peak, 3: Deep Fade & Return
  const isSectionB = section === 2;

  // 2 bars per chord for unhurried meditative breathing
  const chordIdx = Math.floor(cycleBar / 2) % 4;
  const chord = isSectionB
    ? HALIDE_CHORDS_B[chordIdx] ?? HALIDE_CHORDS_A[0]
    : HALIDE_CHORDS_A[chordIdx] ?? HALIDE_CHORDS_A[0];

  // Lush Detuned Harmonic Pad (2-bar sustained breathing wash)
  if (s === 0 && cycleBar % 2 === 0) {
    chord.forEach((midi, idx) => {
      triggerWarmVoice(ctx, rack, {
        type: idx % 2 === 0 ? 'triangle' : 'sine',
        freq: midiToFreq(midi),
        dualDetuneCents: 10,
        detune: (idx - 2) * 5,
        start: t + idx * 0.04,
        attack: 0.72,
        duration: stepDur * 31.5,
        gain: 0.052,
        filterFreq: isSectionB ? 1150 : 780,
        filterPeakFreq: isSectionB ? 1650 : 1020,
        filterDecay: stepDur * 22,
        pan: (idx - 2) * 0.24,
        reverb: 0.85,
        delay: 0.24,
      });
    });

    // Deep Warm Sub-Drone Anchor
    triggerWarmVoice(ctx, rack, {
      type: 'sine',
      subType: 'triangle',
      subMix: 0.14,
      freq: midiToFreq((chord[0] ?? 51) - 12),
      start: t,
      attack: 0.35,
      duration: stepDur * 30.0,
      gain: 0.19,
      filterFreq: 260,
      reverb: 0.12,
    });
  }

  // Reverse-Swell Shimmer Halo leading into each chord change
  if (cycleBar % 2 === 1 && s === 8) {
    const shimmerMidi = (chord[4] ?? 67) + 12;
    triggerReverseSwell(ctx, rack, {
      freq: midiToFreq(shimmerMidi),
      start: t,
      duration: stepDur * 7.8,
      gain: 0.044,
      filterFreq: 2200,
      pan: cycleBar % 4 === 1 ? -0.45 : 0.45,
      reverb: 0.88,
      delay: 0.42,
    });
  }

  // Intimate Sparse Felt Piano Phrases
  if (HALIDE_PIANO_STEPS.includes(s as (typeof HALIDE_PIANO_STEPS)[number])) {
    const chance = hashStep(607, step);
    if (chance > (section === 0 ? 0.45 : 0.25)) {
      const notePick = Math.floor(hashStep(613, step) * chord.length);
      const baseMidi = chord[notePick] ?? 62;
      const feltMidi = baseMidi + (s === 7 || s === 14 ? 12 : 0);
      triggerElectricPiano(ctx, rack, {
        freq: midiToFreq(feltMidi),
        start: t,
        duration: stepDur * 9.0,
        gain: 0.068,
        tineMix: 0.12,
        warmthHz: 1180,
        feltHammer: true,
        noiseBuf,
        pan: (hashStep(617, step) - 0.5) * 0.72,
        reverb: 0.78,
        delay: 0.5,
      });
    }
  }

  // Soft Warm Low Pulse + Delicate Darkroom Air Brush (keeps meter/spectrum responsive)
  if (s === 0 && section >= 1 && section < 3) {
    triggerKick(ctx, rack, t, {
      startFreq: 78,
      endFreq: 38,
      pitchDecay: 0.14,
      duration: 0.3,
      gain: 0.13,
      noiseBuf,
    });
  }

  if (s % 4 === 2) {
    triggerHatPerc(ctx, rack, noiseBuf, {
      start: t,
      duration: 0.065,
      filterType: 'bandpass',
      freq: 2900 + (s % 8) * 200,
      q: 1.1,
      gain: 0.02,
      pan: s === 2 ? -0.3 : 0.3,
      reverb: 0.55,
      delay: 0.3,
    });
  }
}

// ============================================================================
// Track 07 · RAIN REEL · 09 (88 BPM · Db Major / Bb Minor City Lo-Fi / Jazz-Hop)
// ============================================================================

const RAIN_CHORDS_A: readonly number[][] = [
  [54, 58, 61, 65, 68], // Gbmaj9
  [53, 57, 61, 63, 66], // F7alt
  [58, 61, 65, 68, 72], // Bbm9
  [56, 59, 63, 66, 70], // Abm9
  [54, 58, 61, 65, 68], // Gbmaj9
  [51, 54, 58, 61, 65], // Ebm9
  [56, 60, 63, 66, 70], // Ab9
  [49, 56, 60, 63, 65], // Dbmaj9
];

const RAIN_CHORDS_B: readonly number[][] = [
  [51, 58, 61, 65, 68], // Ebm11
  [56, 61, 63, 66, 70], // Ab13sus4
  [53, 56, 60, 63, 68], // Fm7(11)
  [58, 61, 65, 68, 72], // Bbm9
  [54, 58, 61, 65, 68], // Gbmaj9
  [54, 57, 61, 65, 68], // Gbm(maj7)9
  [53, 56, 60, 63, 68], // Fm7
  [56, 60, 63, 66, 70], // Ab9
];

const RAIN_PLUCK_A: ReadonlyArray<number | null> = [
  73, null, 75, null, null, 77, null, 75, 73, null, 70, null, 68, null, 70, null,
];

const RAIN_PLUCK_B: ReadonlyArray<number | null> = [
  80, null, 77, null, 75, null, 73, null, 75, null, 77, 80, null, 82, null, 77,
];

const RAIN_FLUTE_B: ReadonlyArray<number | null> = [
  77, null, null, null, 80, null, 82, null, null, null, 80, null, 77, null, 75, null,
];

function scheduleRainReelStep(
  ctx: AudioContext,
  rack: TrackFxRack,
  noiseBuf: AudioBuffer,
  step: number,
  t: number,
  stepDur: number
): void {
  const bar = Math.floor(step / 16);
  const s = step % 16;
  const cycleBar = bar % 32;
  const section = Math.floor(cycleBar / 8); // 0: Intro/A1, 1: A2, 2: B, 3: Breakdown->Return
  const isBreakdown = section === 3 && cycleBar < 28;
  const isIntro = section === 0 && cycleBar < 2;
  const swing = s % 2 === 1 ? stepDur * 0.12 : 0;
  const ts = t + swing;

  const chordIdx = cycleBar % 8;
  const chord =
    section === 2
      ? (RAIN_CHORDS_B[chordIdx] ?? RAIN_CHORDS_A[0])
      : (RAIN_CHORDS_A[chordIdx] ?? RAIN_CHORDS_A[0]);

  // Rolled vintage electric piano chord bed
  if (s === 0) {
    chord.forEach((midi, idx) => {
      triggerElectricPiano(ctx, rack, {
        freq: midiToFreq(midi),
        start: t + idx * 0.02,
        duration: stepDur * (isBreakdown ? 14.5 : 13.0),
        gain: isBreakdown ? 0.048 : 0.056,
        tineMix: 0.22,
        warmthHz: isBreakdown ? 1420 : 1780,
        feltHammer: idx === 0,
        noiseBuf,
        pan: (idx - 2) * 0.17,
        reverb: 0.5,
        delay: 0.2,
      });
    });
  } else if ((section === 1 || section === 2) && s === 10 && hashStep(701, bar) > 0.24) {
    chord.slice(1, 4).forEach((midi, idx) => {
      triggerElectricPiano(ctx, rack, {
        freq: midiToFreq(midi),
        start: ts + idx * 0.014,
        duration: stepDur * 4.2,
        gain: 0.036,
        tineMix: 0.25,
        warmthHz: 1620,
        pan: 0.24,
        reverb: 0.48,
        delay: 0.34,
      });
    });
  }

  // Nylon / koto plucked pentatonic motif
  if (!isIntro) {
    const motif = section === 2 ? RAIN_PLUCK_B : RAIN_PLUCK_A;
    const pluckMidi = motif[(s + (cycleBar % 2) * 2) % motif.length];
    if (pluckMidi !== null && pluckMidi !== undefined) {
      const octShift = isBreakdown ? 12 : 0;
      triggerPluckedString(ctx, rack, noiseBuf, {
        freq: midiToFreq(pluckMidi + octShift),
        start: ts,
        duration: stepDur * (isBreakdown ? 4.8 : 3.2),
        gain: isBreakdown ? 0.064 : 0.068,
        brightnessHz: isBreakdown ? 2100 : 2850,
        decayRatio: 0.5,
        pickGain: 0.2,
        pan: ((s % 8) - 3.5) * 0.12,
        reverb: 0.52,
        delay: 0.38,
      });
    }
  }

  // Soft singing flute-like sine counter-melody in A2 & B
  if (section === 1 || section === 2 || (section === 3 && cycleBar >= 29)) {
    const fluteMidi = RAIN_FLUTE_B[s];
    if (fluteMidi !== null && fluteMidi !== undefined && (section === 2 || s % 8 === 0)) {
      triggerWarmVoice(ctx, rack, {
        type: 'sine',
        freq: midiToFreq(fluteMidi),
        glideFromFreq: midiToFreq(fluteMidi - 2),
        glideTime: 0.045,
        start: ts,
        attack: 0.045,
        duration: stepDur * 5.6,
        gain: section === 2 ? 0.052 : 0.04,
        filterFreq: 2100,
        pan: -0.22,
        reverb: 0.66,
        delay: 0.4,
      });
    }
  }

  // Warm sub-sine bassline
  if (!isBreakdown) {
    const rootMidi = normalizeBassMidi(chord[0] ?? 54);
    if (s === 0 || s === 6 || s === 10 || s === 14) {
      const bassNote =
        s === 10 ? rootMidi + 7 : s === 14 ? rootMidi + 12 : s === 6 ? rootMidi + 3 : rootMidi;
      triggerWarmVoice(ctx, rack, {
        type: 'sine',
        subType: 'triangle',
        subMix: 0.18,
        freq: midiToFreq(bassNote > 52 ? bassNote - 12 : bassNote),
        start: ts,
        attack: 0.018,
        duration: stepDur * (s === 0 ? 5.6 : s === 10 ? 3.6 : 2.1),
        gain: s === 0 ? 0.21 : 0.14,
        filterFreq: 320,
        reverb: 0.04,
      });
    }
  }

  // Swung dusty boom-bap kick & warm snare/rim
  if (!isBreakdown && !isIntro) {
    if (s === 0 || s === 7 || s === 10) {
      triggerKick(ctx, rack, ts, {
        startFreq: 104,
        endFreq: 42,
        pitchDecay: 0.095,
        duration: 0.24,
        gain: s === 0 ? 0.24 : 0.155,
        clickGain: 0.022,
        noiseBuf,
      });
    }
    if (s === 4 || s === 12) {
      triggerSnareRim(ctx, rack, noiseBuf, ts, {
        bodyFreq: 182,
        noiseFreq: 2300,
        q: 1.1,
        duration: 0.11,
        gain: 0.092,
        pan: -0.06,
        reverb: 0.34,
        delay: cycleBar % 4 === 3 && s === 12 ? 0.28 : 0.08,
      });
    }
    if (s === 3 || (cycleBar % 2 === 1 && s === 14)) {
      triggerTonalPerc(ctx, rack, noiseBuf, ts, {
        startFreq: s === 3 ? 680 : 760,
        endFreq: s === 3 ? 460 : 510,
        duration: 0.048,
        gain: 0.036,
        overtoneRatio: 2.3,
        overtoneMix: 0.22,
        clickGain: 0.022,
        pan: 0.32,
        reverb: 0.28,
        delay: 0.24,
      });
    }
  }

  // Brushed 8th-note hi-hats
  if (s % 2 === 0 || (s % 4 === 3 && hashStep(705, step) > 0.5)) {
    const accent = s % 4 === 2 ? 0.044 : 0.022;
    triggerHatPerc(ctx, rack, noiseBuf, {
      start: ts,
      duration: 0.038,
      filterType: 'bandpass',
      freq: 4100 + (s % 4) * 320,
      q: 1.35,
      gain: isBreakdown ? accent * 0.5 : accent,
      pan: 0.2,
      reverb: 0.2,
    });
  }

  // Soft deterministic raindrop / vinyl crackle atmosphere
  if (hashStep(709, step) > 0.58) {
    triggerHatPerc(ctx, rack, noiseBuf, {
      start: ts + stepDur * 0.22,
      duration: 0.014,
      filterType: 'highpass',
      freq: 5600 + hashStep(713, step) * 2600,
      q: 1.9,
      gain: 0.016,
      pan: (hashStep(719, step) - 0.5) * 0.85,
      reverb: 0.28,
    });
  }
}

// ============================================================================
// Track 08 · MIDNIGHT · 84 (110 BPM · F# Minor / A Major Synthwave / Outrun)
// ============================================================================

const MIDNIGHT_CHORDS_A: readonly number[][] = [
  [54, 57, 61, 64, 68], // F#m9
  [50, 57, 61, 64, 66], // Dmaj9
  [57, 61, 64, 68, 71], // Amaj9
  [52, 56, 59, 64, 66], // Eadd9
];

const MIDNIGHT_CHORDS_B: readonly number[][] = [
  [50, 57, 61, 66, 69], // Dmaj9
  [52, 56, 59, 61, 66], // E6/9
  [49, 56, 59, 64, 68], // C#m9
  [54, 57, 61, 64, 68], // F#m9
];

const MIDNIGHT_LEAD_A: ReadonlyArray<number | null> = [
  69, null, null, 73, null, null, 76, null, 73, null, 71, null, 69, null, 68, null,
];

const MIDNIGHT_LEAD_B: ReadonlyArray<number | null> = [
  81, null, 78, null, 76, null, 78, null, 81, null, 85, null, 83, null, 76, null,
];

function scheduleMidnight84Step(
  ctx: AudioContext,
  rack: TrackFxRack,
  noiseBuf: AudioBuffer,
  step: number,
  t: number,
  stepDur: number
): void {
  const bar = Math.floor(step / 16);
  const s = step % 16;
  const cycleBar = bar % 32;
  const section = Math.floor(cycleBar / 8); // 0: Intro/A1, 1: A2, 2: Chorus B, 3: Breakdown->Return
  const isBreakdown = section === 3 && cycleBar < 28;
  const isIntro = section === 0 && cycleBar < 2;

  const chord =
    section === 2
      ? (MIDNIGHT_CHORDS_B[cycleBar % 4] ?? MIDNIGHT_CHORDS_A[0])
      : (MIDNIGHT_CHORDS_A[cycleBar % 4] ?? MIDNIGHT_CHORDS_A[0]);

  // Lush dual-detuned Juno / Prophet brass-string pad
  if (s === 0) {
    chord.slice(0, 4).forEach((midi, idx) => {
      triggerWarmVoice(ctx, rack, {
        type: idx % 2 === 0 ? 'sawtooth' : 'triangle',
        freq: midiToFreq(midi),
        dualDetuneCents: 11,
        detune: (idx - 1.5) * 4,
        start: t,
        attack: isBreakdown ? 0.45 : 0.24,
        duration: stepDur * 15.6,
        gain: section === 2 ? 0.036 : 0.03,
        filterFreq: section === 2 ? 1280 : isBreakdown ? 680 : 880,
        filterPeakFreq: section === 2 ? 2100 : 1220,
        filterDecay: stepDur * 12,
        pan: (idx - 1.5) * 0.24,
        reverb: 0.68,
        delay: 0.22,
      });
    });
  }

  // Driving 8th-note analog sawtooth bass with gentle sidechain duck on kick beats
  if (!isBreakdown && s % 2 === 0) {
    const baseRoot = normalizeBassMidi(chord[0] ?? 54);
    const bassMidi = s === 6 || s === 14 ? baseRoot + 12 : baseRoot;
    const ducked = s % 4 === 0 && !isIntro;
    triggerWarmVoice(ctx, rack, {
      type: 'sawtooth',
      subType: 'sine',
      subMix: 0.48,
      freq: midiToFreq(bassMidi),
      start: t,
      attack: ducked ? 0.032 : 0.008,
      duration: stepDur * 1.8,
      gain: ducked ? 0.135 : 0.175,
      filterFreq: 310,
      filterPeakFreq: section === 2 ? 1180 : 920,
      filterQ: 2.2,
      filterDecay: stepDur * 1.1,
      reverb: 0.06,
    });
  }

  // Shimmering 16th-note analog arpeggio (thinned to 8ths in breakdown)
  if (!isBreakdown || s % 2 === 0) {
    const arpIdx = (step + (cycleBar % 2)) % chord.length;
    const arpMidi = (chord[arpIdx] ?? 64) + (s % 4 === 2 ? 12 : 0);
    triggerWarmVoice(ctx, rack, {
      type: s % 2 === 0 ? 'sawtooth' : 'triangle',
      freq: midiToFreq(arpMidi),
      dualDetuneCents: 6,
      start: t,
      attack: 0.005,
      duration: stepDur * (isBreakdown ? 1.8 : 1.15),
      gain: isBreakdown ? 0.038 : 0.044,
      filterFreq: 520,
      filterPeakFreq: section === 2 ? 2700 : 1950,
      filterQ: 1.9,
      filterDecay: stepDur * 0.9,
      pan: Math.sin(step * 0.45) * 0.5,
      reverb: 0.42,
      delay: 0.42,
    });
  }

  // Soaring portamento 80s synth lead in A2, B, and return
  if (!isBreakdown && (section === 1 || section === 2 || (section === 3 && cycleBar >= 28))) {
    const leadArr = section === 2 ? MIDNIGHT_LEAD_B : MIDNIGHT_LEAD_A;
    const leadMidi = leadArr[s];
    if (leadMidi !== null && leadMidi !== undefined) {
      triggerWarmVoice(ctx, rack, {
        type: 'sawtooth',
        freq: midiToFreq(leadMidi),
        dualDetuneCents: 8,
        glideFromFreq: midiToFreq(leadMidi - 2),
        glideTime: 0.04,
        start: t,
        attack: 0.014,
        duration: stepDur * (section === 2 ? 2.8 : 3.2),
        gain: section === 2 ? 0.062 : 0.052,
        filterFreq: 1450,
        filterPeakFreq: section === 2 ? 3200 : 2500,
        filterQ: 1.3,
        filterDecay: stepDur * 1.8,
        pan: 0.08,
        reverb: 0.56,
        delay: 0.42,
      });
    }
  }

  // Reverse swell leading out of breakdown back into bar 28 return
  if (cycleBar === 27 && s === 8) {
    triggerReverseSwell(ctx, rack, {
      freq: midiToFreq((chord[3] ?? 68) + 12),
      start: t,
      duration: stepDur * 7.8,
      gain: 0.055,
      filterFreq: 2800,
      pan: 0,
      reverb: 0.8,
      delay: 0.4,
    });
  }

  // 80s drum machine: punchy 4-on-the-floor kick, big snare, crisp hats & tom fills
  if (!isBreakdown && !isIntro) {
    if (s % 4 === 0) {
      triggerKick(ctx, rack, t, {
        startFreq: 132,
        endFreq: 42,
        pitchDecay: 0.09,
        duration: 0.24,
        gain: 0.26,
        clickGain: 0.042,
        noiseBuf,
      });
    }
    if (s === 4 || s === 12) {
      triggerSnareRim(ctx, rack, noiseBuf, t, {
        bodyFreq: 195,
        noiseFreq: 2450,
        q: 0.95,
        duration: 0.145,
        gain: 0.112,
        pan: 0.04,
        reverb: 0.58,
        delay: cycleBar % 4 === 3 && s === 12 ? 0.34 : 0.12,
      });
    }
    if (cycleBar % 8 === 7 && s >= 12) {
      const tomIdx = s - 12;
      const startFreqs = [215, 178, 146, 115];
      const endFreqs = [95, 80, 68, 56];
      triggerTonalPerc(ctx, rack, noiseBuf, t, {
        startFreq: startFreqs[tomIdx] ?? 150,
        endFreq: endFreqs[tomIdx] ?? 70,
        pitchDecay: 0.09,
        duration: 0.16,
        gain: 0.12,
        clickGain: 0.032,
        pan: -0.35 + tomIdx * 0.24,
        reverb: 0.52,
        delay: 0.22,
      });
    }
  }

  // Crisp 16th hi-hats
  if (s % 2 === 1 || (s % 4 === 2 && !isIntro)) {
    const isOpen = s % 4 === 2;
    triggerHatPerc(ctx, rack, noiseBuf, {
      start: t,
      duration: isOpen ? 0.068 : 0.02,
      filterType: 'highpass',
      freq: isOpen ? 5800 : 7400,
      q: 1.3,
      gain: isBreakdown ? 0.018 : isOpen ? 0.046 : 0.024,
      pan: s % 4 === 1 ? -0.22 : 0.22,
      reverb: 0.2,
    });
  }
}

// ============================================================================
// Track 09 · FELT NOCTURNE (72 BPM · E Minor / G Major Minimal Felt Piano)
// ============================================================================

const NOCTURNE_CHORDS_A: readonly number[][] = [
  [52, 59, 62, 66, 67], // Em9
  [48, 55, 59, 62, 64], // Cmaj9
  [55, 59, 62, 66, 69], // Gmaj9
  [54, 57, 62, 64, 69], // Dadd9/F#
  [52, 57, 59, 62, 67], // Em11
  [57, 60, 64, 67, 71], // Am9
  [59, 62, 64, 66, 69], // Bm7(11)
  [48, 55, 59, 64, 66], // Cmaj7#11
];

const NOCTURNE_CHORDS_B: readonly number[][] = [
  [48, 55, 59, 62, 64], // Cmaj9
  [50, 57, 62, 64, 66], // D6/9
  [52, 59, 62, 66, 67], // Em9
  [55, 59, 62, 66, 69], // Gmaj9
  [57, 60, 64, 67, 71], // Am9
  [59, 64, 67, 71, 74], // Em9/B
  [48, 55, 59, 64, 66], // Cmaj7#11
  [59, 64, 66, 69, 71], // Bsus4/9
];

const NOCTURNE_MELODY_A: ReadonlyArray<number | null> = [
  71, null, null, null, 74, null, 76, null, null, null, 74, null, 71, null, 69, null,
];

const NOCTURNE_MELODY_B: ReadonlyArray<number | null> = [
  79, null, null, 78, null, null, 76, null, 74, null, null, 76, null, 78, null, 71,
];

const NOCTURNE_ARP_SLOTS = [0, 3, 6, 10, 12] as const;

function scheduleFeltNocturneStep(
  ctx: AudioContext,
  rack: TrackFxRack,
  noiseBuf: AudioBuffer,
  step: number,
  t: number,
  stepDur: number
): void {
  const bar = Math.floor(step / 16);
  const s = step % 16;
  const cycleBar = bar % 32;
  const section = Math.floor(cycleBar / 8); // 0: Solo Piano, 1: Cello Enters, 2: Lyrical Peak, 3: Sparse Fade->Return
  const isBreakdown = section === 3 && cycleBar < 28;
  // Gentle non-negative deterministic micro-rubato
  const ts = t + hashStep(903, step) * stepDur * 0.075;

  const chordIdx = cycleBar % 8;
  const chord =
    section === 2
      ? (NOCTURNE_CHORDS_B[chordIdx] ?? NOCTURNE_CHORDS_A[0])
      : (NOCTURNE_CHORDS_A[chordIdx] ?? NOCTURNE_CHORDS_A[0]);

  // Left-hand intimate broken felt piano arpeggio
  const arpSlot = NOCTURNE_ARP_SLOTS.indexOf(s as (typeof NOCTURNE_ARP_SLOTS)[number]);
  if (arpSlot !== -1 && (!isBreakdown || s === 0 || s === 6 || s === 12)) {
    const noteMidi = chord[arpSlot] ?? chord[0] ?? 52;
    const isDownbeat = s === 0;
    triggerFeltPiano(ctx, rack, noiseBuf, {
      freq: midiToFreq(noteMidi),
      start: ts,
      duration: stepDur * (isDownbeat ? 13.5 : 8.5),
      gain: isDownbeat ? 0.088 : 0.064,
      warmthHz: isBreakdown ? 1120 : 1380,
      hammerGain: 0.28,
      detuneCents: (hashStep(907, step) - 0.5) * 4,
      pan: -0.25 + arpSlot * 0.05,
      reverb: 0.72,
      delay: 0.2,
    });
  }

  // Right-hand sparse lyrical melody
  if (section >= 1 || cycleBar >= 2) {
    const melodyArr = section === 2 ? NOCTURNE_MELODY_B : NOCTURNE_MELODY_A;
    const melMidi = melodyArr[s];
    if (melMidi !== null && melMidi !== undefined) {
      const skipInBreakdown = isBreakdown && hashStep(911, step) > 0.55;
      if (!skipInBreakdown) {
        triggerFeltPiano(ctx, rack, noiseBuf, {
          freq: midiToFreq(melMidi),
          start: ts,
          duration: stepDur * (isBreakdown ? 10.5 : 8.2),
          gain: section === 2 ? 0.078 : 0.066,
          warmthHz: section === 2 ? 1720 : 1480,
          hammerGain: 0.24,
          pan: 0.14 + (hashStep(913, step) - 0.5) * 0.18,
          reverb: 0.78,
          delay: 0.28,
        });

        // Delicate upper-octave echo sparkle in Section B
        if (section === 2 && (s === 0 || s === 8)) {
          triggerFeltPiano(ctx, rack, noiseBuf, {
            freq: midiToFreq(melMidi + 12),
            start: ts + 0.025,
            duration: stepDur * 9.0,
            gain: 0.036,
            warmthHz: 1850,
            hammerGain: 0.14,
            pan: 0.34,
            reverb: 0.85,
            delay: 0.36,
          });
        }
      }
    }
  }

  // Warm bowed-cello low sustained pad entering in A2 & blooming in B
  if ((section === 1 || section === 2 || (section === 3 && cycleBar >= 28)) && s === 0 && cycleBar % 2 === 0) {
    const celloRoot = normalizeBassMidi(chord[0] ?? 52);
    triggerWarmVoice(ctx, rack, {
      type: 'triangle',
      subType: 'sine',
      subMix: 0.32,
      freq: midiToFreq(celloRoot),
      dualDetuneCents: 6,
      start: t,
      attack: 0.65,
      duration: stepDur * 31.0,
      gain: section === 2 ? 0.115 : 0.088,
      filterFreq: section === 2 ? 760 : 520,
      pan: -0.1,
      reverb: 0.78,
      delay: 0.16,
    });
    triggerWarmVoice(ctx, rack, {
      type: 'sine',
      freq: midiToFreq(celloRoot + 7),
      start: t + 0.08,
      attack: 0.75,
      duration: stepDur * 30.0,
      gain: section === 2 ? 0.058 : 0.042,
      filterFreq: 680,
      pan: 0.12,
      reverb: 0.82,
    });
  }

  // Gentle tactile room air & vinyl crackle
  if (hashStep(919, step) > 0.64) {
    triggerHatPerc(ctx, rack, noiseBuf, {
      start: ts + stepDur * 0.28,
      duration: 0.016,
      filterType: 'bandpass',
      freq: 4200 + hashStep(923, step) * 2000,
      q: 1.5,
      gain: 0.015,
      pan: (hashStep(929, step) - 0.5) * 0.7,
      reverb: 0.42,
    });
  }
}

// ============================================================================
// Track 10 · CASSETTE BOSSA (94 BPM · F Major Sunny Bossa Nova Lo-Fi)
// ============================================================================

const BOSSA_CHORDS_A: readonly number[][] = [
  [53, 57, 60, 64, 67], // Fmaj9
  [53, 57, 62, 67, 69], // F6/9
  [55, 58, 62, 65, 69], // Gm9
  [48, 58, 62, 64, 69], // C13
  [57, 60, 64, 67, 71], // Am9
  [50, 57, 60, 63, 66], // D7b9
  [55, 58, 62, 65, 69], // Gm9
  [48, 58, 60, 62, 65], // C9sus4
];

const BOSSA_CHORDS_B: readonly number[][] = [
  [58, 62, 65, 69, 72], // Bbmaj9
  [58, 61, 65, 67, 70], // Bbm6
  [57, 60, 64, 67, 72], // Am7
  [56, 59, 62, 65, 68], // Abdim7
  [55, 58, 62, 65, 69], // Gm9
  [48, 58, 62, 64, 69], // C13
  [53, 57, 60, 64, 67], // Fmaj9
  [48, 55, 58, 62, 64], // C9
];

const BOSSA_CLAVE_EVEN: readonly number[] = [0, 3, 6, 10, 12];
const BOSSA_CLAVE_ODD: readonly number[] = [2, 6, 10, 14];
const BOSSA_GUITAR_ODD: readonly number[] = [2, 6, 8, 12, 14];

const BOSSA_MELODY_A: ReadonlyArray<number | null> = [
  76, null, null, 74, null, null, 72, null, null, null, 74, null, 77, null, null, null,
];

const BOSSA_MELODY_B: ReadonlyArray<number | null> = [
  77, null, 79, null, 81, null, null, 79, 77, null, 74, null, 72, null, 76, null,
];

function scheduleCassetteBossaStep(
  ctx: AudioContext,
  rack: TrackFxRack,
  noiseBuf: AudioBuffer,
  step: number,
  t: number,
  stepDur: number
): void {
  const bar = Math.floor(step / 16);
  const s = step % 16;
  const cycleBar = bar % 32;
  const section = Math.floor(cycleBar / 8); // 0: Intro/A1, 1: A2, 2: Sunny Bridge B, 3: Breakdown->Return
  const isBreakdown = section === 3 && cycleBar < 28;
  const isIntro = section === 0 && cycleBar < 2;
  const isOddBar = cycleBar % 2 === 1;
  const swing = s % 2 === 1 ? stepDur * 0.06 : 0;
  const ts = t + swing;

  const chordIdx = cycleBar % 8;
  const chord =
    section === 2
      ? (BOSSA_CHORDS_B[chordIdx] ?? BOSSA_CHORDS_A[0])
      : (BOSSA_CHORDS_A[chordIdx] ?? BOSSA_CHORDS_A[0]);

  // Authentic 2-bar Bossa Nova nylon guitar comping
  const guitarSteps = isOddBar ? BOSSA_GUITAR_ODD : BOSSA_CLAVE_EVEN;
  const playGuitar = guitarSteps.includes(s) && (!isBreakdown || s === 0 || s === 6 || s === 12);
  if (playGuitar) {
    const voicing = isBreakdown ? chord.slice(1, 4) : chord.slice(1, 5);
    voicing.forEach((midi, idx) => {
      triggerPluckedString(ctx, rack, noiseBuf, {
        freq: midiToFreq(midi),
        start: ts + idx * 0.01,
        duration: stepDur * (isBreakdown ? 5.0 : 2.9),
        gain: isBreakdown ? 0.036 : 0.04,
        brightnessHz: section === 2 ? 2500 : 2150,
        decayRatio: 0.45,
        pickGain: 0.16,
        pan: -0.28 + idx * 0.16,
        reverb: 0.46,
        delay: 0.24,
      });
    });
  }

  // Vintage cassette drawbar organ pad in A2, B, and breakdown
  if (s === 0 && section >= 1) {
    chord.slice(1, 4).forEach((midi, idx) => {
      triggerWarmOrgan(ctx, rack, {
        freq: midiToFreq(midi),
        start: t,
        duration: stepDur * 15.2,
        gain: isBreakdown ? 0.032 : 0.034,
        brightnessHz: section === 2 ? 1850 : 1480,
        clickMix: 0.2,
        pan: (idx - 1) * 0.24,
        reverb: 0.56,
        delay: 0.2,
      });
    });
  }

  // Breezy top-line melody in A2, B, and return
  if (section === 1 || section === 2 || (section === 3 && cycleBar >= 29)) {
    const melArr = section === 2 ? BOSSA_MELODY_B : BOSSA_MELODY_A;
    const melMidi = melArr[s];
    if (melMidi !== null && melMidi !== undefined) {
      if (section === 2) {
        triggerWarmOrgan(ctx, rack, {
          freq: midiToFreq(melMidi),
          start: ts,
          duration: stepDur * 3.8,
          gain: 0.056,
          brightnessHz: 2200,
          clickMix: 0.25,
          pan: 0.16,
          reverb: 0.5,
          delay: 0.34,
        });
      } else {
        triggerElectricPiano(ctx, rack, {
          freq: midiToFreq(melMidi),
          start: ts,
          duration: stepDur * 4.2,
          gain: 0.056,
          tineMix: 0.26,
          warmthHz: 1950,
          pan: 0.18,
          reverb: 0.48,
          delay: 0.3,
        });
      }
    }
  }

  // Classic Bossa root-fifth acoustic bass
  if (!isBreakdown) {
    const rootMidi = normalizeBassMidi(chord[0] ?? 53);
    if (s === 0 || s === 6 || s === 8 || s === 14) {
      const bassMidi = s === 8 || s === 14 ? rootMidi + 7 : rootMidi;
      const isPickup = s === 6 || s === 14;
      triggerWarmVoice(ctx, rack, {
        type: 'sine',
        subType: 'triangle',
        subMix: 0.22,
        freq: midiToFreq(bassMidi > 52 ? bassMidi - 12 : bassMidi),
        start: ts,
        attack: 0.016,
        duration: stepDur * (isPickup ? 1.8 : 4.8),
        gain: isPickup ? 0.135 : 0.195,
        filterFreq: 340,
        reverb: 0.05,
      });
    }
  }

  // Soft surdo kick & authentic wooden 2-bar Bossa clave
  if (!isBreakdown && !isIntro) {
    if (s === 0 || s === 6 || s === 8 || s === 14) {
      const isPickup = s === 6 || s === 14;
      triggerKick(ctx, rack, ts, {
        startFreq: 96,
        endFreq: 45,
        pitchDecay: 0.09,
        duration: 0.21,
        gain: isPickup ? 0.11 : 0.185,
        noiseBuf,
      });
    }
    const claveSteps = isOddBar ? BOSSA_CLAVE_ODD : BOSSA_CLAVE_EVEN;
    if (claveSteps.includes(s)) {
      triggerTonalPerc(ctx, rack, noiseBuf, ts, {
        startFreq: 960,
        endFreq: 610,
        duration: 0.048,
        gain: 0.046,
        overtoneRatio: 2.1,
        overtoneMix: 0.2,
        clickGain: 0.035,
        pan: -0.18,
        reverb: 0.28,
        delay: 0.16,
      });
    }
  }

  // Brushed 16th cabasa / shaker
  const shakerAccent = s % 4 === 2 ? 0.038 : s % 2 === 0 ? 0.022 : 0.016;
  triggerHatPerc(ctx, rack, noiseBuf, {
    start: ts,
    duration: s % 4 === 2 ? 0.034 : 0.02,
    filterType: 'bandpass',
    freq: 5200 + (s % 4) * 280,
    q: 1.5,
    gain: isBreakdown ? shakerAccent * 0.45 : shakerAccent,
    pan: 0.26,
    reverb: 0.16,
  });

  // Subtle sunny cassette crackle
  if (hashStep(1019, step) > 0.72) {
    triggerHatPerc(ctx, rack, noiseBuf, {
      start: ts + stepDur * 0.24,
      duration: 0.013,
      filterType: 'highpass',
      freq: 6400,
      q: 1.8,
      gain: 0.015,
      pan: (hashStep(1021, step) - 0.5) * 0.75,
      reverb: 0.18,
    });
  }
}

// ============================================================================
// Unified Dispatcher
// ============================================================================

export function scheduleTrackStep(
  ctx: AudioContext,
  rack: TrackFxRack,
  noiseBuf: AudioBuffer,
  preset: TapeSynthPreset,
  step: number,
  t: number,
  stepDur: number
): void {
  switch (preset) {
    case 'tape07':
      scheduleTape07Step(ctx, rack, noiseBuf, step, t, stepDur);
      return;
    case 'nordic':
      scheduleNordicStep(ctx, rack, noiseBuf, step, t, stepDur);
      return;
    case 'pulse907':
      schedulePulse907Step(ctx, rack, noiseBuf, step, t, stepDur);
      return;
    case 'nightlab':
      scheduleNightLabStep(ctx, rack, noiseBuf, step, t, stepDur);
      return;
    case 'op1field':
      scheduleOp1FieldStep(ctx, rack, noiseBuf, step, t, stepDur);
      return;
    case 'halide':
      scheduleHalideStep(ctx, rack, noiseBuf, step, t, stepDur);
      return;
    case 'rainreel':
      scheduleRainReelStep(ctx, rack, noiseBuf, step, t, stepDur);
      return;
    case 'midnight84':
      scheduleMidnight84Step(ctx, rack, noiseBuf, step, t, stepDur);
      return;
    case 'feltnocturne':
      scheduleFeltNocturneStep(ctx, rack, noiseBuf, step, t, stepDur);
      return;
    case 'cassettebossa':
      scheduleCassetteBossaStep(ctx, rack, noiseBuf, step, t, stepDur);
      return;
  }
}
