import { MARIO_STORAGE_KEY } from './scores';
import type { LizOsDir } from '@/lib/lizos/types';
import { playSound } from '@/lib/sound';
import { emitAmbientPulse } from '@/lib/ambient-canvas';

const WORLD_COLS = 140;
const WORLD_ROWS = 13; // rows 0..10 playfield, rows 11..12 ground
const GROUND_ROW = 11;
const FLAG_COL = 129;

// Tile codes
type TileCode = '.' | 'G' | 'B' | '?' | 'U' | 'S' | '[' | ']' | '{' | '}';

const SOLID_TILES = new Set<TileCode>(['G', 'B', '?', 'U', 'S', '[', ']', '{', '}']);

// Physics constants (in tile units)
const PLAYER_W = 0.72;
const PLAYER_H = 0.92;
const MAX_VX = 7.8;
const GROUND_ACCEL = 42;
const GROUND_FRICTION = 36;
const AIR_ACCEL = 26;
const AIR_DRAG = 8;
const JUMP_VEL = -15.4;
const GRAVITY = 33;
const JUMP_CUT_MULT = 2.15;
const MAX_FALL_VY = 18;
const COYOTE_SEC = 0.09;
const JUMP_BUFFER_SEC = 0.09;

interface PatrolEnemy {
  id: number;
  x: number;
  y: number;
  vx: number;
  w: number;
  h: number;
  active: boolean;
  alive: boolean;
  squashTimer: number;
}

interface CoinPopup {
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
}

interface ScorePopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface BrickDebris {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

interface BlockBump {
  col: number;
  row: number;
  timer: number;
}

interface SkyStar {
  x: number;
  y: number;
  bright: boolean;
  accent: boolean;
}

const SKY_STARS: readonly SkyStar[] = Array.from({ length: 34 }, (_, i) => ({
  x: ((i * 37 + 11) % 160) * 0.9,
  y: 1.4 + ((i * 23 + 7) % 58) * 0.1,
  bright: i % 5 === 0,
  accent: i % 13 === 0,
}));

const CLOUD_ANCHORS: readonly { col: number; row: number; span: number }[] = [
  { col: 5, row: 2.6, span: 2 },
  { col: 17, row: 2.0, span: 3 },
  { col: 32, row: 3.1, span: 2 },
  { col: 48, row: 2.2, span: 3 },
  { col: 65, row: 2.9, span: 2 },
  { col: 82, row: 2.1, span: 3 },
  { col: 100, row: 3.0, span: 2 },
  { col: 118, row: 2.3, span: 3 },
];

const HILL_ANCHORS: readonly { col: number; w: number; h: number }[] = [
  { col: 3, w: 5, h: 2.1 },
  { col: 19, w: 3.4, h: 1.4 },
  { col: 37, w: 5.4, h: 2.3 },
  { col: 58, w: 4.2, h: 1.7 },
  { col: 83, w: 5.0, h: 2.0 },
  { col: 107, w: 4.4, h: 1.8 },
];

function readHighScore(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(MARIO_STORAGE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function writeHighScore(score: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MARIO_STORAGE_KEY, String(Math.floor(score)));
  } catch {
    // Ignore restricted storage contexts
  }
}

function drawDimmedHudScore(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  val: number,
  digits: number,
  activeColor: string,
  dimColor: string
): void {
  const safeVal = Math.max(0, Math.floor(val));
  const padded = String(safeVal).padStart(digits, '0');
  const rawLen = String(safeVal).length;
  const zeroCount = safeVal === 0 ? Math.max(0, digits - 1) : Math.max(0, padded.length - rawLen);

  let cx = x;
  if (label) {
    ctx.fillStyle = '#6D7684';
    ctx.fillText(label, cx, y);
    cx += ctx.measureText(label).width;
  }
  if (zeroCount > 0) {
    const zeros = padded.slice(0, zeroCount);
    ctx.fillStyle = dimColor;
    ctx.fillText(zeros, cx, y);
    cx += ctx.measureText(zeros).width;
  }
  ctx.fillStyle = activeColor;
  ctx.fillText(padded.slice(zeroCount), cx, y);
}

export interface MarioCallbacks {
  onFinish: (outcome: 'GAME OVER' | 'STAGE CLEAR!', score: number, hi: number, isNewHi: boolean) => void;
  onHudChange?: (score: number, coins: number, distPct: number) => void;
  onAwardPoints?: (points: number, reason: 'coin' | 'stomp' | 'clear') => void;
  onHighScore?: (hi: number) => void;
}

export class MarioGame {
  private grid: TileCode[][] = [];
  private enemies: PatrolEnemy[] = [];
  private coinsPop: CoinPopup[] = [];
  private scorePopups: ScorePopup[] = [];
  private debris: BrickDebris[] = [];
  private bumps: BlockBump[] = [];

  private px = 2.5;
  private py = GROUND_ROW - PLAYER_H;
  private vx = 0;
  private vy = 0;
  private facing: 1 | -1 = 1;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private jumpHeld = false;
  private tapJumpHoldTimer = 0;
  private walkAnim = 0;

  private camX = 0;
  private maxPx = 2.5;

  private score = 0;
  private coins = 0;
  private hiScore = readHighScore();
  private newHi = false;

  private phase: 'playing' | 'clearing' | 'ended' = 'playing';
  private clearTimer = 0;
  private flagSlideFrac = 0; // 0 = top, 1 = bottom
  private flagGrabStartY = 3;

  // Input holds
  private dpadLeft = false;
  private dpadRight = false;
  private keyLeft = false;
  private keyRight = false;
  private tapNudgeTimer = 0;
  private tapNudgeDir: -1 | 0 | 1 = 0;

  private readonly callbacks: MarioCallbacks;

