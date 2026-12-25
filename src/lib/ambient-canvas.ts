// Zero-dependency, Retina 60fps WebGL Optical Studio Backdrop + Acoustic Silk Engine for LIZ.07.
// Powers Act 1 (BootDeckOverlay) and Act 2 (IslandConsoleHub) with 4 industrial presets:
//   - wave   (OPTIC):  Architectural fluted optical glass × film-grain studio light field + 2-thread silk wave
//   - hybrid (GRAIN):  Slow-drifting domain-warped film-grain softbox field + 2-thread silk wave
//   - sweep  (STUDIO): Pure gallery softbox lighting × precision micro-grid
//   - radar  (RADAR):  Optical radar rangefinder reticle (kept for explicit selection)
// Includes AnalyserNode / custom audio-reactive energy bridge for future music player integration.

import { prefersReducedMotion } from '@/lib/motion';

export type FxMode = 'hybrid' | 'radar' | 'wave' | 'sweep';
export type AmbientPulseKind = 'tick' | 'click' | 'latch' | 'shutter';

export interface AudioEnergy {
  bass: number;
  mid: number;
  treble: number;
  rms: number;
}

export const FX_MODES: ReadonlyArray<{ id: FxMode; label: string; desc: string }> = [
  { id: 'wave', label: 'OPTIC', desc: '长虹光学玻璃 × 影棚微颗粒流光' },
  { id: 'hybrid', label: 'GRAIN', desc: '胶片颗粒光场 × 声学基准波' },
  { id: 'sweep', label: 'STUDIO', desc: '纯影棚柔光箱 × 精密微栅格' },
  { id: 'radar', label: 'RADAR', desc: '光学雷达标尺' },
];

export interface AmbientBackdropOptions {
  variant: 'hub' | 'boot';
  pointerTarget?: HTMLElement | null;
}

const FX_STORAGE_KEY = 'liz07-fx-mode';
const FX_CHANGE_EVENT = 'liz07:fx-change';
const AMBIENT_PULSE_EVENT = 'liz07:ambient-pulse';

const VALID_FX_MODES = new Set<FxMode>(['wave', 'hybrid', 'radar', 'sweep']);

function normalizeFxMode(raw: string | null | undefined): FxMode {
  if (raw && VALID_FX_MODES.has(raw as FxMode)) {
    return raw as FxMode;
  }
  return 'wave';
}

export function getFxMode(): FxMode {
  if (typeof window === 'undefined') return 'wave';
  try {
    return normalizeFxMode(window.localStorage.getItem(FX_STORAGE_KEY));
  } catch {
    return 'wave';
  }
}

export function setFxMode(mode: FxMode): FxMode {
  const next = normalizeFxMode(mode);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(FX_STORAGE_KEY, next);
    } catch {
      // Ignore restricted storage contexts
    }
    window.dispatchEvent(new CustomEvent<{ mode: FxMode }>(FX_CHANGE_EVENT, { detail: { mode: next } }));
  }
  return next;
}

export function cycleFxMode(): FxMode {
  const current = getFxMode();
  const idx = FX_MODES.findIndex((m) => m.id === current);
  const next = FX_MODES[(idx + 1) % FX_MODES.length]?.id ?? 'wave';
  return setFxMode(next);
}

export function emitAmbientPulse(intensity = 0.85, kind: AmbientPulseKind = 'click'): void {
  if (typeof window === 'undefined') return;
  const clamped = Math.min(1.5, Math.max(0.1, Number.isFinite(intensity) ? intensity : 0.85));
  window.dispatchEvent(
    new CustomEvent<{ intensity: number; kind: AmbientPulseKind }>(AMBIENT_PULSE_EVENT, {
      detail: { intensity: clamped, kind },
    })
  );
}

// ============================================================================
// Live Audio-Reactive Bridge (AnalyserNode or Custom Provider)
// ============================================================================

const ZERO_AUDIO: AudioEnergy = { bass: 0, mid: 0, treble: 0, rms: 0 };

let activeAnalyser: AnalyserNode | null = null;
let activeFreqBins: Uint8Array<ArrayBuffer> | null = null;
let customAudioProvider: (() => AudioEnergy) | null = null;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function connectAudioAnalyser(analyser: AnalyserNode | null): void {
  activeAnalyser = analyser;
  if (analyser) {
    const freqLen = Math.max(1, analyser.frequencyBinCount || 128);
    activeFreqBins = new Uint8Array(new ArrayBuffer(freqLen));
  } else {
    activeFreqBins = null;
  }
}

export function setAudioEnergyProvider(fn: (() => AudioEnergy) | null): void {
  customAudioProvider = fn;
}

function sampleRawAudioEnergy(): AudioEnergy {
  if (customAudioProvider) {
    try {
      const sample = customAudioProvider();
      return {
        bass: clamp01(sample.bass),
        mid: clamp01(sample.mid),
        treble: clamp01(sample.treble),
        rms: clamp01(sample.rms),
      };
    } catch {
      return ZERO_AUDIO;
    }
  }

  if (!activeAnalyser) return ZERO_AUDIO;

  const binCount = activeAnalyser.frequencyBinCount;
  if (!binCount || binCount <= 0) return ZERO_AUDIO;

  if (!activeFreqBins || activeFreqBins.length !== binCount) {
    activeFreqBins = new Uint8Array(new ArrayBuffer(binCount));
  }

  activeAnalyser.getByteFrequencyData(activeFreqBins);

  const sampleRate = activeAnalyser.context?.sampleRate || 48000;
  const binHz = sampleRate / (binCount * 2);
  const hzToBin = (hz: number) => Math.max(0, Math.min(binCount - 1, Math.round(hz / binHz)));

  const bassStart = hzToBin(40);
  const bassEnd = Math.max(bassStart + 1, hzToBin(260));
  const midEnd = Math.max(bassEnd + 2, hzToBin(2000));
  const trebleEnd = Math.max(midEnd + 2, hzToBin(10500));

  let bassSum = 0;
  let bassPeak = 0;
  let midSum = 0;
  let midPeak = 0;
  let trebleSum = 0;
  let treblePeak = 0;
  let sqSum = 0;

  for (let i = bassStart; i < trebleEnd; i++) {
    const norm = activeFreqBins[i] / 255;
    sqSum += norm * norm;
    if (i < bassEnd) {
      bassSum += norm;
      if (norm > bassPeak) bassPeak = norm;
    } else if (i < midEnd) {
      midSum += norm;
      if (norm > midPeak) midPeak = norm;
    } else {
      trebleSum += norm;
      if (norm > treblePeak) treblePeak = norm;
    }
  }

  const bassAvg = bassSum / Math.max(1, bassEnd - bassStart);
  const midAvg = midSum / Math.max(1, midEnd - bassEnd);
  const trebleAvg = trebleSum / Math.max(1, trebleEnd - midEnd);
  const rmsRaw = Math.sqrt(sqSum / Math.max(1, trebleEnd - bassStart));

  return {
    bass: Math.pow(clamp01((bassAvg * 0.55 + bassPeak * 0.45) * 1.48), 0.85),
    mid: Math.pow(clamp01((midAvg * 0.55 + midPeak * 0.45) * 1.55), 0.85),
    treble: Math.pow(clamp01((trebleAvg * 0.55 + treblePeak * 0.45) * 1.72), 0.85),
    rms: Math.pow(clamp01(rmsRaw * 1.65), 0.85),
  };
}

