import { emitAmbientPulse } from '@/lib/ambient-canvas';
import type {
  LizOsAppController,
  LizOsDir,
  LizOsHostApi,
  PetMood,
  PetState,
} from '@/lib/lizos/types';
import { prefersReducedMotion } from '@/lib/motion';
import { playSound } from '@/lib/sound';
import { getTapePlayer, type TapePlayerState } from '@/lib/tape-player';

type PetActionId = 'feed' | 'ping' | 'sleep';
type BurstKind = 'heart' | 'note' | 'zzz' | 'spark';

interface DotParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  kind: BurstKind;
  color: string;
}

const PET_STYLE_ID = 'lizos-pet-styles';

function ensurePetStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(PET_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = PET_STYLE_ID;
  style.textContent = `
.lizos-pet {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 6px;
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
  background: #07080A;
  color: #F5F7FA;
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-variant-numeric: tabular-nums;
  user-select: none;
}

.lizos-pet-stage-wrap {
  display: flex;
  flex-direction: column;
  flex: 0 0 66%;
  min-height: 112px;
  gap: 4px;
}

.lizos-pet-telemetry {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 18px;
  flex-shrink: 0;
}

.lizos-pet-id {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: #FFFFFF;
  white-space: nowrap;
  flex-shrink: 0;
}

.lizos-pet-lvl {
  color: #6D7684;
  font-weight: 600;
}

.lizos-pet-energy-wrap {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1 1 auto;
  min-width: 44px;
  max-width: 110px;
}

.lizos-pet-energy-label {
  font-size: 7.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: #6D7684;
}

.lizos-pet-energy-track {
  position: relative;
  flex: 1 1 auto;
  height: 3px;
  border-radius: 999px;
  background: rgba(109, 118, 132, 0.22);
  overflow: hidden;
}

.lizos-pet-energy-fill {
  display: block;
  height: 100%;
  width: 80%;
  border-radius: 999px;
  background: #FFFFFF;
  transition: width 180ms ease, background-color 180ms ease;
}

.lizos-pet-mood {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 15px;
  padding: 0 6px;
  border-radius: 999px;
  border: 1px solid rgba(109, 118, 132, 0.34);
  font-size: 7.5px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: #F5F7FA;
  white-space: nowrap;
  flex-shrink: 0;
  transition: border-color 140ms ease, color 140ms ease;
}

.lizos-pet-mood[data-accent="true"] {
  border-color: #E05320;
  color: #E05320;
}

.lizos-pet-mood[data-sleep="true"] {
  border-color: rgba(109, 118, 132, 0.22);
  color: #6D7684;
}

.lizos-pet-canvas-box {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  border-top: 1px solid rgba(109, 118, 132, 0.18);
  border-bottom: 1px solid rgba(109, 118, 132, 0.18);
  background: #07080A;
  overflow: hidden;
}

.lizos-pet-canvas {
  display: block;
  width: 100%;
  height: 100%;
  cursor: pointer;
}

.lizos-pet-actions {
  display: flex;
  align-items: center;
  justify-content: space-evenly;
  gap: 10px;
  flex: 1 1 34%;
  min-height: 0;
  padding: 2px 8px 0;
}

.lizos-pet-key {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  width: 54px;
  height: 54px;
  border-radius: 999px;
  border: 1.5px solid rgba(109, 118, 132, 0.34);
  background: #0B0D11;
  color: #F5F7FA;
  font-family: inherit;
  cursor: pointer;
  transition: border-color 110ms ease, transform 80ms ease, color 110ms ease;
}

.lizos-pet-key:hover {
  border-color: #F5F7FA;
}

.lizos-pet-key:active {
  transform: scale(0.95);
}

.lizos-pet-key[data-active="true"] {
  border-color: #E05320;
  color: #FFFFFF;
}

.lizos-pet-key-pip {
  width: 4px;
  height: 4px;
  border-radius: 999px;
  background: #6D7684;
  transition: background-color 110ms ease;
}

.lizos-pet-key[data-active="true"] .lizos-pet-key-pip,
.lizos-pet-key[data-engaged="true"] .lizos-pet-key-pip {
  background: #E05320;
}

.lizos-pet-key-label {
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.11em;
  line-height: 1;
}

.lizos-pet button:focus-visible {
  outline: 1px solid #E05320;
  outline-offset: 2px;
}
`;
  document.head.appendChild(style);
}