  constructor(callbacks: MarioCallbacks) {
    this.callbacks = callbacks;
    this.buildCourse();
  }

  public setHighScore(hi: number): void {
    const clean = Math.max(0, Math.floor(Number.isFinite(hi) ? hi : 0));
    if (clean > this.hiScore) {
      this.hiScore = clean;
      writeHighScore(this.hiScore);
    }
  }

  public getHighScore(): number {
    this.hiScore = Math.max(this.hiScore, readHighScore());
    return this.hiScore;
  }

  public getScore(): number {
    return this.score;
  }

  public getCoins(): number {
    return this.coins;
  }

  public getDistPct(): number {
    return Math.max(0, Math.min(100, Math.round(((this.maxPx - 2.5) / (FLAG_COL - 2.5)) * 100)));
  }

  public isEnded(): boolean {
    return this.phase === 'ended';
  }

  public start(): void {
    this.hiScore = Math.max(this.hiScore, readHighScore());
    this.newHi = false;
    this.score = 0;
    this.coins = 0;
    this.phase = 'playing';
    this.clearTimer = 0;
    this.flagSlideFrac = 0;

    this.px = 2.5;
    this.py = GROUND_ROW - PLAYER_H;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.grounded = true;
    this.coyoteTimer = COYOTE_SEC;
    this.jumpBufferTimer = 0;
    this.jumpHeld = false;
    this.tapJumpHoldTimer = 0;
    this.walkAnim = 0;
    this.camX = 0;
    this.maxPx = 2.5;

    this.coinsPop = [];
    this.scorePopups = [];
    this.debris = [];
    this.bumps = [];
    this.clearHolds();
    this.buildCourse();
    this.callbacks.onHudChange?.(this.score, this.coins, 0);
  }

  public clearHolds(): void {
    this.dpadLeft = false;
    this.dpadRight = false;
    this.keyLeft = false;
    this.keyRight = false;
    this.jumpHeld = false;
    this.tapJumpHoldTimer = 0;
    this.tapNudgeTimer = 0;
    this.tapNudgeDir = 0;
  }

  private buildCourse(): void {
    const g: TileCode[][] = Array.from({ length: WORLD_ROWS }, () =>
      Array<TileCode>(WORLD_COLS).fill('.')
    );

    const pits = new Set<number>([42, 43, 76, 77, 78, 95, 96]);
    for (let c = 0; c < WORLD_COLS; c++) {
      if (!pits.has(c)) {
        g[GROUND_ROW]![c] = 'G';
        g[GROUND_ROW + 1]![c] = 'G';
      }
    }

    const setTile = (c: number, r: number, t: TileCode) => {
      if (r >= 0 && r < WORLD_ROWS && c >= 0 && c < WORLD_COLS) {
        g[r]![c] = t;
      }
    };

    const addPipe = (col: number, height: number) => {
      const topRow = GROUND_ROW - height;
      setTile(col, topRow, '[');
      setTile(col + 1, topRow, ']');
      for (let r = topRow + 1; r < GROUND_ROW; r++) {
        setTile(col, r, '{');
        setTile(col + 1, r, '}');
      }
    };

    // Opening ? and brick cluster (World 1-1 inspired)
    setTile(10, 8, '?');
    setTile(14, 8, 'B');
    setTile(15, 8, '?');
    setTile(16, 8, 'B');
    setTile(17, 8, '?');
    setTile(18, 8, 'B');
    setTile(16, 5, '?');

    // Pipe avenue
    addPipe(22, 2);
    addPipe(30, 3);
    setTile(26, 7, '?');

    // Approach & Pit #1 (cols 42-43)
    setTile(40, 8, 'B');
    setTile(41, 8, '?');
    setTile(44, 8, 'B');
    setTile(45, 8, 'B');

    // Mid-course elevated brick platforms
    for (let c = 52; c <= 59; c++) {
      setTile(c, 8, c === 54 || c === 57 ? '?' : 'B');
    }
    for (let c = 61; c <= 66; c++) {
      setTile(c, 5, c === 63 ? '?' : 'B');
    }
    setTile(68, 8, '?');

    // Pipe & Pit #2 (cols 76-78)
    addPipe(72, 2);
    setTile(77, 7, '?');
    setTile(80, 8, 'B');
    setTile(81, 8, '?');
    setTile(82, 8, 'B');

    // Twin pipes & Pit #3 (cols 95-96)
    addPipe(89, 2);
    setTile(92, 8, '?');
    addPipe(100, 3);
    setTile(104, 8, '?');
    setTile(105, 8, 'B');
    setTile(106, 8, '?');

    // Classic ascending staircase blocks before Flagpole
    for (let step = 0; step < 4; step++) {
      for (let h = 0; h <= step; h++) {
        setTile(110 + step, GROUND_ROW - 1 - h, 'S');
      }
    }
    for (let step = 0; step < 5; step++) {
      const stackH = Math.min(4, step + 1);
      for (let h = 0; h < stackH; h++) {
        setTile(117 + step, GROUND_ROW - 1 - h, 'S');
      }
    }

    // Flagpole pedestal
    setTile(FLAG_COL, GROUND_ROW - 1, 'S');

    this.grid = g;

    // Patrol drones / goombas
    const spawnCols = [19, 26, 36, 48, 55, 63, 69, 84, 92, 105, 115];
    this.enemies = spawnCols.map((col, idx) => ({
      id: idx,
      x: col,
      y: GROUND_ROW - 0.84,
      vx: idx % 2 === 0 ? -2.05 : -2.3,
      w: 0.82,
      h: 0.84,
      active: col < 28,
      alive: true,
      squashTimer: 0,
    }));
  }