function sampleSpectrumBands(out: Float32Array): boolean {
  const count = out.length;
  if (!activeAnalyser || !activeFreqBins || count <= 0) {
    out.fill(0);
    return false;
  }
  const freqLen = activeFreqBins.length;
  const sampleRate = activeAnalyser.context?.sampleRate || 48000;
  const binHz = sampleRate / (freqLen * 2);
  const minHz = 65;
  const maxHz = 9500;
  const ratio = maxHz / minHz;

  for (let b = 0; b < count; b++) {
    const fLow = minHz * Math.pow(ratio, b / count);
    const fHigh = minHz * Math.pow(ratio, (b + 1) / count);
    const fCenter = (fLow + fHigh) * 0.5;
    let val: number;

    if (fHigh - fLow < binHz) {
      const exactBin = Math.max(0, Math.min(freqLen - 1, fCenter / binHz));
      const b0 = Math.floor(exactBin);
      const b1 = Math.min(freqLen - 1, b0 + 1);
      const frac = exactBin - b0;
      val = (activeFreqBins[b0] ?? 0) * (1 - frac) + (activeFreqBins[b1] ?? 0) * frac;
    } else {
      const start = Math.max(0, Math.min(freqLen - 1, Math.floor(fLow / binHz)));
      const end = Math.max(start + 1, Math.min(freqLen, Math.ceil(fHigh / binHz)));
      let sum = 0;
      let peak = 0;
      for (let k = start; k < end; k++) {
        const v = activeFreqBins[k] ?? 0;
        sum += v;
        if (v > peak) peak = v;
      }
      const avg = sum / Math.max(1, end - start);
      val = avg * 0.55 + peak * 0.45;
    }

    const norm = clamp01(val / 215);
    out[b] = Math.pow(norm, 1.05);
  }
  return true;
}

// ============================================================================
// Dynamic Palette Calibration (TP-7 Silver / 907X Matte Black)
// ============================================================================

type RGB = readonly [number, number, number];
type RGBNorm = readonly [number, number, number];

interface AmbientPalette {
  isDark: boolean;
  hairline: RGB;
  hairlineSoft: RGB;
  sheen: RGB;
  sheenWarm: RGB;
  accent: RGB;
  glBase: RGBNorm;
  glShadow: RGBNorm;
  glHighlight: RGBNorm;
  glAccent: RGBNorm;
  glFluteAlpha: number;
  glGrainAlpha: number;
}