function drawRoundedPixel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  radius: number
): void {
  const r = Math.min(radius, size * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + size - r, y);
  ctx.quadraticCurveTo(x + size, y, x + size, y + r);
  ctx.lineTo(x + size, y + size - r);
  ctx.quadraticCurveTo(x + size, y + size, x + size - r, y + size);
  ctx.lineTo(x + r, y + size);
  ctx.quadraticCurveTo(x, y + size, x, y + size - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
}

const PIXEL_HEART: readonly string[] = [
  '101',
  '111',
  '010',
];

const PIXEL_NOTE: readonly string[] = [
  '011',
  '010',
  '110',
];

const PIXEL_Z: readonly string[] = [
  '111',
  '010',
  '111',
];

const PIXEL_SPARK: readonly string[] = [
  '010',
  '101',
  '010',
];

export function createPetApp(): LizOsAppController {
  let host: LizOsHostApi | null = null;
  let rootEl: HTMLElement | null = null;

  let active = false;
  let destroyed = false;
  let actionIdx = 0;

  let lvlEl: HTMLElement | null = null;
  let energyFillEl: HTMLElement | null = null;
  let moodEl: HTMLElement | null = null;
  let canvasEl: HTMLCanvasElement | null = null;
  let keyBtns: HTMLButtonElement[] = [];
  let sleepLabelEl: HTMLElement | null = null;
  let sleepBtnEl: HTMLButtonElement | null = null;

  let rafId: number | null = null;
  let lastFrameTs = 0;
  let simTime = 0;
  let patrolPos = 0.5; // normalized 0..1 across walk span
  let patrolDir: 1 | -1 = 1;
  let patrolPauseTimer = 0.8;
  let musicNoteCooldown = 0;
  let sleepZCooldown = 0;
  let smoothBeat = 0;
  const particles: DotParticle[] = [];

  let unsubPet: (() => void) | null = null;
  let unsubTape: (() => void) | null = null;
  let domAbort: AbortController | null = null;

  function safePetState(): PetState {
    if (host) return host.pet.getState();
    return {
      name: 'UNIT-07',
      level: 1,
      xp: 0,
      xpMax: 100,
      energy: 82,
      mood: 'IDLE',
      sleeping: false,
      feedCount: 0,
      lastAction: 'BOOT',
    };
  }

  function safeTapeState(): TapePlayerState {
    if (host) return host.getTapeState();
    return getTapePlayer().getState();
  }

  function isGrooving(): boolean {
    return safeTapeState().playing;
  }

  function resolveEffectiveMood(pet: PetState): PetMood {
    if (pet.sleeping) return 'SLEEP';
    if (pet.mood === 'HAPPY' || pet.mood === 'GROOVE' || pet.mood === 'FOCUSED') {
      return pet.mood;
    }
    if (isGrooving()) return 'GROOVE';
    return pet.mood;
  }

  function syncTelemetryDom(): void {
    const pet = safePetState();
    const effMood = resolveEffectiveMood(pet);

    if (lvlEl) {
      lvlEl.textContent = `LVL ${String(pet.level).padStart(2, '0')}`;
    }

    if (energyFillEl) {
      const pct = Math.min(100, Math.max(0, pet.energy));
      energyFillEl.style.width = `${pct}%`;
      energyFillEl.style.backgroundColor =
        pct <= 25 ? '#E05320' : pet.sleeping ? '#6D7684' : '#FFFFFF';
    }

    if (moodEl) {
      moodEl.textContent = effMood;
      moodEl.dataset.accent = String(effMood === 'GROOVE' || effMood === 'HAPPY');
      moodEl.dataset.sleep = String(pet.sleeping);
    }

    if (sleepLabelEl && sleepBtnEl) {
      sleepLabelEl.textContent = pet.sleeping ? 'WAKE' : 'SLEEP';
      sleepBtnEl.dataset.engaged = String(pet.sleeping);
    }
  }

  function syncActionKeysDom(): void {
    keyBtns.forEach((btn, idx) => {
      const isAct = idx === actionIdx;
      btn.dataset.active = String(isAct);
      btn.setAttribute('aria-pressed', String(isAct));
    });
  }

  function syncChrome(): void {
    if (!host || !active) return;
    const pet = safePetState();
    host.setModeLabel(`PET · L${String(pet.level).padStart(2, '0')}`);
  }

  function spawnBurst(kind: BurstKind, count: number): void {
    if (prefersReducedMotion()) return;
    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) * 0.5) * 2.1 + (Math.random() - 0.5) * 1.4;
      particles.push({
        x: patrolPos,
        y: 0,
        vx: spread,
        vy: -(5.2 + Math.random() * 4.5),
        life: 0,
        maxLife: 1.05 + Math.random() * 0.45,
        kind,
        color: kind === 'zzz' ? '#6D7684' : i % 2 === 0 ? '#E05320' : '#FFFFFF',
      });
    }
    if (particles.length > 24) {
      particles.splice(0, particles.length - 24);
    }
  }

  function executeAction(idx: number): void {
    if (!host) return;
    actionIdx = ((idx % 3) + 3) % 3;
    const actionId: PetActionId = actionIdx === 0 ? 'feed' : actionIdx === 1 ? 'ping' : 'sleep';

    if (actionId === 'feed') {
      host.pet.feed();
      playSound('tick');
      emitAmbientPulse(0.75, 'tick');
      spawnBurst('heart', 4);
    } else if (actionId === 'ping') {
      host.pet.ping();
      playSound('tick');
      emitAmbientPulse(0.65, 'tick');
      spawnBurst('note', 4);
    } else {
      const next = host.pet.toggleSleep();
      playSound('latch');
      emitAmbientPulse(0.8, 'latch');
      spawnBurst(next.sleeping ? 'zzz' : 'spark', 3);
    }

    syncActionKeysDom();
    syncTelemetryDom();
    syncChrome();
  }

  function stopRaf(): void {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastFrameTs = 0;
  }

  function renderFrame(now: number): void {
    rafId = null;
    if (destroyed || !active || document.hidden || !canvasEl) {
      lastFrameTs = 0;
      return;
    }

    const rect = canvasEl.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);

    if (w > 0 && h > 0) {
      const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (canvasEl.width !== targetW || canvasEl.height !== targetH) {
        canvasEl.width = targetW;
        canvasEl.height = targetH;
      }

      const ctx = canvasEl.getContext('2d');
      if (ctx) {
        const dt = lastFrameTs ? Math.min(0.05, Math.max(0.001, (now - lastFrameTs) / 1000)) : 1 / 60;
        lastFrameTs = now;

        const pet = safePetState();
        const effMood = resolveEffectiveMood(pet);
        const grooving = !pet.sleeping && isGrooving();
        const reduced = prefersReducedMotion();

        const tape = safeTapeState();
        const meters = host ? host.getTapeMeterLevels() : getTapePlayer().getMeterLevels();
        const audioEnergy = tape.playing
          ? Math.min(1, meters[0] * 0.6 + meters[1] * 0.4 + 0.15)
          : 0;
        smoothBeat += (audioEnergy - smoothBeat) * Math.min(1, dt * 14);

        if (!reduced) {
          simTime += dt;

          // Autonomous horizontal patrol when awake
          if (!pet.sleeping) {
            if (patrolPauseTimer > 0) {
              patrolPauseTimer -= dt;
            } else {
              const speed = effMood === 'GROOVE' ? 0.18 : 0.11;
              patrolPos += patrolDir * speed * dt;
              if (patrolPos >= 0.86) {
                patrolPos = 0.86;
                patrolDir = -1;
                patrolPauseTimer = 0.9 + Math.random() * 1.1;
              } else if (patrolPos <= 0.14) {
                patrolPos = 0.14;
                patrolDir = 1;
                patrolPauseTimer = 0.9 + Math.random() * 1.1;
              } else if (Math.random() < dt * 0.22) {
                patrolPauseTimer = 0.7 + Math.random() * 1.2;
              }
            }
          }

          // Ambient / Tape floating music notes
          if (grooving) {
            musicNoteCooldown -= dt;
            if (musicNoteCooldown <= 0) {
              musicNoteCooldown = tape.playing ? 0.68 : 1.15;
              particles.push({
                x: patrolPos + (Math.random() - 0.5) * 0.08,
                y: 0,
                vx: (Math.random() - 0.5) * 2.2,
                vy: -(4.2 + smoothBeat * 3.5),
                life: 0,
                maxLife: 1.35,
                kind: 'note',
                color: Math.random() > 0.45 ? '#E05320' : '#FFFFFF',
              });
            }
          }

          // Sleeping Zzz particles
          if (pet.sleeping) {
            sleepZCooldown -= dt;
            if (sleepZCooldown <= 0) {
              sleepZCooldown = 1.05;
              particles.push({
                x: patrolPos + 0.06,
                y: 0,
                vx: 1.6,
                vy: -3.4,
                life: 0,
                maxLife: 1.5,
                kind: 'zzz',
                color: '#6D7684',
              });
            }
          }

          // Advance particles
          for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i]!;
            p.life += dt;
            if (p.life >= p.maxLife) {
              particles.splice(i, 1);
            }
          }
        }

        // --- Dot-Matrix Grid Geometry ---
        const pitch = Math.max(4, Math.min(6, Math.floor(Math.min(w / 46, h / 20))));
        const dotSize = Math.max(2.6, pitch - Math.max(1.2, pitch * 0.26));
        const dotRad = Math.max(0.6, dotSize * 0.24);
        const cols = Math.max(24, Math.floor((w - 8) / pitch));
        const rows = Math.max(15, Math.floor((h - 6) / pitch));
        const gridW = cols * pitch;
        const gridH = rows * pitch;
        const originX = Math.floor((w - gridW) * 0.5);
        const originY = Math.floor((h - gridH) * 0.5);

        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const setPixel = (col: number, row: number, color: string) => {
          const c = Math.round(col);
          const r = Math.round(row);
          if (c < 0 || c >= cols || r < 0 || r >= rows) return;
          ctx.fillStyle = color;
          drawRoundedPixel(
            ctx,
            originX + c * pitch,
            originY + r * pitch,
            dotSize,
            dotRad
          );
        };

        // 1. Subtle unlit OLED dot-matrix background grid
        ctx.fillStyle = 'rgba(109, 118, 132, 0.11)';
        for (let r = 0; r < rows; r++) {
          const py = originY + r * pitch;
          for (let c = 0; c < cols; c++) {
            drawRoundedPixel(ctx, originX + c * pitch, py, dotSize, dotRad);
          }
        }

        // 2. Horizon floor row
        const floorRow = rows - 2;
        for (let c = 1; c < cols - 1; c++) {
          setPixel(c, floorRow, c % 6 === 0 ? 'rgba(109, 118, 132, 0.45)' : 'rgba(109, 118, 132, 0.22)');
        }

        // 3. UNIT-07 Sprite Position & Bounce
        const spriteW = 14;
        const spriteH = 12;
        const minCol = 3;
        const maxCol = Math.max(minCol, cols - spriteW - 3);
        const baseCol = Math.round(minCol + patrolPos * (maxCol - minCol));

        const walking = !pet.sleeping && patrolPauseTimer <= 0 && !reduced;
        const walkStep = walking ? Math.floor(simTime * 6) % 2 : 0;

        let bounceOffset = 0;
        if (pet.sleeping) {
          bounceOffset = 1; // resting slightly lower on floor
        } else if (grooving && !reduced) {
          const bpm = tape.playing ? Math.max(70, tape.track.bpm || 96) : 84;
          const beatPhase = (simTime * (bpm / 60) * 2) % 2;
          bounceOffset = beatPhase < 0.9 || smoothBeat > 0.48 ? -1 : 0;
        } else if (effMood === 'HAPPY' && !reduced) {
          bounceOffset = Math.floor(simTime * 7) % 2 === 0 ? -1 : 0;
        } else if (walking) {
          bounceOffset = walkStep === 1 ? -1 : 0;
        }

        const baseRow = floorRow - spriteH + bounceOffset;

        // Antenna beacon (pulsing #E05320)
        const beaconBright = pet.sleeping
          ? Math.sin(simTime * 1.8) > 0.2
          : Math.sin(simTime * (grooving ? 9 : 4.2)) > -0.25;
        setPixel(baseCol + 6, baseRow, beaconBright ? '#E05320' : 'rgba(224, 83, 32, 0.42)');
        setPixel(baseCol + 7, baseRow, beaconBright ? '#E05320' : 'rgba(224, 83, 32, 0.42)');
        setPixel(baseCol + 6, baseRow + 1, '#6D7684');
        setPixel(baseCol + 7, baseRow + 1, '#6D7684');

        // Head / chassis shell (rows 2..9 relative to baseRow)
        const shellColor = pet.sleeping ? '#8B95A5' : '#FFFFFF';
        for (let r = 2; r <= 9; r++) {
          for (let c = 1; c <= 12; c++) {
            const isCorner =
              (r === 2 || r === 9) && (c === 1 || c === 12);
            if (isCorner) continue;
            const isEdge = r === 2 || r === 9 || c === 1 || c === 12;
            if (isEdge) {
              setPixel(baseCol + c, baseRow + r, shellColor);
            }
          }
        }

        // Side ear-bolt / headphone pads (accented orange when grooving/happy)
        const earColor = effMood === 'GROOVE' || effMood === 'HAPPY' ? '#E05320' : '#6D7684';
        setPixel(baseCol, baseRow + 5, earColor);
        setPixel(baseCol, baseRow + 6, earColor);
        setPixel(baseCol + 13, baseRow + 5, earColor);
        setPixel(baseCol + 13, baseRow + 6, earColor);

        // Eyes & Mouth inside visor (cols 3..10, rows 4..7)
        const isBlinking = !pet.sleeping && effMood !== 'HAPPY' && simTime % 3.6 > 3.44;
        const gazeShift = walking ? (patrolDir > 0 ? 1 : 0) : 0;

        if (pet.sleeping) {
          // Sleepy '- -' eyes
          setPixel(baseCol + 4, baseRow + 5, '#6D7684');
          setPixel(baseCol + 5, baseRow + 5, '#6D7684');
          setPixel(baseCol + 8, baseRow + 5, '#6D7684');
          setPixel(baseCol + 9, baseRow + 5, '#6D7684');
          setPixel(baseCol + 6, baseRow + 7, 'rgba(109, 118, 132, 0.5)');
          setPixel(baseCol + 7, baseRow + 7, 'rgba(109, 118, 132, 0.5)');
        } else if (effMood === 'HAPPY' || (effMood === 'GROOVE' && bounceOffset < 0)) {
          // Happy '^ ^' arc eyes + glowing orange cheeks
          setPixel(baseCol + 4, baseRow + 4, '#FFFFFF');
          setPixel(baseCol + 3, baseRow + 5, '#FFFFFF');
          setPixel(baseCol + 5, baseRow + 5, '#FFFFFF');

          setPixel(baseCol + 9, baseRow + 4, '#FFFFFF');
          setPixel(baseCol + 8, baseRow + 5, '#FFFFFF');
          setPixel(baseCol + 10, baseRow + 5, '#FFFFFF');

          setPixel(baseCol + 3, baseRow + 7, '#E05320');
          setPixel(baseCol + 10, baseRow + 7, '#E05320');
          setPixel(baseCol + 6, baseRow + 7, '#FFFFFF');
          setPixel(baseCol + 7, baseRow + 7, '#FFFFFF');
        } else if (isBlinking) {
          setPixel(baseCol + 4, baseRow + 5, '#FFFFFF');
          setPixel(baseCol + 5, baseRow + 5, '#FFFFFF');
          setPixel(baseCol + 8, baseRow + 5, '#FFFFFF');
          setPixel(baseCol + 9, baseRow + 5, '#FFFFFF');
        } else {
          // Crisp 2x2 OLED eyes
          const lx = baseCol + 4 + gazeShift;
          const rx = baseCol + 8 + gazeShift;
          setPixel(lx, baseRow + 4, '#FFFFFF');
          setPixel(lx + 1, baseRow + 4, '#FFFFFF');
          setPixel(lx, baseRow + 5, '#FFFFFF');
          setPixel(lx + 1, baseRow + 5, '#FFFFFF');

          setPixel(rx, baseRow + 4, '#FFFFFF');
          setPixel(rx + 1, baseRow + 4, '#FFFFFF');
          setPixel(rx, baseRow + 5, '#FFFFFF');
          setPixel(rx + 1, baseRow + 5, '#FFFFFF');

          // Small status visor mouth
          setPixel(baseCol + 6, baseRow + 7, effMood === 'FOCUSED' ? '#E05320' : '#6D7684');
          setPixel(baseCol + 7, baseRow + 7, effMood === 'FOCUSED' ? '#E05320' : '#6D7684');
        }

        // Legs / feet (rows 10..11)
        const leftStep = walking && walkStep === 0 ? -1 : 0;
        const rightStep = walking && walkStep === 1 ? -1 : 0;
        const footColor = pet.sleeping ? '#6D7684' : '#F5F7FA';
        if (!pet.sleeping) {
          setPixel(baseCol + 3, baseRow + 10, footColor);
          setPixel(baseCol + 4, baseRow + 10, footColor);
          setPixel(baseCol + 3, baseRow + 11 + leftStep, footColor);
          setPixel(baseCol + 4, baseRow + 11 + leftStep, footColor);

          setPixel(baseCol + 9, baseRow + 10, footColor);
          setPixel(baseCol + 10, baseRow + 10, footColor);
          setPixel(baseCol + 9, baseRow + 11 + rightStep, footColor);
          setPixel(baseCol + 10, baseRow + 11 + rightStep, footColor);
        } else {
          setPixel(baseCol + 3, baseRow + 10, footColor);
          setPixel(baseCol + 4, baseRow + 10, footColor);
          setPixel(baseCol + 9, baseRow + 10, footColor);
          setPixel(baseCol + 10, baseRow + 10, footColor);
        }

        // 4. Floating Dot-Matrix Particles (hearts / notes / Zzz / sparks)
        for (const p of particles) {
          const t = p.life / p.maxLife;
          const alpha = t < 0.7 ? 1 : Math.max(0, (1 - t) / 0.3);
          const pCol = Math.round(minCol + p.x * (maxCol - minCol) + 5 + p.vx * p.life);
          const pRow = Math.round(baseRow - 1 + p.vy * p.life);
          const glyph =
            p.kind === 'heart'
              ? PIXEL_HEART
              : p.kind === 'note'
                ? PIXEL_NOTE
                : p.kind === 'zzz'
                  ? PIXEL_Z
                  : PIXEL_SPARK;
          ctx.save();
          ctx.globalAlpha = alpha;
          for (let gr = 0; gr < glyph.length; gr++) {
            const line = glyph[gr]!;
            for (let gc = 0; gc < line.length; gc++) {
              if (line[gc] === '1') {
                setPixel(pCol + gc, pRow + gr, p.color);
              }
            }
          }
          ctx.restore();
        }

        ctx.restore();
      }
    }

    if (active && !document.hidden && !destroyed) {
      rafId = window.requestAnimationFrame(renderFrame);
    }
  }

  function startRaf(): void {
    if (destroyed || !active || document.hidden) return;
    if (rafId === null) {
      rafId = window.requestAnimationFrame(renderFrame);
    }
  }

  return {
    id: 'pet',

    mount(container, hostApi) {
      ensurePetStyles();
      host = hostApi;
      rootEl = container;
      domAbort = new AbortController();
      const signal = domAbort.signal;

      container.className = 'lizos-app-view lizos-pet';
      container.innerHTML = `
        <div class="lizos-pet-stage-wrap">
          <div class="lizos-pet-telemetry">
            <span class="lizos-pet-id">
              <span>UNIT-07</span>
              <span class="lizos-pet-lvl" data-pet-lvl>LVL 01</span>
            </span>
            <div class="lizos-pet-energy-wrap" aria-label="能量状态">
              <span class="lizos-pet-energy-label">EN</span>
              <div class="lizos-pet-energy-track">
                <span class="lizos-pet-energy-fill" data-pet-energy></span>
              </div>
            </div>
            <span class="lizos-pet-mood" data-pet-mood data-accent="false" data-sleep="false">IDLE</span>
          </div>
          <div class="lizos-pet-canvas-box">
            <canvas class="lizos-pet-canvas" data-pet-canvas aria-label="UNIT-07 点阵伴生核心"></canvas>
          </div>
        </div>
        <div class="lizos-pet-actions" role="group" aria-label="UNIT-07 交互按键">
          <button type="button" class="lizos-pet-key" data-pet-action="0" data-active="true" aria-label="投喂 UNIT-07">
            <span class="lizos-pet-key-pip" aria-hidden="true"></span>
            <span class="lizos-pet-key-label">FEED</span>
          </button>
          <button type="button" class="lizos-pet-key" data-pet-action="1" data-active="false" aria-label="互动 PING">
            <span class="lizos-pet-key-pip" aria-hidden="true"></span>
            <span class="lizos-pet-key-label">PING</span>
          </button>
          <button type="button" class="lizos-pet-key" data-pet-action="2" data-active="false" data-engaged="false" aria-label="切换休眠">
            <span class="lizos-pet-key-pip" aria-hidden="true"></span>
            <span class="lizos-pet-key-label" data-pet-sleep-label>SLEEP</span>
          </button>
        </div>
      `;

      lvlEl = container.querySelector<HTMLElement>('[data-pet-lvl]');
      energyFillEl = container.querySelector<HTMLElement>('[data-pet-energy]');
      moodEl = container.querySelector<HTMLElement>('[data-pet-mood]');
      canvasEl = container.querySelector<HTMLCanvasElement>('[data-pet-canvas]');
      keyBtns = [...container.querySelectorAll<HTMLButtonElement>('[data-pet-action]')];
      sleepBtnEl = keyBtns[2] ?? null;
      sleepLabelEl = container.querySelector<HTMLElement>('[data-pet-sleep-label]');

      keyBtns.forEach((btn, idx) => {
        btn.addEventListener(
          'click',
          () => {
            executeAction(idx);
            hostApi.focusChassis();
          },
          { signal }
        );
      });

      canvasEl?.addEventListener(
        'click',
        () => {
          executeAction(1);
          hostApi.focusChassis();
        },
        { signal }
      );

      document.addEventListener(
        'visibilitychange',
        () => {
          if (document.hidden) {
            stopRaf();
          } else if (active && !destroyed) {
            startRaf();
          }
        },
        { signal }
      );

      unsubPet = hostApi.pet.subscribe(() => {
        if (destroyed) return;
        syncTelemetryDom();
        syncChrome();
      });

      unsubTape = getTapePlayer().subscribe(() => {
        if (destroyed) return;
        syncTelemetryDom();
      });

      syncActionKeysDom();
      syncTelemetryDom();
    },

    onActivate() {
      active = true;
      syncActionKeysDom();
      syncTelemetryDom();
      syncChrome();
      startRaf();
    },

    onDeactivate() {
      active = false;
      stopRaf();
    },

    onDpad(dir: LizOsDir): boolean {
      if (dir === 'left' || dir === 'right') {
        const delta = dir === 'left' ? -1 : 1;
        actionIdx = (actionIdx + delta + 3) % 3;
        syncActionKeysDom();
        syncChrome();
        playSound('tick');
        emitAmbientPulse(0.35, 'tick');
        return true;
      }
      return false;
    },

    onConfirm(): boolean {
      executeAction(actionIdx);
      return true;
    },

    onBack(): boolean {
      return false;
    },

    getOsd(action: string): string | null {
      const pet = safePetState();
      if (action === 'left' || action === 'right') {
        const names = ['FEED', 'PING', pet.sleeping ? 'WAKE' : 'SLEEP'];
        return `NAV ←→ · 选中 ${names[actionIdx] ?? 'ACT'}`;
      }
      if (action === 'exec') {
        if (actionIdx === 0) return 'ENT · 投喂能量 (+22 EN / +15 XP)';
        if (actionIdx === 1) return 'ENT · 互动唤醒 (+10 XP)';
        return pet.sleeping ? 'ENT · 唤醒 UNIT-07' : 'ENT · 休眠 UNIT-07';
      }
      if (action === 'return') {
        return 'BACK · 返回主菜单';
      }
      return null;
    },

    getBadgeText(): string {
      const pet = safePetState();
      const mood = resolveEffectiveMood(pet);
      return `LVL ${String(pet.level).padStart(2, '0')} · ${mood}`;
    },

    destroy() {
      destroyed = true;
      active = false;
      stopRaf();
      particles.length = 0;
      unsubPet?.();
      unsubPet = null;
      unsubTape?.();
      unsubTape = null;
      domAbort?.abort();
      domAbort = null;
      if (rootEl) rootEl.innerHTML = '';
      rootEl = null;
      lvlEl = null;
      energyFillEl = null;
      moodEl = null;
      canvasEl = null;
      keyBtns = [];
      sleepBtnEl = null;
      sleepLabelEl = null;
      host = null;
    },
  };
}