  private isSolid(c: number, r: number): boolean {
    if (c < 0 || c >= WORLD_COLS) return true;
    if (r < 0) return false;
    if (r >= WORLD_ROWS) return false;
    const t = this.grid[r]?.[c] ?? '.';
    return SOLID_TILES.has(t);
  }

  private addScore(pts: number): void {
    if (pts <= 0) return;
    this.score += pts;
    if (this.score > this.hiScore) {
      this.hiScore = this.score;
      this.newHi = true;
      writeHighScore(this.hiScore);
      this.callbacks.onHighScore?.(this.hiScore);
    }
    this.callbacks.onHudChange?.(this.score, this.coins, this.getDistPct());
  }

  private pressJump(fromKeyboard: boolean): void {
    if (this.phase !== 'playing') return;
    this.jumpBufferTimer = JUMP_BUFFER_SEC;
    if (fromKeyboard) {
      this.jumpHeld = true;
    } else {
      this.tapJumpHoldTimer = 0.22;
      this.jumpHeld = true;
    }
  }

  private releaseJump(): void {
    this.jumpHeld = false;
    this.tapJumpHoldTimer = 0;
  }

  private handleHeadBump(col: number, row: number): void {
    const tile = this.grid[row]?.[col];
    if (!tile) return;

    if (tile === '?') {
      this.grid[row]![col] = 'U';
      this.bumps.push({ col, row, timer: 0.14 });
      this.coins += 1;
      this.coinsPop.push({
        x: col + 0.5,
        y: row - 0.2,
        vy: -7.4,
        life: 0.46,
        maxLife: 0.46,
      });
      this.scorePopups.push({
        x: col + 0.5,
        y: row - 0.85,
        text: '+100',
        color: '#E05320',
        life: 0.55,
        maxLife: 0.55,
      });
      this.addScore(100);
      this.callbacks.onAwardPoints?.(100, 'coin');
      playSound('latch');
      emitAmbientPulse(0.65, 'tick');
    } else if (tile === 'B') {
      this.grid[row]![col] = '.';
      const cx = col + 0.5;
      const cy = row + 0.5;
      const dirs: readonly [number, number][] = [
        [-2.4, -7.2],
        [2.4, -7.2],
        [-1.6, -4.4],
        [1.6, -4.4],
      ];
      for (const [dvx, dvy] of dirs) {
        this.debris.push({ x: cx, y: cy, vx: dvx, vy: dvy, life: 0.55 });
      }
      this.addScore(50);
      playSound('tick');
    } else {
      playSound('microTick');
    }
  }

  private triggerOutcome(outcome: 'GAME OVER' | 'STAGE CLEAR!'): void {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    this.clearHolds();
    if (this.score > this.hiScore) {
      this.hiScore = this.score;
      this.newHi = true;
      writeHighScore(this.hiScore);
      this.callbacks.onHighScore?.(this.hiScore);
    }
    this.callbacks.onFinish(outcome, this.score, this.hiScore, this.newHi);
  }

  public step(dtSec: number): void {
    if (this.phase === 'ended') return;

    this.updateEffects(dtSec);

    if (this.phase === 'clearing') {
      this.clearTimer += dtSec;
      const dur = 0.65;
      const t = Math.min(1, this.clearTimer / dur);
      this.flagSlideFrac = t;
      this.py = this.flagGrabStartY + (GROUND_ROW - 1 - PLAYER_H - this.flagGrabStartY) * t;
      if (this.clearTimer >= dur) {
        this.triggerOutcome('STAGE CLEAR!');
      }
      return;
    }

    const subSteps = dtSec > 0.018 ? 2 : 1;
    const hDt = dtSec / subSteps;
    for (let s = 0; s < subSteps; s++) {
      if (this.phase !== 'playing') break;
      this.stepPhysics(hDt);
    }
  }