function rgba(rgb: RGB, alpha: number): string {
  const a = Math.min(1, Math.max(0, alpha));
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a.toFixed(3)})`;
}

function resolvePalette(): AmbientPalette {
  if (typeof document === 'undefined') {
    return {
      isDark: false,
      hairline: [17, 19, 21],
      hairlineSoft: [64, 74, 88],
      sheen: [255, 255, 255],
      sheenWarm: [232, 152, 102],
      accent: [224, 83, 32],
      glBase: [0.918, 0.933, 0.953],
      glShadow: [0.858, 0.882, 0.916],
      glHighlight: [1.0, 1.0, 1.0],
      glAccent: [0.878, 0.325, 0.125],
      glFluteAlpha: 0.72,
      glGrainAlpha: 0.017,
    };
  }

  const root = document.documentElement;
  const isDark = root.classList.contains('dark');

  if (isDark) {
    return {
      isDark: true,
      hairline: [224, 234, 248],
      hairlineSoft: [152, 168, 190],
      sheen: [212, 228, 248],
      sheenWarm: [224, 88, 38],
      accent: [232, 92, 42],
      glBase: [0.051, 0.055, 0.063],
      glShadow: [0.032, 0.035, 0.041],
      glHighlight: [0.148, 0.172, 0.212],
      glAccent: [0.929, 0.392, 0.196],
      glFluteAlpha: 0.86,
      glGrainAlpha: 0.022,
    };
  }

  return {
    isDark: false,
    hairline: [17, 19, 21],
    hairlineSoft: [60, 70, 84],
    sheen: [255, 255, 255],
    sheenWarm: [234, 156, 108],
    accent: [224, 83, 32],
    glBase: [0.918, 0.933, 0.953],
    glShadow: [0.862, 0.886, 0.92],
    glHighlight: [1.0, 1.0, 1.0],
    glAccent: [0.878, 0.325, 0.125],
    glFluteAlpha: 0.72,
    glGrainAlpha: 0.017,
  };
}

// ============================================================================
// Zero-Dependency WebGL Optical Glass + Film-Grain Studio Shader
// ============================================================================

const VERT_SRC = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;

uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform float u_flute;
uniform float u_pulse_r;
uniform float u_pulse_amp;
uniform float u_energy;
uniform float u_is_dark;
uniform vec3 u_base;
uniform vec3 u_shadow;
uniform vec3 u_highlight;
uniform vec3 u_accent;
uniform float u_flute_alpha;
uniform float u_grain_alpha;

vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x  = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 sampleStudioField(vec2 uv, vec2 st, float t, vec2 m) {
  // Two slow-drifting domain-warped studio softbox lobes
  vec2 p = st + m * 0.065;
  float n1 = snoise(p * 1.12 + vec2(t * 0.055, -t * 0.038));
  float n2 = snoise(p * 1.85 + vec2(-t * 0.042, t * 0.05) + vec2(n1 * 0.45));

  vec2 lobeA = vec2(-0.42 + sin(t * 0.14) * 0.18 + m.x * 0.12, 0.24 + cos(t * 0.11) * 0.14 + m.y * 0.08);
  vec2 lobeB = vec2(0.46 + cos(t * 0.12) * 0.16 - m.x * 0.1, -0.26 + sin(t * 0.15) * 0.12 - m.y * 0.08);

  float dA = length((p - lobeA) * vec2(0.82, 1.25));
  float dB = length((p - lobeB) * vec2(0.9, 1.18));

  float lightA = exp(-dA * dA * 1.65);
  float lightB = exp(-dB * dB * 1.9);

  float field = clamp(lightA * 0.72 + lightB * 0.56 + (n1 * 0.5 + 0.5) * 0.22 + (n2 * 0.5 + 0.5) * 0.14, 0.0, 1.0);
  field = smoothstep(0.14, 0.92, field);

  vec3 col = mix(u_shadow, u_base, smoothstep(0.0, 0.45, field));
  col = mix(col, u_highlight, smoothstep(0.32, 0.96, field) * (u_is_dark > 0.5 ? 0.85 : 0.78));

  // Subtle horizontal optical axis radiance + restrained warm refraction edge
  float horizon = exp(-abs(st.y) * 3.8) * (0.35 + u_energy * 0.45);
  float warmMask = smoothstep(0.45, 0.98, lightB + horizon * 0.45) * (0.042 + u_energy * 0.055);
  col = mix(col, u_accent, warmMask * (u_is_dark > 0.5 ? 1.25 : 0.88));

  // Soft gallery vignette around outer edges
  float vig = smoothstep(0.42, 1.38, length(st * vec2(0.76, 1.0)));
  col = mix(col, u_shadow, vig * (u_is_dark > 0.5 ? 0.52 : 0.26));
  return col;
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res.xy;
  float minDim = min(u_res.x, u_res.y);
  vec2 st = (gl_FragCoord.xy - 0.5 * u_res.xy) / max(1.0, minDim);
  float t = u_time;

  // Radial optical pulse wave (triggered by wheel / switch / shutter)
  float radial = length(st);
  float ringDist = radial - u_pulse_r;
  float pulseWave = exp(-ringDist * ringDist * 140.0) * u_pulse_amp;

  // Architectural Fluted Optical Glass Ribs (vertical prism reeds)
  float fluteCoord = st.x * 26.0 + st.y * 1.4 + u_mouse.x * 0.35;
  float flutePhase = fract(fluteCoord) - 0.5; // -0.5 .. 0.5 per reed
  float reedCurve = sin(flutePhase * 3.14159265);
  float reedEdge = smoothstep(0.38, 0.5, abs(flutePhase));

  // Gentle spatial fade so center console sits calmly while flutes frame the field
  float centerCalm = smoothstep(0.12, 0.58, abs(st.x));
  float fluteStrength = u_flute * u_flute_alpha * (0.38 + 0.62 * centerCalm);

  vec2 refractSt = st;
  refractSt.x += reedCurve * 0.022 * fluteStrength;
  refractSt.y += cos(flutePhase * 3.14159265) * 0.005 * fluteStrength;
  // Acoustic radial refraction from interaction pulse
  vec2 dir = radial > 0.001 ? st / radial : vec2(0.0);
  refractSt += dir * pulseWave * 0.032;

  // Subtle chromatic dispersion across reed edges + pulse crest
  float disp = (0.0042 * fluteStrength + pulseWave * 0.009) * (0.4 + 0.6 * reedEdge);
  vec3 cR = sampleStudioField(uv, refractSt + vec2(disp, 0.0), t, u_mouse);
  vec3 cG = sampleStudioField(uv, refractSt, t, u_mouse);
  vec3 cB = sampleStudioField(uv, refractSt - vec2(disp, 0.0), t, u_mouse);
  vec3 col = vec3(cR.r, cG.g, cB.b);

  // Micro-prism specular catchlight on glass flute crests
  float specular = pow(max(0.0, 1.0 - abs(flutePhase - 0.14) * 3.8), 3.0) * fluteStrength;
  col = mix(col, u_highlight, specular * (u_is_dark > 0.5 ? 0.12 : 0.22));
  col = mix(col, u_accent, pulseWave * (u_is_dark > 0.5 ? 0.12 : 0.06));

  // Silver-halide photographic grain to completely eliminate color banding
  float grain = (hash12(gl_FragCoord.xy + fract(t * 17.31) * 197.0) - 0.5) * u_grain_alpha;
  col += grain;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

interface WebGLStudioRenderer {
  render: (params: {
    w: number;
    h: number;
    time: number;
    px: number;
    py: number;
    flute: number;
    pulseRadius: number;
    pulseAmp: number;
    energy: number;
    pal: AmbientPalette;
  }) => boolean;
  dispose: () => void;
}

function createWebGLStudioRenderer(targetCanvas: HTMLCanvasElement): WebGLStudioRenderer | null {
  if (typeof document === 'undefined') return null;
  const glCanvas = document.createElement('canvas');
  glCanvas.className = targetCanvas.className;
  glCanvas.setAttribute('aria-hidden', 'true');
  glCanvas.dataset.ambientGl = 'true';

  const gl =
    (glCanvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    }) as WebGLRenderingContext | null) ||
    (glCanvas.getContext('experimental-webgl') as WebGLRenderingContext | null);

  if (!gl) return null;

  const compile = (type: number, src: string): WebGLShader | null => {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  };

  const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const aPos = gl.getAttribLocation(prog, 'a_pos');
  const uRes = gl.getUniformLocation(prog, 'u_res');
  const uTime = gl.getUniformLocation(prog, 'u_time');
  const uMouse = gl.getUniformLocation(prog, 'u_mouse');
  const uFlute = gl.getUniformLocation(prog, 'u_flute');
  const uPulseR = gl.getUniformLocation(prog, 'u_pulse_r');
  const uPulseAmp = gl.getUniformLocation(prog, 'u_pulse_amp');
  const uEnergy = gl.getUniformLocation(prog, 'u_energy');
  const uIsDark = gl.getUniformLocation(prog, 'u_is_dark');
  const uBase = gl.getUniformLocation(prog, 'u_base');
  const uShadow = gl.getUniformLocation(prog, 'u_shadow');
  const uHighlight = gl.getUniformLocation(prog, 'u_highlight');
  const uAccent = gl.getUniformLocation(prog, 'u_accent');
  const uFluteAlpha = gl.getUniformLocation(prog, 'u_flute_alpha');
  const uGrainAlpha = gl.getUniformLocation(prog, 'u_grain_alpha');

  let glW = 0;
  let glH = 0;
  let contextLost = false;

  glCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
  });

  const parent = targetCanvas.parentNode;
  if (parent) {
    const prev = targetCanvas.previousElementSibling;
    if (prev instanceof HTMLCanvasElement && prev.dataset.ambientGl === 'true') {
      prev.remove();
    }
    parent.insertBefore(glCanvas, targetCanvas);
  }

  return {
    render({ w, h, time, px, py, flute, pulseRadius, pulseAmp, energy, pal }) {
      if (contextLost || w <= 0 || h <= 0) return false;
      // Render shader directly to GPU-backed backdrop canvas at 0.62x logical resolution (zero 2D copy)
      const scale = 0.62;
      const nextW = Math.max(64, Math.round(w * scale));
      const nextH = Math.max(64, Math.round(h * scale));
      if (nextW !== glW || nextH !== glH) {
        glW = nextW;
        glH = nextH;
        glCanvas.width = glW;
        glCanvas.height = glH;
      }

      gl.viewport(0, 0, glW, glH);
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      gl.uniform2f(uRes, glW, glH);
      gl.uniform1f(uTime, time);
      gl.uniform2f(uMouse, px, -py);
      gl.uniform1f(uFlute, flute);
      gl.uniform1f(uPulseR, pulseRadius);
      gl.uniform1f(uPulseAmp, pulseAmp);
      gl.uniform1f(uEnergy, energy);
      gl.uniform1f(uIsDark, pal.isDark ? 1 : 0);
      gl.uniform3f(uBase, pal.glBase[0], pal.glBase[1], pal.glBase[2]);
      gl.uniform3f(uShadow, pal.glShadow[0], pal.glShadow[1], pal.glShadow[2]);
      gl.uniform3f(uHighlight, pal.glHighlight[0], pal.glHighlight[1], pal.glHighlight[2]);
      gl.uniform3f(uAccent, pal.glAccent[0], pal.glAccent[1], pal.glAccent[2]);
      gl.uniform1f(uFluteAlpha, pal.glFluteAlpha);
      gl.uniform1f(uGrainAlpha, pal.glGrainAlpha);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    },
    dispose() {
      glCanvas.remove();
      if (buf) gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
    },
  };
}

// ============================================================================
// Drawing Primitives (Minimalist Acoustic Silk Wave & Radar Mode)
// ============================================================================

interface OpticalRipple {
  radius: number;
  maxRadius: number;
  speed: number;
  initialAlpha: number;
  alpha: number;
  lineWidth: number;
  accentWeight: number;
}

interface WavePacket {
  pos: number;
  speed: number;
  amp: number;
  width: number;
  freq: number;
}

interface RadarMarker {
  angle: number;
  radiusFrac: number;
  depth: number;
  size: number;
}

const RADAR_MARKERS: ReadonlyArray<RadarMarker> = [
  { angle: 0.42, radiusFrac: 0.24, depth: 0.65, size: 4.5 },
  { angle: 1.28, radiusFrac: 0.37, depth: 1.05, size: 5.5 },
  { angle: 2.15, radiusFrac: 0.29, depth: 0.85, size: 4.5 },
  { angle: 2.84, radiusFrac: 0.46, depth: 1.25, size: 6.0 },
  { angle: 3.74, radiusFrac: 0.34, depth: 0.9, size: 5.0 },
  { angle: 4.56, radiusFrac: 0.22, depth: 0.55, size: 4.0 },
  { angle: 5.32, radiusFrac: 0.44, depth: 1.15, size: 5.5 },
  { angle: 5.94, radiusFrac: 0.31, depth: 0.78, size: 4.5 },
];

function drawCrosshair(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  lineWidth = 1
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(x - size, y);
  ctx.lineTo(x + size, y);
  ctx.moveTo(x, y - size);
  ctx.lineTo(x, y + size);
  ctx.stroke();
  ctx.restore();
}

function drawScannerWedge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  angle: number,
  spanRad: number,
  accent: RGB,
  maxAlpha: number
): void {
  const steps = 10;
  ctx.save();
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const a1 = angle - t0 * spanRad;
    const a0 = angle - t1 * spanRad;
    const weight = Math.pow(1 - t0, 2.2);
    const fillAlpha = maxAlpha * weight;
    if (fillAlpha < 0.002) continue;

    ctx.beginPath();
    ctx.arc(cx, cy, outerR, a0, a1, false);
    if (innerR > 1) {
      ctx.arc(cx, cy, innerR, a1, a0, true);
    } else {
      ctx.lineTo(cx, cy);
    }
    ctx.closePath();
    ctx.fillStyle = rgba(accent, fillAlpha);
    ctx.fill();
  }
  ctx.restore();

  const x0 = cx + Math.cos(angle) * innerR;
  const y0 = cy + Math.sin(angle) * innerR;
  const x1 = cx + Math.cos(angle) * outerR;
  const y1 = cy + Math.sin(angle) * outerR;

  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  grad.addColorStop(0, rgba(accent, maxAlpha * 0.65));
  grad.addColorStop(0.65, rgba(accent, Math.min(0.75, maxAlpha * 3.1)));
  grad.addColorStop(1, rgba(accent, Math.min(0.86, maxAlpha * 3.9)));

  ctx.save();
  ctx.strokeStyle = grad;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.restore();
}

interface WaveDrawBuffers {
  primary: Float32Array;
  secondary: Float32Array;
  treble: Float32Array;
}

function softLimit(val: number, ceiling: number): number {
  if (ceiling <= 0) return 0;
  return ceiling * Math.tanh(val / ceiling);
}

function bandEnvelopeAtSmooth(bands: Float32Array, u: number): number {
  const len = bands.length;
  if (len <= 0) return 0;
  // Symmetric center-outward mapping with cosine interpolation + 3-tap spatial smoothing
  const dist = Math.abs(u - 0.5) * 2;
  const pos = dist * (len - 1);
  const i0 = Math.min(len - 1, Math.max(0, Math.floor(pos)));
  const i1 = Math.min(len - 1, i0 + 1);
  const t = 0.5 - 0.5 * Math.cos(Math.PI * (pos - i0));
  const s0 =
    ((bands[Math.max(0, i0 - 1)] ?? bands[i0] ?? 0) +
      2 * (bands[i0] ?? 0) +
      (bands[Math.min(len - 1, i0 + 1)] ?? bands[i0] ?? 0)) *
    0.25;
  const s1 =
    ((bands[Math.max(0, i1 - 1)] ?? bands[i1] ?? 0) +
      2 * (bands[i1] ?? 0) +
      (bands[Math.min(len - 1, i1 + 1)] ?? bands[i1] ?? 0)) *
    0.25;
  return s0 * (1 - t) + s1 * t;
}

function sampleTrailAt(trail: Float32Array, u: number, fracOffset: number): number {
  const len = trail.length;
  if (len <= 1) return 0;
  // u=0 corresponds to newest energy entering left edge; shifts smoothly rightward with fracOffset
  const fIdx = Math.max(0, Math.min(len - 1.0001, u * (len - 2) - fracOffset));
  const i0 = Math.floor(fIdx);
  const i1 = Math.min(len - 1, i0 + 1);
  const frac = fIdx - i0;
  return (trail[i0] ?? 0) * (1 - frac) + (trail[i1] ?? 0) * frac;
}

function traceSmoothForwardCurve(
  ctx: CanvasRenderingContext2D,
  w: number,
  ys: Float32Array,
  samples: number,
  moveToFirst: boolean
): void {
  const count = samples + 1;
  if (count < 2) return;
  if (moveToFirst) {
    ctx.moveTo(0, ys[0]);
  } else {
    ctx.lineTo(0, ys[0]);
  }
  for (let i = 1; i < count - 1; i++) {
    const xCur = (i / samples) * w;
    const xNext = ((i + 1) / samples) * w;
    const midX = (xCur + xNext) * 0.5;
    const midY = (ys[i] + ys[i + 1]) * 0.5;
    ctx.quadraticCurveTo(xCur, ys[i], midX, midY);
  }
  ctx.lineTo(w, ys[count - 1]);
}

function traceSmoothReverseCurve(
  ctx: CanvasRenderingContext2D,
  w: number,
  ys: Float32Array,
  samples: number
): void {
  const count = samples + 1;
  if (count < 2) return;
  ctx.lineTo(w, ys[count - 1]);
  for (let i = count - 2; i >= 1; i--) {
    const xCur = (i / samples) * w;
    const xPrev = ((i - 1) / samples) * w;
    const midX = (xCur + xPrev) * 0.5;
    const midY = (ys[i] + ys[i - 1]) * 0.5;
    ctx.quadraticCurveTo(xCur, ys[i], midX, midY);
  }
  ctx.lineTo(0, ys[0]);
}

function drawMinimalSilkWaves(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cy: number,
  phaseA: number,
  phaseB: number,
  phaseC: number,
  px: number,
  py: number,
  waveEnergy: number,
  audio: AudioEnergy,
  smoothBands: Float32Array,
  peakBands: Float32Array,
  energyTrail: Float32Array,
  trailFrac: number,
  samples: number,
  buffers: WaveDrawBuffers,
  packets: ReadonlyArray<WavePacket>,
  pal: AmbientPalette
): void {
  const audioPresence = Math.min(1, audio.rms * 3.2 + audio.bass * 1.15);
  const pointCount = samples + 1;
  const maxYOffset = Math.min(148, h * 0.3);

  const layerConfigs: Array<{
    ampBase: number;
    ampBoost: number;
    audioAmp: number;
    bandWeight: number;
    freqA: number;
    freqB: number;
    offset: number;
    phase: number;
    parallaxScale: number;
    lineWidth: number;
    glowWidth: number;
    tone: 'accent' | 'hairline' | 'treble';
    alpha: number;
    ys: Float32Array;
  }> = [
    // Layer 1: Primary engineering-orange liquid oscilloscope thread (Left -> Right Flow)
    {
      ampBase: 11,
      ampBoost: 24,
      audioAmp: audio.bass * 86 + audio.mid * 52 + audio.rms * 34,
      bandWeight: 0.9,
      freqA: 2.0,
      freqB: 4.1,
      offset: 0,
      phase: phaseA,
      parallaxScale: 1.0,
      lineWidth: 1.55 + audioPresence * 0.45,
      glowWidth: 5.5 + audio.bass * 4.0,
      tone: 'accent',
      alpha: (pal.isDark ? 0.56 : 0.48) + Math.min(0.36, audio.rms * 0.42 + waveEnergy * 0.16),
      ys: buffers.primary,
    },
    // Layer 2: Trailing phase-shifted harmonic ribbon (coherent Left -> Right Flow)
    {
      ampBase: 8,
      ampBoost: 18,
      audioAmp: audio.mid * 68 + audio.bass * 36 + audio.treble * 24,
      bandWeight: -0.78,
      freqA: 2.6,
      freqB: 5.3,
      offset: 1.15,
      phase: phaseB,
      parallaxScale: 1.15,
      lineWidth: 1.1,
      glowWidth: 0,
      tone: 'hairline',
      alpha: (pal.isDark ? 0.24 : 0.19) + Math.min(0.28, audio.mid * 0.3),
      ys: buffers.secondary,
    },
    // Layer 3: High-frequency treble overtone shimmer (coherent Left -> Right Flow)
    {
      ampBase: 4.5,
      ampBoost: 12,
      audioAmp: audio.treble * 58 + audio.mid * 34,
      bandWeight: 0.7,
      freqA: 3.9,
      freqB: 7.8,
      offset: 2.35,
      phase: phaseC,
      parallaxScale: 0.85,
      lineWidth: 0.78,
      glowWidth: 0,
      tone: 'treble',
      alpha: (pal.isDark ? 0.17 : 0.13) + Math.min(0.32, audio.treble * 0.36),
      ys: buffers.treble,
    },
  ];

  for (let lIdx = 0; lIdx < layerConfigs.length; lIdx++) {
    const cfg = layerConfigs[lIdx];
    const ys = cfg.ys;
    const layerCy = cy + py * 4 * (cfg.parallaxScale - 0.9);
    const phaseParallax = px * 0.22 * cfg.parallaxScale;
    const baseAmp = cfg.ampBase + waveEnergy * cfg.ampBoost;

    for (let i = 0; i < pointCount; i++) {
      const u = i / samples;
      const env = Math.sin(Math.PI * u);
      const shapedEnv = Math.pow(env, 0.84);
      const bandVal = audioPresence > 0.01 ? bandEnvelopeAtSmooth(smoothBands, u) : 0;
      const trailVal = audioPresence > 0.01 ? sampleTrailAt(energyTrail, u, trailFrac) : 0;
      const flowEnergy = trailVal * 0.65 + bandVal * 0.35;

      // Coherent left-to-right traveling wave kinematics
      const thetaA = u * Math.PI * 2 * cfg.freqA - cfg.phase + phaseParallax;
      const thetaB = u * Math.PI * 2 * cfg.freqB - cfg.phase * 1.38 + cfg.offset;

      const totalAmp = baseAmp + cfg.audioAmp * (0.48 + flowEnergy * 0.72);
      let yOffset =
        (Math.sin(thetaA) * 0.68 + Math.sin(thetaB) * 0.32) * totalAmp * shapedEnv;

      if (flowEnergy > 0.005) {
        yOffset +=
          flowEnergy * 34 * cfg.bandWeight * audioPresence * shapedEnv * Math.cos(thetaA * 0.5);
      }

      for (const pkt of packets) {
        const dist = (u - pkt.pos) / pkt.width;
        if (Math.abs(dist) < 3.2) {
          const gaussian = Math.exp(-0.5 * dist * dist);
          yOffset +=
            Math.sin((u - pkt.pos) * Math.PI * 2 * pkt.freq - cfg.phase * 0.45) *
            pkt.amp *
            gaussian *
            shapedEnv;
        }
      }

      // Soft asymptotic limiter prevents hard flat-top ceiling clipping
      ys[i] = layerCy + softLimit(yOffset, maxYOffset);
    }
  }

  // Layer 4 (Behind Threads): 64-needle symmetric FFT spectrum raster + Peak-Hold micro-caps
  if (audioPresence > 0.03) {
    const needleCount = 64;
    const maxNeedleH = Math.min(92, h * 0.2);
    const stemCol = rgba(pal.hairline, (pal.isDark ? 0.22 : 0.17) * audioPresence);

    ctx.save();
    ctx.strokeStyle = stemCol;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let n = 0; n < needleCount; n++) {
      const u = 0.06 + (n / (needleCount - 1)) * 0.88;
      const env = Math.pow(Math.sin(Math.PI * u), 0.72);
      const bandVal = bandEnvelopeAtSmooth(smoothBands, u);
      const rawH = (2.5 + bandVal * maxNeedleH * (0.42 + 0.58 * audioPresence)) * env;
      const needleH = softLimit(rawH, maxNeedleH);
      const x = Math.round(u * w) + 0.5;
      ctx.moveTo(x, cy - needleH);
      ctx.lineTo(x, cy + needleH);
    }
    ctx.stroke();

    for (let n = 0; n < needleCount; n++) {
      const u = 0.06 + (n / (needleCount - 1)) * 0.88;
      const env = Math.pow(Math.sin(Math.PI * u), 0.72);
      const peakVal = bandEnvelopeAtSmooth(peakBands, u);
      const rawPeakH = (2.5 + peakVal * maxNeedleH * (0.42 + 0.58 * audioPresence)) * env;
      const peakH = softLimit(rawPeakH, maxNeedleH);
      if (peakH < 4.5) continue;
      const x = Math.round(u * w) - 0.5;
      ctx.fillStyle = rgba(pal.accent, Math.min(0.84, (0.28 + peakVal * 0.54) * audioPresence));
      ctx.fillRect(x, cy - peakH - 2, 2, 2);
      ctx.fillRect(x, cy + peakH, 2, 2);
    }
    ctx.restore();
  }

  // Layer 0: Translucent optical ribbon fill between Primary & Harmonic threads
  const yPrimary = layerConfigs[0].ys;
  const ySecondary = layerConfigs[1].ys;
  const ribbonAlpha = (pal.isDark ? 0.032 : 0.024) + audioPresence * (pal.isDark ? 0.11 : 0.085);
  const ribbonGrad = ctx.createLinearGradient(0, 0, w, 0);
  ribbonGrad.addColorStop(0, rgba(pal.accent, 0));
  ribbonGrad.addColorStop(0.15, rgba(pal.accent, ribbonAlpha * 0.45));
  ribbonGrad.addColorStop(0.5, rgba(pal.accent, ribbonAlpha));
  ribbonGrad.addColorStop(0.85, rgba(pal.accent, ribbonAlpha * 0.45));
  ribbonGrad.addColorStop(1, rgba(pal.accent, 0));

  ctx.save();
  ctx.beginPath();
  traceSmoothForwardCurve(ctx, w, yPrimary, samples, true);
  traceSmoothReverseCurve(ctx, w, ySecondary, samples);
  ctx.closePath();
  ctx.fillStyle = ribbonGrad;
  ctx.fill();
  ctx.restore();

  // Stroke Layers 3 -> 2 -> 1 back-to-front using smooth quadratic curves
  for (let lIdx = layerConfigs.length - 1; lIdx >= 0; lIdx--) {
    const cfg = layerConfigs[lIdx];
    const ys = cfg.ys;
    const col = cfg.tone === 'accent' ? pal.accent : cfg.tone === 'treble' ? pal.hairlineSoft : pal.hairline;
    const peakAlpha = Math.min(0.88, cfg.alpha);

    const strokeGrad = ctx.createLinearGradient(0, 0, w, 0);
    strokeGrad.addColorStop(0, rgba(col, 0));
    strokeGrad.addColorStop(0.12, rgba(col, peakAlpha * 0.52));
    strokeGrad.addColorStop(0.5, rgba(col, peakAlpha));
    strokeGrad.addColorStop(0.88, rgba(col, peakAlpha * 0.52));
    strokeGrad.addColorStop(1, rgba(col, 0));

    ctx.save();
    ctx.beginPath();
    traceSmoothForwardCurve(ctx, w, ys, samples, true);

    if (cfg.glowWidth > 0) {
      const glowGrad = ctx.createLinearGradient(0, 0, w, 0);
      const glowAlpha = (pal.isDark ? 0.12 : 0.085) + Math.min(0.14, audio.bass * 0.14 + waveEnergy * 0.06);
      glowGrad.addColorStop(0, rgba(col, 0));
      glowGrad.addColorStop(0.18, rgba(col, glowAlpha * 0.6));
      glowGrad.addColorStop(0.5, rgba(col, glowAlpha));
      glowGrad.addColorStop(0.82, rgba(col, glowAlpha * 0.6));
      glowGrad.addColorStop(1, rgba(col, 0));
      ctx.strokeStyle = glowGrad;
      ctx.lineWidth = cfg.glowWidth;
      ctx.stroke();
    }

    ctx.strokeStyle = strokeGrad;
    ctx.lineWidth = cfg.lineWidth;
    ctx.stroke();
    ctx.restore();
  }
}

function drawRipples(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  ripples: ReadonlyArray<OpticalRipple>,
  pal: AmbientPalette
): void {
  if (ripples.length === 0) return;
  ctx.save();
  for (const r of ripples) {
    if (r.alpha <= 0.004) continue;
    const col = r.accentWeight >= 0.5 ? pal.accent : pal.hairline;
    ctx.strokeStyle = rgba(col, r.alpha);
    ctx.lineWidth = r.lineWidth;
    ctx.beginPath();
    ctx.arc(cx, cy, r.radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

// ============================================================================
// Mount / Lifecycle Controller
// ============================================================================

export function mountAmbientBackdrop(canvas: HTMLCanvasElement, opts: AmbientBackdropOptions): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};

  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const ac = new AbortController();
  const { signal } = ac;

  const glStudio = createWebGLStudioRenderer(canvas);

  let width = 0;
  let height = 0;
  let dpr = 1;
  let fxMode: FxMode = getFxMode();
  let palette: AmbientPalette = resolvePalette();
  let reducedMotion = prefersReducedMotion();

  let rafId = 0;
  let lastFrameTs = 0;
  let elapsed = opts.variant === 'boot' ? 1.8 : 0.4;
  let isIntersecting = true;

  let targetPx = 0;
  let targetPy = 0;
  let px = 0;
  let py = 0;

  let waveEnergy = 0;
  let sheenFlash = 0;
  let glPulseR = 0;
  let glPulseAmp = 0;
  let ripples: OpticalRipple[] = [];
  let packets: WavePacket[] = [];

  const smoothAudio: AudioEnergy = { bass: 0, mid: 0, treble: 0, rms: 0 };
  const audioVel: AudioEnergy = { bass: 0, mid: 0, treble: 0, rms: 0 };
  const BAND_COUNT = 32;
  const TRAIL_LEN = 96;
  const smoothBands = new Float32Array(BAND_COUNT);
  const peakBands = new Float32Array(BAND_COUNT);
  const bandVel = new Float32Array(BAND_COUNT);
  const rawBands = new Float32Array(BAND_COUNT);
  const energyTrail = new Float32Array(TRAIL_LEN);
  let trailAccum = 0;
  let trailHeadSmooth = 0;
  let prevRawBass = 0;
  let beatCooldown = 0;

  let wavePhaseA = opts.variant === 'boot' ? 1.8 : 0.4;
  let wavePhaseB = 1.55;
  let wavePhaseC = 2.8;

  let waveSamples = 128;
  let waveBuffers: WaveDrawBuffers = {
    primary: new Float32Array(waveSamples + 1),
    secondary: new Float32Array(waveSamples + 1),
    treble: new Float32Array(waveSamples + 1),
  };

  let cachedLeft = 0;
  let cachedDocTop = 0;
  let cachedW = 0;
  let cachedH = 0;

  const updateCanvasSize = (): boolean => {
    const rect = canvas.getBoundingClientRect();
    cachedLeft = rect.left;
    cachedDocTop = rect.top + window.scrollY;
    cachedW = rect.width;
    cachedH = rect.height;

    const nextW = Math.round(rect.width);
    const nextH = Math.round(rect.height);
    const nextDpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

    const changed = nextW !== width || nextH !== height || nextDpr !== dpr;
    width = nextW;
    height = nextH;
    dpr = nextDpr;

    if (changed && width > 0 && height > 0) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      const nextSamples = Math.max(88, Math.min(180, Math.round(width / 9)));
      if (nextSamples !== waveSamples || waveBuffers.primary.length !== nextSamples + 1) {
        waveSamples = nextSamples;
        waveBuffers = {
          primary: new Float32Array(nextSamples + 1),
          secondary: new Float32Array(nextSamples + 1),
          treble: new Float32Array(nextSamples + 1),
        };
      }
    }

    return width > 0 && height > 0;
  };

  const isCanvasActive = (): boolean => {
    return width > 0 && height > 0 && !document.hidden && isIntersecting;
  };

  const paintShaderBackdrop = (t: number, fluteAmount: number): boolean => {
    if (!glStudio) return false;
    const energy = Math.min(
      1.2,
      waveEnergy * 0.55 + smoothAudio.bass * 0.52 + smoothAudio.rms * 0.34 + sheenFlash * 0.5
    );
    return glStudio.render({
      w: width,
      h: height,
      time: t,
      px,
      py,
      flute: fluteAmount,
      pulseRadius: glPulseR,
      pulseAmp: glPulseAmp,
      energy,
      pal: palette,
    });
  };

  const paintFallbackSoftbox = () => {
    const grad = ctx.createRadialGradient(
      width * 0.5 + px * 32,
      height * 0.48 + py * 20,
      20,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.65
    );
    grad.addColorStop(0, rgba(palette.sheen, palette.isDark ? 0.06 : 0.42));
    grad.addColorStop(0.55, rgba(palette.sheenWarm, palette.isDark ? 0.03 : 0.04));
    grad.addColorStop(1, rgba(palette.sheen, 0));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  };

  const renderOptic = (t: number, fluteAmount: number, showWave: boolean) => {
    const drewShader = paintShaderBackdrop(t, fluteAmount);
    if (!drewShader) {
      paintFallbackSoftbox();
    }

    const cy = height * 0.5 + py * 4;
    if (showWave) {
      drawMinimalSilkWaves(
        ctx,
        width,
        height,
        cy,
        wavePhaseA,
        wavePhaseB,
        wavePhaseC,
        px,
        py,
        waveEnergy,
        smoothAudio,
        smoothBands,
        peakBands,
        energyTrail,
        trailAccum,
        waveSamples,
        waveBuffers,
        packets,
        palette
      );
    }

    if (ripples.length > 0 && fxMode === 'radar') {
      drawRipples(ctx, width * 0.5 + px * 12, cy, ripples, palette);
    }
  };

  const renderRadar = (t: number) => {
    paintShaderBackdrop(t, 0.0);
    const minDim = Math.min(width, height);
    const cx = width * 0.5 + px * 14;
    const cy = height * 0.5 + py * 12;
    const radii = [minDim * 0.18, minDim * 0.29, minDim * 0.4, minDim * 0.51];

    ctx.save();
    ctx.strokeStyle = rgba(palette.hairlineSoft, palette.isDark ? 0.09 : 0.085);
    ctx.lineWidth = 0.85;
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.moveTo(cx - radii[3] * 1.18, cy);
    ctx.lineTo(cx + radii[3] * 1.18, cy);
    ctx.moveTo(cx, cy - radii[3] * 1.12);
    ctx.lineTo(cx, cy + radii[3] * 1.12);
    ctx.stroke();
    ctx.setLineDash([]);

    radii.forEach((r, idx) => {
      ctx.strokeStyle = rgba(
        idx === 2 ? palette.hairline : palette.hairlineSoft,
        idx === 2 ? (palette.isDark ? 0.2 : 0.17) : palette.isDark ? 0.12 : 0.11
      );
      ctx.lineWidth = idx === 2 ? 1.1 : 0.85;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    const tickRing = radii[2];
    for (let deg = 0; deg < 360; deg += 5) {
      const a = (deg * Math.PI) / 180;
      const isMajor = deg % 15 === 0;
      const isCardinal = deg % 90 === 0;
      const len = isCardinal ? 12 : isMajor ? 7.5 : 3.2;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      ctx.strokeStyle = rgba(
        isCardinal ? palette.hairline : palette.hairlineSoft,
        isCardinal ? (palette.isDark ? 0.36 : 0.3) : isMajor ? (palette.isDark ? 0.2 : 0.16) : 0.1
      );
      ctx.lineWidth = isCardinal ? 1.25 : 0.8;
      ctx.beginPath();
      ctx.moveTo(cx + cos * (tickRing - len * 0.45), cy + sin * (tickRing - len * 0.45));
      ctx.lineTo(cx + cos * (tickRing + len * 0.55), cy + sin * (tickRing + len * 0.55));
      ctx.stroke();
    }
    ctx.restore();

    const scanAngle = ((t / 11) * Math.PI * 2 - Math.PI * 0.5) % (Math.PI * 2);
    drawScannerWedge(
      ctx,
      cx,
      cy,
      radii[0] * 0.55,
      radii[3],
      scanAngle,
      (36 * Math.PI) / 180,
      palette.accent,
      palette.isDark ? 0.21 : 0.18
    );

    for (const m of RADAR_MARKERS) {
      const driftAngle = m.angle + Math.sin(t * 0.35 + m.angle) * 0.04;
      const dist = minDim * m.radiusFrac;
      const mx = cx + Math.cos(driftAngle) * dist + px * 16 * m.depth;
      const my = cy + Math.sin(driftAngle) * dist + py * 14 * m.depth;

      let delta = (scanAngle - driftAngle) % (Math.PI * 2);
      if (delta < 0) delta += Math.PI * 2;
      const ping = delta < 0.9 ? Math.pow(1 - delta / 0.9, 2.4) : 0;

      const baseCol = ping > 0.15 ? palette.accent : palette.hairline;
      const baseAlpha = (palette.isDark ? 0.24 : 0.2) + ping * 0.62;
      drawCrosshair(ctx, mx, my, m.size, rgba(baseCol, baseAlpha), ping > 0.15 ? 1.25 : 0.95);
    }

    drawRipples(ctx, cx, cy, ripples, palette);
  };

  const renderFrame = (t: number) => {
    if (width <= 0 || height <= 0) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    if (fxMode === 'radar') {
      renderRadar(t);
    } else if (fxMode === 'hybrid') {
      renderOptic(t, 0.18, true);
    } else if (fxMode === 'sweep') {
      renderOptic(t, 0.0, false);
    } else {
      // Default 'wave' -> OPTIC: Fluted optical glass + film-grain studio light + 2-thread silk wave
      renderOptic(t, 1.0, true);
    }

    ctx.restore();
  };

  const stepPhysics = (dt: number) => {
    const smooth = 1 - Math.exp(-4.0 * dt);
    px += (targetPx - px) * smooth;
    py += (targetPy - py) * smooth;

    const rawAudio = sampleRawAudioEnergy();
    const beatDelta = rawAudio.bass - prevRawBass;
    prevRawBass = rawAudio.bass;
    beatCooldown = Math.max(0, beatCooldown - dt);
    if (beatDelta > 0.16 && rawAudio.bass > 0.35 && beatCooldown <= 0 && packets.length < 8) {
      beatCooldown = 0.28;
      const pktAmp = 14 + rawAudio.bass * 20;
      packets.push({
        pos: 0.08,
        speed: 0.46 + rawAudio.bass * 0.16,
        amp: pktAmp,
        width: 0.11,
        freq: 5.5,
      });
    }

    // Exact analytical critically-damped harmonic spring (C² smooth, zero overshoot or stiffness jumps)
    const omegaAudio = 9.2;
    const fAudio = 1 + 2 * dt * omegaAudio;
    const ooAudio = omegaAudio * omegaAudio;
    const hooAudio = dt * ooAudio;
    const hhooAudio = dt * hooAudio;
    const detInvAudio = 1 / (fAudio + hhooAudio);
    const stepSpringAudio = (key: keyof AudioEnergy, target: number) => {
      const cur = smoothAudio[key];
      const vel = audioVel[key];
      const nextPos = (fAudio * cur + dt * vel + hhooAudio * target) * detInvAudio;
      const nextVel = (vel + hooAudio * (target - cur)) * detInvAudio;
      audioVel[key] = nextVel;
      smoothAudio[key] = Math.max(0, Math.min(1.25, nextPos));
    };

    stepSpringAudio('bass', rawAudio.bass);
    stepSpringAudio('mid', rawAudio.mid);
    stepSpringAudio('treble', rawAudio.treble);
    stepSpringAudio('rms', rawAudio.rms);

    const hasBands = sampleSpectrumBands(rawBands);
    const omegaBand = 8.0;
    const fBand = 1 + 2 * dt * omegaBand;
    const ooBand = omegaBand * omegaBand;
    const hooBand = dt * ooBand;
    const hhooBand = dt * hooBand;
    const detInvBand = 1 / (fBand + hhooBand);
    const peakDecay = dt * 0.36;
    for (let b = 0; b < BAND_COUNT; b++) {
      const target = hasBands ? rawBands[b] : 0;
      const cur = smoothBands[b];
      const vel = bandVel[b];
      const nextPos = (fBand * cur + dt * vel + hhooBand * target) * detInvBand;
      const nextVel = (vel + hooBand * (target - cur)) * detInvBand;
      bandVel[b] = nextVel;
      const clampedVal = Math.max(0, Math.min(1.25, nextPos));
      smoothBands[b] = clampedVal;
      if (clampedVal > peakBands[b]) {
        peakBands[b] = clampedVal;
      } else {
        peakBands[b] = Math.max(0, peakBands[b] - peakDecay);
      }
    }

    // Coherent left-to-right traveling tape-head energy ribbon
    const feedTarget = Math.min(1.1, smoothAudio.bass * 0.58 + smoothAudio.mid * 0.42 + smoothAudio.rms * 0.35);
    trailHeadSmooth += (feedTarget - trailHeadSmooth) * (1 - Math.exp(-12 * dt));
    trailAccum += dt * (28 + smoothAudio.rms * 24);
    while (trailAccum >= 1) {
      trailAccum -= 1;
      for (let t = TRAIL_LEN - 1; t >= 1; t--) {
        energyTrail[t] = energyTrail[t - 1] * 0.996;
      }
      energyTrail[0] = trailHeadSmooth;
    }

    // Coherent forward phase integrators (Left -> Right traveling wave motion)
    wavePhaseA += dt * (1.05 + smoothAudio.rms * 1.4 + smoothAudio.mid * 0.55);
    wavePhaseB += dt * (0.78 + smoothAudio.mid * 1.1);
    wavePhaseC += dt * (1.42 + smoothAudio.treble * 1.3);

    waveEnergy *= Math.exp(-2.45 * dt);
    if (waveEnergy < 0.002) waveEnergy = 0;

    sheenFlash *= Math.exp(-4.2 * dt);
    if (sheenFlash < 0.002) sheenFlash = 0;

    if (glPulseAmp > 0.002) {
      glPulseR += dt * 0.72;
      glPulseAmp *= Math.exp(-2.2 * dt);
    } else {
      glPulseAmp = 0;
      glPulseR = 0;
    }

    if (ripples.length > 0) {
      const alive: OpticalRipple[] = [];
      for (const r of ripples) {
        r.radius += r.speed * dt;
        const progress = r.radius / r.maxRadius;
        const fade = Math.max(0, 1 - progress);
        r.alpha = r.initialAlpha * fade * fade;
        if (progress < 1 && r.alpha > 0.004) {
          alive.push(r);
        }
      }
      ripples = alive;
    }

    if (packets.length > 0) {
      const alivePkts: WavePacket[] = [];
      for (const p of packets) {
        p.pos += p.speed * dt;
        p.amp *= Math.exp(-1.35 * dt);
        if (p.pos < 1.25 && p.pos > -0.25 && p.amp > 0.4) {
          alivePkts.push(p);
        }
      }
      packets = alivePkts;
    }
  };

  const stopLoop = () => {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastFrameTs = 0;
  };

  const tick = (now: number) => {
    rafId = 0;
    if (signal.aborted || reducedMotion || !isCanvasActive()) {
      lastFrameTs = 0;
      return;
    }

    const dt = lastFrameTs ? Math.min(0.05, Math.max(0.001, (now - lastFrameTs) / 1000)) : 1 / 60;
    lastFrameTs = now;
    elapsed += dt;

    stepPhysics(dt);
    renderFrame(elapsed);

    rafId = window.requestAnimationFrame(tick);
  };

  const syncLoop = () => {
    if (signal.aborted) return;
    const hasSize = updateCanvasSize();
    if (!hasSize) {
      stopLoop();
      return;
    }

    if (reducedMotion) {
      stopLoop();
      renderFrame(3.2);
      return;
    }

    if (isCanvasActive()) {
      if (!rafId) {
        lastFrameTs = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    } else {
      stopLoop();
    }
  };

  const spawnPulse = (intensity: number, kind: AmbientPulseKind) => {
    if (reducedMotion || !isCanvasActive()) return;

    const minDim = Math.min(width, height);
    const clamped = Math.min(1.5, Math.max(0.1, intensity));

    waveEnergy = Math.min(1.5, waveEnergy + clamped * (kind === 'tick' ? 0.3 : 0.6));
    glPulseR = 0.08;
    glPulseAmp = Math.min(1.0, (kind === 'shutter' || kind === 'latch' ? 0.9 : 0.55) * clamped);

    if (packets.length < 8) {
      const amp = (12 + clamped * 18) * (kind === 'tick' ? 0.55 : 1);
      packets.push(
        { pos: 0.5, speed: 0.52 + clamped * 0.16, amp, width: 0.085, freq: 7.5 },
        { pos: 0.5, speed: -(0.52 + clamped * 0.16), amp, width: 0.085, freq: 7.5 }
      );
    }

    if (kind === 'shutter' || kind === 'latch') {
      sheenFlash = Math.min(1.2, sheenFlash + clamped * (kind === 'shutter' ? 0.95 : 0.6));
    } else if (kind === 'click') {
      sheenFlash = Math.min(1, sheenFlash + clamped * 0.25);
    }

    if (fxMode === 'radar') {
      const startR = minDim * 0.14;
      const maxR = minDim * (kind === 'tick' ? 0.42 : 0.56);
      if (ripples.length >= 8) ripples.shift();
      const mainAlpha = Math.min(0.7, (palette.isDark ? 0.4 : 0.36) * clamped + 0.12);
      ripples.push({
        radius: startR,
        maxRadius: maxR,
        speed: (maxR - startR) * 1.2,
        initialAlpha: mainAlpha,
        alpha: mainAlpha,
        lineWidth: 1.25,
        accentWeight: kind === 'tick' ? 0.55 : 1,
      });
    }
  };

  const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const pointerHost: EventTarget = opts.pointerTarget || window;

  if (!isCoarse) {
    pointerHost.addEventListener(
      'pointermove',
      (event) => {
        if (cachedW <= 0 || cachedH <= 0) return;
        const e = event as PointerEvent;
        const rectTop = cachedDocTop - window.scrollY;
        const nx = ((e.clientX - cachedLeft) / cachedW) * 2 - 1;
        const ny = ((e.clientY - rectTop) / cachedH) * 2 - 1;
        targetPx = Math.max(-1, Math.min(1, nx));
        targetPy = Math.max(-1, Math.min(1, ny));
      },
      { passive: true, signal }
    );

    if (opts.pointerTarget) {
      opts.pointerTarget.addEventListener(
        'pointerleave',
        () => {
          targetPx = 0;
          targetPy = 0;
        },
        { passive: true, signal }
      );
    }
  }

  window.addEventListener(
    FX_CHANGE_EVENT,
    (event) => {
      const detail = (event as CustomEvent<{ mode?: FxMode }>).detail;
      fxMode = normalizeFxMode(detail?.mode ?? getFxMode());
      if (reducedMotion) {
        renderFrame(3.2);
      }
    },
    { signal }
  );

  window.addEventListener(
    AMBIENT_PULSE_EVENT,
    (event) => {
      const detail = (event as CustomEvent<{ intensity?: number; kind?: AmbientPulseKind }>).detail;
      spawnPulse(detail?.intensity ?? 0.85, detail?.kind ?? 'click');
    },
    { signal }
  );

  const syncPaletteAndPaint = () => {
    palette = resolvePalette();
    if (reducedMotion && width > 0 && height > 0) {
      renderFrame(3.2);
    }
  };

  window.addEventListener('archive:theme-change', syncPaletteAndPaint, { signal });
  document.addEventListener('visibilitychange', syncLoop, { signal });

  const themeObserver = new MutationObserver(syncPaletteAndPaint);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  });

  const rmMedia = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  if (rmMedia) {
    rmMedia.addEventListener(
      'change',
      () => {
        reducedMotion = rmMedia.matches;
        syncLoop();
      },
      { signal }
    );
  }

  const resizeObserver =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          const rect = canvas.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            isIntersecting = rect.bottom > -40 && rect.top < window.innerHeight + 40;
          }
          syncLoop();
        })
      : null;
  resizeObserver?.observe(canvas);

  const intersectionObserver =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(
          (entries) => {
            const entry = entries[0];
            if (!entry) return;
            isIntersecting = entry.isIntersecting;
            syncLoop();
          },
          { threshold: 0.01 }
        )
      : null;
  intersectionObserver?.observe(canvas);

  syncLoop();

  return () => {
    ac.abort();
    stopLoop();
    glStudio?.dispose();
    themeObserver.disconnect();
    resizeObserver?.disconnect();
    intersectionObserver?.disconnect();
    ripples = [];
    packets = [];
  };
}