  private updateEffects(dtSec: number): void {
    for (let i = this.coinsPop.length - 1; i >= 0; i--) {
      const c = this.coinsPop[i]!;
      c.y += c.vy * dtSec;
      c.vy += 18 * dtSec;
      c.life -= dtSec;
      if (c.life <= 0) this.coinsPop.splice(i, 1);
    }
    for (let i = this.scorePopups.length - 1; i >= 0; i--) {
      const p = this.scorePopups[i]!;
      p.y -= 1.35 * dtSec;
      p.life -= dtSec;
      if (p.life <= 0) this.scorePopups.splice(i, 1);
    }
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i]!;
      d.x += d.vx * dtSec;
      d.y += d.vy * dtSec;
      d.vy += 26 * dtSec;
      d.life -= dtSec;
      if (d.life <= 0) this.debris.splice(i, 1);
    }
    for (let i = this.bumps.length - 1; i >= 0; i--) {
      const b = this.bumps[i]!;
      b.timer -= dtSec;
      if (b.timer <= 0) this.bumps.splice(i, 1);
    }
  }

  private stepPhysics(dt: number): void {
    if (this.tapJumpHoldTimer > 0) {
      this.tapJumpHoldTimer -= dt;
      if (this.tapJumpHoldTimer <= 0) {
        this.jumpHeld = false;
      }
    }
    if (this.tapNudgeTimer > 0) {
      this.tapNudgeTimer -= dt;
      if (this.tapNudgeTimer <= 0) {
        this.tapNudgeDir = 0;
      }
    }

    const leftHeld = this.dpadLeft || this.keyLeft || this.tapNudgeDir === -1;
    const rightHeld = this.dpadRight || this.keyRight || this.tapNudgeDir === 1;
    const moveDir = (rightHeld ? 1 : 0) - (leftHeld ? 1 : 0);

    if (moveDir !== 0) {
      this.facing = moveDir > 0 ? 1 : -1;
      const accel = this.grounded ? GROUND_ACCEL : AIR_ACCEL;
      this.vx += moveDir * accel * dt;
      if (this.vx > MAX_VX) this.vx = MAX_VX;
      if (this.vx < -MAX_VX) this.vx = -MAX_VX;
    } else {
      const decel = this.grounded ? GROUND_FRICTION : AIR_DRAG;
      if (Math.abs(this.vx) <= decel * dt) {
        this.vx = 0;
      } else {
        this.vx -= Math.sign(this.vx) * decel * dt;
      }
    }

    // Coyote time & jump buffer
    if (this.grounded) {
      this.coyoteTimer = COYOTE_SEC;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.vy = JUMP_VEL;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      playSound('tick');
    }

    const gMult = this.vy < 0 && !this.jumpHeld ? JUMP_CUT_MULT : 1;
    this.vy = Math.min(MAX_FALL_VY, this.vy + GRAVITY * gMult * dt);

    // Horizontal move & AABB resolve
    this.px += this.vx * dt;
    if (this.px < 0.1) {
      this.px = 0.1;
      this.vx = 0;
    }
    if (this.px > WORLD_COLS - 1 - PLAYER_W) {
      this.px = WORLD_COLS - 1 - PLAYER_W;
      this.vx = 0;
    }

    const rTop = Math.floor(this.py + 0.06);
    const rBot = Math.floor(this.py + PLAYER_H - 0.06);
    if (this.vx > 0) {
      const cRight = Math.floor(this.px + PLAYER_W);
      for (let r = rTop; r <= rBot; r++) {
        if (this.isSolid(cRight, r)) {
          this.px = cRight - PLAYER_W - 0.001;
          this.vx = 0;
          break;
        }
      }
    } else if (this.vx < 0) {
      const cLeft = Math.floor(this.px);
      for (let r = rTop; r <= rBot; r++) {
        if (this.isSolid(cLeft, r)) {
          this.px = cLeft + 1 + 0.001;
          this.vx = 0;
          break;
        }
      }
    }

    // Vertical move & AABB resolve
    const prevBottom = this.py + PLAYER_H;
    this.py += this.vy * dt;
    this.grounded = false;

    const cLeft = Math.floor(this.px + 0.06);
    const cRight = Math.floor(this.px + PLAYER_W - 0.06);

    if (this.vy >= 0) {
      const rFoot = Math.floor(this.py + PLAYER_H);
      for (let c = cLeft; c <= cRight; c++) {
        if (this.isSolid(c, rFoot)) {
          this.py = rFoot - PLAYER_H;
          this.vy = 0;
          this.grounded = true;
          break;
        }
      }
    } else {
      const rHead = Math.floor(this.py);
      let bumpedCol = -1;
      let bestOverlap = -1;
      for (let c = cLeft; c <= cRight; c++) {
        if (this.isSolid(c, rHead)) {
          const overlap = Math.min(this.px + PLAYER_W, c + 1) - Math.max(this.px, c);
          if (overlap > bestOverlap) {
            bestOverlap = overlap;
            bumpedCol = c;
          }
        }
      }
      if (bumpedCol >= 0) {
        this.py = rHead + 1 + 0.001;
        this.vy = 0.5;
        this.handleHeadBump(bumpedCol, rHead);
      }
    }

    if (this.grounded && Math.abs(this.vx) > 0.4) {
      this.walkAnim += Math.abs(this.vx) * dt * 2.2;
    } else {
      this.walkAnim = 0;
    }
    if (this.px > this.maxPx) {
      this.maxPx = this.px;
      this.callbacks.onHudChange?.(this.score, this.coins, this.getDistPct());
    }

    if (this.py > WORLD_ROWS + 0.6) {
      playSound('shutter');
      emitAmbientPulse(0.95, 'shutter');
      this.triggerOutcome('GAME OVER');
      return;
    }

    // Flagpole clear check
    if (
      this.px + PLAYER_W >= FLAG_COL + 0.1 &&
      this.px <= FLAG_COL + 0.85 &&
      this.py + PLAYER_H >= 2 &&
      this.py <= GROUND_ROW - 0.5
    ) {
      const hFrac = Math.max(0, Math.min(1, (GROUND_ROW - 1 - this.py) / (GROUND_ROW - 3)));
      const flagBonus = Math.round((100 + hFrac * 900) / 50) * 50;
      this.addScore(flagBonus);
      this.callbacks.onAwardPoints?.(flagBonus, 'clear');
      this.scorePopups.push({
        x: FLAG_COL + 0.4,
        y: this.py - 0.3,
        text: `+${flagBonus}`,
        color: '#E05320',
        life: 0.75,
        maxLife: 0.75,
      });
      this.phase = 'clearing';
      this.clearTimer = 0;
      this.flagGrabStartY = Math.min(GROUND_ROW - 1 - PLAYER_H, Math.max(2, this.py));
      this.px = FLAG_COL + 0.1;
      this.vx = 0;
      this.vy = 0;
      playSound('shutter');
      emitAmbientPulse(1.2, 'shutter');
      return;
    }

    // Enemies update & collision
    for (const enemy of this.enemies) {
      if (!enemy.alive) {
        if (enemy.squashTimer > 0) enemy.squashTimer -= dt;
        continue;
      }
      if (!enemy.active && Math.abs(enemy.x - this.px) < 16) {
        enemy.active = true;
      }
      if (!enemy.active) continue;

      const nextX = enemy.x + enemy.vx * dt;
      const frontCol = enemy.vx > 0 ? Math.floor(nextX + enemy.w) : Math.floor(nextX);
      const bodyRow = Math.floor(enemy.y + 0.4);
      const groundAhead = this.isSolid(frontCol, GROUND_ROW);
      const wallAhead = this.isSolid(frontCol, bodyRow);

      if (wallAhead || !groundAhead || nextX < 1 || nextX > WORLD_COLS - 3) {
        enemy.vx = -enemy.vx;
      } else {
        enemy.x = nextX;
      }

      const overlapX =
        this.px + PLAYER_W - 0.08 > enemy.x + 0.06 &&
        this.px + 0.08 < enemy.x + enemy.w - 0.06;
      const overlapY =
        this.py + PLAYER_H > enemy.y + 0.06 && this.py + 0.06 < enemy.y + enemy.h;

      if (overlapX && overlapY) {
        if (this.vy > 0 && prevBottom <= enemy.y + 0.58) {
          enemy.alive = false;
          enemy.squashTimer = 0.28;
          this.py = enemy.y - PLAYER_H;
          this.vy = this.jumpHeld ? -12.6 : -9.8;
          this.grounded = false;
          this.scorePopups.push({
            x: enemy.x + enemy.w * 0.5,
            y: enemy.y - 0.35,
            text: '+200',
            color: '#FFFFFF',
            life: 0.5,
            maxLife: 0.5,
          });
          this.addScore(200);
          this.callbacks.onAwardPoints?.(200, 'stomp');
          playSound('latch');
          emitAmbientPulse(0.7, 'latch');
        } else {
          playSound('shutter');
          emitAmbientPulse(0.95, 'shutter');
          this.triggerOutcome('GAME OVER');
          return;
        }
      }
    }
  }

  public onDpad(dir: LizOsDir): boolean {
    if (this.phase !== 'playing') return false;
    if (dir === 'up') {
      this.pressJump(false);
      return true;
    }
    if (dir === 'left' || dir === 'right') {
      const isHeld = dir === 'left' ? this.dpadLeft : this.dpadRight;
      if (!isHeld) {
        this.tapNudgeDir = dir === 'left' ? -1 : 1;
        this.tapNudgeTimer = 0.11;
      }
      return true;
    }
    if (dir === 'down') {
      if (!this.grounded && this.vy < 4) {
        this.vy = 4;
      }
      return true;
    }
    return false;
  }

  public onDpadHold(dir: 'left' | 'right', held: boolean): void {
    if (dir === 'left') this.dpadLeft = held;
    else this.dpadRight = held;
  }

  public onConfirm(): boolean {
    if (this.phase !== 'playing') return false;
    this.pressJump(false);
    return true;
  }

  public onKeyDown(e: KeyboardEvent): boolean {
    if (this.phase !== 'playing') return false;
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') {
      e.preventDefault();
      this.keyLeft = true;
      return true;
    }
    if (k === 'ArrowRight' || k === 'd' || k === 'D') {
      e.preventDefault();
      this.keyRight = true;
      return true;
    }
    if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ') {
      e.preventDefault();
      if (!e.repeat) {
        this.pressJump(true);
      }
      return true;
    }
    if (k === 'ArrowDown' || k === 's' || k === 'S') {
      e.preventDefault();
      return true;
    }
    return false;
  }

  public onKeyUp(e: KeyboardEvent): void {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') {
      this.keyLeft = false;
    } else if (k === 'ArrowRight' || k === 'd' || k === 'D') {
      this.keyRight = false;
    } else if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ') {
      this.releaseJump();
    }
  }

  public render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    // Pure Obsidian OLED backdrop
    ctx.fillStyle = '#07080A';
    ctx.fillRect(0, 0, w, h);

    const tile = h / WORLD_ROWS;
    const visibleCols = w / tile;
    const targetCamX = Math.max(
      0,
      Math.min(WORLD_COLS - visibleCols, this.px - visibleCols * 0.36)
    );
    this.camX += (targetCamX - this.camX) * 0.22;

    const nowMs = performance.now();

    // 1. Sky dots / stars (0.15x parallax)
    for (const star of SKY_STARS) {
      const sx = Math.round(((star.x - this.camX * 0.15) % (visibleCols + 6)) * tile);
      const drawX = sx < -4 ? sx + Math.ceil((visibleCols + 6) * tile) : sx;
      if (drawX < 0 || drawX > w) continue;
      const sy = Math.round(star.y * tile);
      ctx.fillStyle = star.accent
        ? 'rgba(224, 83, 32, 0.45)'
        : star.bright
          ? 'rgba(142, 153, 168, 0.32)'
          : 'rgba(142, 153, 168, 0.15)';
      ctx.fillRect(drawX, sy, star.bright ? 2 : 1, star.bright ? 2 : 1);
    }

    // 2. Stepped 1-1 Pixel Clouds (0.35x parallax)
    for (const cloud of CLOUD_ANCHORS) {
      const cx = Math.round((cloud.col - this.camX * 0.35) * tile);
      const cw = Math.round(cloud.span * tile);
      if (cx + cw < -8 || cx > w + 8) continue;
      const cy = Math.round(cloud.row * tile);
      const ch = Math.max(5, Math.round(tile * 0.65));

      // Stepped pixel cloud silhouette
      ctx.fillStyle = '#11151D';
      ctx.fillRect(cx + Math.round(cw * 0.22), cy, Math.round(cw * 0.56), Math.round(ch * 0.55));
      ctx.fillRect(cx, cy + Math.round(ch * 0.35), cw, Math.round(ch * 0.65));
      // Subtle top pixel rim
      ctx.fillStyle = '#262D3A';
      ctx.fillRect(cx + Math.round(cw * 0.24), cy, Math.round(cw * 0.52), 1);
      ctx.fillRect(cx + 1, cy + Math.round(ch * 0.35), Math.round(cw * 0.22), 1);
      ctx.fillRect(cx + Math.round(cw * 0.76), cy + Math.round(ch * 0.35), Math.round(cw * 0.22), 1);
    }

    // 3. Stepped Horizon Pixel Hills (0.55x parallax)
    const groundY = Math.round(GROUND_ROW * tile);
    for (const hill of HILL_ANCHORS) {
      const hx = Math.round((hill.col - this.camX * 0.55) * tile);
      const hw = Math.round(hill.w * tile);
      if (hx + hw < -8 || hx > w + 8) continue;
      const hh = Math.round(hill.h * tile);
      const tier1H = Math.round(hh * 0.45);
      const tier2H = Math.round(hh * 0.35);
      const tier3H = Math.max(3, hh - tier1H - tier2H);
      ctx.fillStyle = '#0D1016';
      ctx.fillRect(hx, groundY - tier1H, hw, tier1H);
      ctx.fillRect(hx + Math.round(hw * 0.16), groundY - tier1H - tier2H, Math.round(hw * 0.68), tier2H);
      ctx.fillRect(hx + Math.round(hw * 0.34), groundY - hh, Math.round(hw * 0.32), tier3H);
      ctx.fillStyle = '#1D222D';
      ctx.fillRect(hx + Math.round(hw * 0.34), groundY - hh, Math.round(hw * 0.32), 1);
    }

    // Subtle precision telemetry vertical grid ticks
    ctx.strokeStyle = 'rgba(142, 153, 168, 0.05)';
    ctx.lineWidth = 1;
    const gridStart = Math.floor(this.camX / 4) * 4;
    ctx.beginPath();
    for (let c = gridStart; c < this.camX + visibleCols + 4; c += 4) {
      const gx = Math.round((c - this.camX) * tile) + 0.5;
      ctx.moveTo(gx, 18);
      ctx.lineTo(gx, groundY);
    }
    ctx.stroke();

    const startCol = Math.max(0, Math.floor(this.camX) - 1);
    const endCol = Math.min(WORLD_COLS - 1, Math.ceil(this.camX + visibleCols) + 1);

    // 4. Flagpole & Pixel Monument
    if (FLAG_COL >= startCol - 1 && FLAG_COL <= endCol + 6) {
      const poleX = Math.round((FLAG_COL + 0.45 - this.camX) * tile);
      const poleTop = Math.round(2 * tile);
      const poleBot = Math.round(10 * tile);

      ctx.fillStyle = '#8E99A8';
      ctx.fillRect(poleX, poleTop, 2, poleBot - poleTop);

      // Finial orb in #E05320
      ctx.fillStyle = '#E05320';
      ctx.beginPath();
      ctx.arc(poleX + 1, poleTop, Math.max(2.5, tile * 0.19), 0, Math.PI * 2);
      ctx.fill();

      // Pennant flag
      const flagY = Math.round((2.3 + this.flagSlideFrac * (GROUND_ROW - 3.6 - 2.3)) * tile);
      const flagW = Math.round(tile * 0.9);
      const flagH = Math.round(tile * 0.6);
      ctx.fillStyle = '#E05320';
      ctx.beginPath();
      ctx.moveTo(poleX, flagY);
      ctx.lineTo(poleX - flagW, flagY + flagH * 0.5);
      ctx.lineTo(poleX, flagY + flagH);
      ctx.closePath();
      ctx.fill();

      // Crenellated finish fort at col 133..136
      const fortX = Math.round((133 - this.camX) * tile);
      const fortW = Math.round(3.4 * tile);
      const fortH = Math.round(2.5 * tile);
      const fortY = groundY - fortH;
      ctx.fillStyle = '#12151C';
      ctx.fillRect(fortX, fortY, fortW, fortH);
      ctx.strokeStyle = '#5E6878';
      ctx.lineWidth = 1;
      ctx.strokeRect(fortX + 0.5, fortY + 0.5, fortW - 1, fortH - 1);

      // Pixel battlements on fort top
      const merlonW = Math.max(3, Math.round(fortW * 0.2));
      for (let m = 0; m < 3; m++) {
        const mx = fortX + Math.round(m * ((fortW - merlonW) / 2));
        ctx.fillStyle = '#252B36';
        ctx.fillRect(mx, fortY - 3, merlonW, 3);
      }

      // Beacon pixel + arch doorway
      ctx.fillStyle = '#E05320';
      ctx.fillRect(fortX + Math.floor(fortW * 0.5) - 1, fortY + 3, 2, 2);

      const doorW = Math.round(tile * 0.95);
      const doorH = Math.round(tile * 1.25);
      ctx.fillStyle = '#07080A';
      ctx.fillRect(fortX + Math.floor((fortW - doorW) * 0.5), groundY - doorH, doorW, doorH);
    }

    // 5. Render Tiles
    const bumpMap = new Map<string, number>();
    for (const b of this.bumps) {
      bumpMap.set(`${b.col},${b.row}`, Math.sin((b.timer / 0.14) * Math.PI) * tile * 0.26);
    }

    const qPulse = Math.floor(nowMs / 280) % 2 === 0;

    for (let r = 0; r < WORLD_ROWS; r++) {
      for (let c = startCol; c <= endCol; c++) {
        const t = this.grid[r]![c]!;
        if (t === '.') continue;

        const x0 = Math.round((c - this.camX) * tile);
        const x1 = Math.round((c + 1 - this.camX) * tile);
        const yBump = bumpMap.get(`${c},${r}`) ?? 0;
        const y0 = Math.round(r * tile - yBump);
        const y1 = Math.round((r + 1) * tile - yBump);
        const tw = Math.max(1, x1 - x0);
        const th = Math.max(1, y1 - y0);

        if (t === 'G') {
          ctx.fillStyle = '#141820';
          ctx.fillRect(x0, y0, tw, th);
          if (r === GROUND_ROW) {
            ctx.fillStyle = '#F3F5F8';
            ctx.fillRect(x0, y0, tw, 2);
            ctx.fillStyle = '#5E6878';
            ctx.fillRect(x0, y0 + 2, tw, 1);
          } else {
            ctx.fillStyle = '#0E1117';
            ctx.fillRect(x0 + 1, y0 + 1, tw - 2, th - 2);
          }
          // Stone mortar joints
          ctx.fillStyle = '#07080A';
          ctx.fillRect(x0, y0 + Math.floor(th * 0.55), tw, 1);
          ctx.fillRect(x0, y0, 1, th);
        } else if (t === 'B') {
          // Crisp Brick Block with staggered mortar lines
          ctx.fillStyle = '#6D7684';
          ctx.fillRect(x0 + 0.5, y0 + 0.5, tw - 1, th - 1);
          ctx.fillStyle = '#F3F5F8';
          ctx.fillRect(x0 + 1, y0 + 1, tw - 2, 1.5);
          ctx.fillStyle = '#07080A';
          ctx.fillRect(x0, y0 + Math.floor(th * 0.5), tw, 1);
          ctx.fillRect(x0 + Math.floor(tw * 0.5), y0, 1, Math.floor(th * 0.5));
          ctx.fillRect(x0 + Math.floor(tw * 0.25), y0 + Math.floor(th * 0.5), 1, Math.ceil(th * 0.5));
          ctx.fillRect(x0 + Math.floor(tw * 0.75), y0 + Math.floor(th * 0.5), 1, Math.ceil(th * 0.5));
        } else if (t === '?') {
          // Orange-accented ? Question Block with corner rivets
          ctx.fillStyle = '#1E120B';
          ctx.fillRect(x0 + 0.5, y0 + 0.5, tw - 1, th - 1);
          ctx.strokeStyle = '#E05320';
          ctx.lineWidth = 1;
          ctx.strokeRect(x0 + 1, y0 + 1, tw - 2, th - 2);
          // 4 corner rivets
          ctx.fillStyle = '#E05320';
          ctx.fillRect(x0 + 2, y0 + 2, 1.5, 1.5);
          ctx.fillRect(x0 + tw - 3.5, y0 + 2, 1.5, 1.5);
          ctx.fillRect(x0 + 2, y0 + th - 3.5, 1.5, 1.5);
          ctx.fillRect(x0 + tw - 3.5, y0 + th - 3.5, 1.5, 1.5);
          // Bold ? glyph
          ctx.fillStyle = qPulse ? '#FFFFFF' : '#E05320';
          ctx.font = `700 ${Math.max(8, Math.round(tile * 0.66))}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('?', x0 + tw * 0.5, y0 + th * 0.55);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
        } else if (t === 'U') {
          // Used block with subtle corner rivets
          ctx.fillStyle = '#1F242E';
          ctx.fillRect(x0 + 0.5, y0 + 0.5, tw - 1, th - 1);
          ctx.strokeStyle = '#4B5362';
          ctx.lineWidth = 1;
          ctx.strokeRect(x0 + 1, y0 + 1, tw - 2, th - 2);
          ctx.fillStyle = '#4B5362';
          ctx.fillRect(x0 + 2, y0 + 2, 1, 1);
          ctx.fillRect(x0 + tw - 3, y0 + 2, 1, 1);
          ctx.fillRect(x0 + 2, y0 + th - 3, 1, 1);
          ctx.fillRect(x0 + tw - 3, y0 + th - 3, 1, 1);
        } else if (t === 'S') {
          // Staircase beveled stone block
          ctx.fillStyle = '#8E99A8';
          ctx.fillRect(x0 + 0.5, y0 + 0.5, tw - 1, th - 1);
          ctx.fillStyle = '#525B69';
          ctx.fillRect(x0 + 2, y0 + 2, tw - 4, th - 4);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(x0 + 1, y0 + 1, tw - 2, 1);
        } else if (t === '[' || t === ']' || t === '{' || t === '}') {
          // Clean industrial pipe
          const isLip = t === '[' || t === ']';
          const isLeft = t === '[' || t === '{';
          const inset = isLip ? 0 : 1.5;
          const px = isLeft ? x0 + inset : x0;
          const pw = tw - inset;
          ctx.fillStyle = isLip ? '#254E3D' : '#183529';
          ctx.fillRect(px, y0, pw, th);
          if (isLeft) {
            ctx.fillStyle = '#448469';
            ctx.fillRect(px + 2, y0 + 1, Math.max(2, Math.floor(pw * 0.24)), th - 2);
          }
          ctx.strokeStyle = '#5CA485';
          ctx.lineWidth = 1;
          if (isLip) {
            ctx.strokeRect(px + 0.5, y0 + 0.5, pw - 1, th - 1);
          } else {
            ctx.fillStyle = '#5CA485';
            if (isLeft) ctx.fillRect(px, y0, 1, th);
            else ctx.fillRect(px + pw - 1, y0, 1, th);
          }
        }
      }
    }

    // 6. Animated Spinning #E05320 Coins
    for (const c of this.coinsPop) {
      const cx = (c.x - this.camX) * tile;
      const cy = c.y * tile;
      const r = Math.max(2.5, tile * 0.26);
      const spinScale = Math.max(0.24, Math.abs(Math.cos((c.maxLife - c.life) * 24)));
      ctx.fillStyle = '#E05320';
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 0.72 * spinScale, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(cx - 0.5, cy - r * 0.45, 1, r * 0.9);
    }

    // Brick debris particles
    ctx.fillStyle = '#8E99A8';
    for (const d of this.debris) {
      const dx = (d.x - this.camX) * tile;
      const dy = d.y * tile;
      ctx.fillRect(dx - 1.5, dy - 1.5, 3, 3);
    }

    // 7. Patrolling Pixel Goomba Bots
    for (const enemy of this.enemies) {
      if (enemy.x < this.camX - 2 || enemy.x > this.camX + visibleCols + 2) continue;
      if (!enemy.alive && enemy.squashTimer <= 0) continue;

      const ex = Math.round((enemy.x - this.camX) * tile);
      const ew = Math.max(6, Math.round(enemy.w * tile));
      const eh = Math.max(6, Math.round(enemy.h * tile));
      const ey = Math.round(enemy.y * tile);

      if (!enemy.alive) {
        ctx.fillStyle = '#6D7684';
        ctx.fillRect(ex, ey + eh - 3, ew, 3);
        ctx.fillStyle = '#E05320';
        ctx.fillRect(ex + 2, ey + eh - 2, 2, 1);
        ctx.fillRect(ex + ew - 4, ey + eh - 2, 2, 1);
        continue;
      }

      // Stepped pixel dome cap
      ctx.fillStyle = '#8E99A8';
      ctx.fillRect(ex + 1, ey + 1, ew - 2, Math.round(eh * 0.58));
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(ex + 2, ey, ew - 4, 2);
      // Furrowed brow + glowing #E05320 eyes
      ctx.fillStyle = '#07080A';
      ctx.fillRect(ex + 2, ey + Math.round(eh * 0.24), ew - 4, 1);
      ctx.fillStyle = '#E05320';
      ctx.fillRect(ex + 2, ey + Math.round(eh * 0.31), 2, 2);
      ctx.fillRect(ex + ew - 4, ey + Math.round(eh * 0.31), 2, 2);
      // Alternating pixel feet
      const stride = Math.sin(nowMs * 0.015 + enemy.id) > 0 ? 1 : -1;
      ctx.fillStyle = '#5E6878';
      ctx.fillRect(
        ex + 1 + Math.max(0, stride),
        ey + Math.round(eh * 0.62),
        Math.floor(ew * 0.36),
        Math.ceil(eh * 0.36)
      );
      ctx.fillRect(
        ex + ew - Math.floor(ew * 0.36) - 1 + Math.min(0, stride),
        ey + Math.round(eh * 0.62),
        Math.floor(ew * 0.36),
        Math.ceil(eh * 0.36)
      );
    }

    // 8. Floating Score Popups
    if (this.scorePopups.length > 0) {
      ctx.font = '700 7.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const pop of this.scorePopups) {
        ctx.globalAlpha = Math.max(0, Math.min(1, pop.life / pop.maxLife));
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, (pop.x - this.camX) * tile, pop.y * tile);
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
    }

    // 9. Player Character (MARIO·07 pixel sprite)
    const pScreenX = Math.round((this.px - this.camX) * tile);
    const pScreenY = Math.round(this.py * tile);
    const pw = Math.max(6, Math.round(PLAYER_W * tile));
    const ph = Math.max(8, Math.round(PLAYER_H * tile));

    // Cap + visor in #E05320
    ctx.fillStyle = '#E05320';
    ctx.fillRect(pScreenX + 1, pScreenY, pw - 2, Math.max(2, Math.round(ph * 0.26)));
    const visorX = this.facing > 0 ? pScreenX + pw - 3 : pScreenX;
    ctx.fillRect(visorX, pScreenY + Math.round(ph * 0.14), 3, 2);

    // Head / Torso in #FFFFFF ivory
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(pScreenX + 1, pScreenY + Math.round(ph * 0.26), pw - 2, Math.round(ph * 0.44));
    // Overall accent strap
    ctx.fillStyle = '#E05320';
    ctx.fillRect(pScreenX + 2, pScreenY + Math.round(ph * 0.56), pw - 4, 1.5);
    // Eye pixel
    ctx.fillStyle = '#07080A';
    const eyeX = this.facing > 0 ? pScreenX + pw - 3 : pScreenX + 2;
    ctx.fillRect(eyeX, pScreenY + Math.round(ph * 0.32), 1.5, 2);

    // Striding legs in #8E99A8
    const legTop = pScreenY + Math.round(ph * 0.7);
    const legH = Math.max(2, pScreenY + ph - legTop);
    const stepShift = !this.grounded ? 1 : Math.round(Math.sin(this.walkAnim) * 1.5);
    ctx.fillStyle = '#8E99A8';
    ctx.fillRect(pScreenX + 1 + stepShift, legTop, Math.max(2, Math.floor(pw * 0.34)), legH);
    ctx.fillRect(
      pScreenX + pw - Math.max(2, Math.floor(pw * 0.34)) - 1 - stepShift,
      legTop,
      Math.max(2, Math.floor(pw * 0.34)),
      legH
    );

    // 10. Top HUD Overlay (Style A×D OLED)
    const hudH = 17;
    ctx.fillStyle = 'rgba(7, 8, 10, 0.88)';
    ctx.fillRect(0, 0, w, hudH);
    ctx.fillStyle = '#1E222B';
    ctx.fillRect(0, hudH - 1, w, 1);

    const monoFont = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';
    ctx.font = `700 8.5px ${monoFont}`;
    ctx.textBaseline = 'middle';
    const cy = hudH * 0.5;

    drawDimmedHudScore(ctx, 6, cy, 'SCR ', this.score, 5, '#FFFFFF', '#525B69');

    // Coins in orange
    ctx.fillStyle = '#E05320';
    ctx.fillText(`● ×${String(this.coins).padStart(2, '0')}`, Math.round(w * 0.37), cy);

    // Distance %
    ctx.fillStyle = '#8E99A8';
    ctx.fillText(`DIST ${String(this.getDistPct()).padStart(2, '0')}%`, Math.round(w * 0.58), cy);

    // High Score right-aligned
    ctx.textAlign = 'right';
    ctx.fillStyle = this.newHi ? '#E05320' : '#6D7684';
    ctx.fillText(`HI ${String(this.hiScore).padStart(5, '0')}`, w - 6, cy);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
  }
}
