import { TETRIS_STORAGE_KEY } from './scores';
import type { LizOsDir } from '@/lib/lizos/types';
import { playSound } from '@/lib/sound';
import { emitAmbientPulse } from '@/lib/ambient-canvas';

const COLS = 10;
const ROWS = 18;
const LOCK_DELAY_SEC = 0.45;
const MAX_LOCK_RESETS = 12;
const CLEAR_FLASH_SEC = 0.16;
const DAS_SEC = 0.165;
const ARR_SEC = 0.048;
const SOFT_DROP_ARR_SEC = 0.045;

type PieceKind = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';
type CellCoord = readonly [number, number];
type RotationStates = readonly [
  readonly CellCoord[],
  readonly CellCoord[],
  readonly CellCoord[],
  readonly CellCoord[],
];

const PIECE_KINDS: readonly PieceKind[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

const SHAPES: Record<PieceKind, RotationStates> = {
  I: [
    [
      [0, 1],
      [1, 1],
      [2, 1],
      [3, 1],
    ],
    [
      [2, 0],
      [2, 1],
      [2, 2],
      [2, 3],
    ],
    [
      [0, 2],
      [1, 2],
      [2, 2],
      [3, 2],
    ],
    [
      [1, 0],
      [1, 1],
      [1, 2],
      [1, 3],
    ],
  ],
  O: [
    [
      [1, 0],
      [2, 0],
      [1, 1],
      [2, 1],
    ],
    [
      [1, 0],
      [2, 0],
      [1, 1],
      [2, 1],
    ],
    [
      [1, 0],
      [2, 0],
      [1, 1],
      [2, 1],
    ],
    [
      [1, 0],
      [2, 0],
      [1, 1],
      [2, 1],
    ],
  ],
  T: [
    [
      [1, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
    [
      [1, 0],
      [1, 1],
      [2, 1],
      [1, 2],
    ],
    [
      [0, 1],
      [1, 1],
      [2, 1],
      [1, 2],
    ],
    [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, 2],
    ],
  ],
  S: [
    [
      [1, 0],
      [2, 0],
      [0, 1],
      [1, 1],
    ],
    [
      [1, 0],
      [1, 1],
      [2, 1],
      [2, 2],
    ],
    [
      [1, 1],
      [2, 1],
      [0, 2],
      [1, 2],
    ],
    [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 2],
    ],
  ],
  Z: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
    ],
    [
      [2, 0],
      [1, 1],
      [2, 1],
      [1, 2],
    ],
    [
      [0, 1],
      [1, 1],
      [1, 2],
      [2, 2],
    ],
    [
      [1, 0],
      [0, 1],
      [1, 1],
      [0, 2],
    ],
  ],
  J: [
    [
      [0, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
    [
      [1, 0],
      [2, 0],
      [1, 1],
      [1, 2],
    ],
    [
      [0, 1],
      [1, 1],
      [2, 1],
      [2, 2],
    ],
    [
      [1, 0],
      [1, 1],
      [0, 2],
      [1, 2],
    ],
  ],
  L: [
    [
      [2, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
    [
      [1, 0],
      [1, 1],
      [1, 2],
      [2, 2],
    ],
    [
      [0, 1],
      [1, 1],
      [2, 1],
      [0, 2],
    ],
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [1, 2],
    ],
  ],
};

// High-contrast #FFFFFF / #8E99A8 monochrome shades for locked stack cells (Style A×D OLED)
const LOCKED_SHADE: Record<PieceKind, string> = {
  I: '#FFFFFF',
  O: '#E5EAF0',
  T: '#C8D1DC',
  S: '#A3AEBC',
  Z: '#8E99A8',
  J: '#7B8696',
  L: '#D7DEE7',
};

// Standard SRS clockwise kick tables in Y-down screen coordinates (index = fromRot: 0->1, 1->2, 2->3, 3->0)
const SRS_KICKS_JLSTZ_CW: readonly (readonly CellCoord[])[] = [
  [
    [0, 0],
    [-1, 0],
    [-1, -1],
    [0, 2],
    [-1, 2],
  ],
  [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, -2],
    [1, -2],
  ],
  [
    [0, 0],
    [1, 0],
    [1, -1],
    [0, 2],
    [1, 2],
  ],
  [
    [0, 0],
    [-1, 0],
    [-1, 1],
    [0, -2],
    [-1, -2],
  ],
];

const SRS_KICKS_I_CW: readonly (readonly CellCoord[])[] = [
  [
    [0, 0],
    [-2, 0],
    [1, 0],
    [-2, 1],
    [1, -2],
  ],
  [
    [0, 0],
    [-1, 0],
    [2, 0],
    [-1, -2],
    [2, 1],
  ],
  [
    [0, 0],
    [2, 0],
    [-1, 0],
    [2, -1],
    [-1, 2],
  ],
  [
    [0, 0],
    [1, 0],
    [-2, 0],
    [1, 2],
    [-2, -1],
  ],
];

const LINE_POINTS = [0, 100, 300, 500, 800] as const;

function readHighScore(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(TETRIS_STORAGE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function writeHighScore(score: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TETRIS_STORAGE_KEY, String(Math.floor(score)));
  } catch {
    // Ignore restricted storage contexts
  }
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  if (rad <= 0.4) {
    ctx.fillRect(x, y, w, h);
    return;
  }
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
  ctx.fill();
}

function drawDimmedZeroNumber(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  value: number,
  digits: number,
  font: string,
  activeColor: string,
  zeroColor: string
): void {
  const safeVal = Math.max(0, Math.floor(value));
  const padded = String(safeVal).padStart(digits, '0');
  const rawStr = String(safeVal);
  const leadingZeros = safeVal === 0 ? Math.max(0, digits - 1) : Math.max(0, padded.length - rawStr.length);

  ctx.font = font;
  ctx.textBaseline = 'top';
  let cursorX = x;
  if (leadingZeros > 0) {
    const prefix = padded.slice(0, leadingZeros);
    ctx.fillStyle = zeroColor;
    ctx.fillText(prefix, cursorX, y);
    cursorX += ctx.measureText(prefix).width;
  }
  const tail = padded.slice(leadingZeros);
  ctx.fillStyle = activeColor;
  ctx.fillText(tail, cursorX, y);
}

export interface TetrisCallbacks {
  onGameOver: (score: number, hi: number, isNewHi: boolean) => void;
  onScoreChange?: (score: number, lines: number, level: number) => void;
  onLinesCleared?: (points: number, linesCleared: number) => void;
  onHighScore?: (hi: number) => void;
}

export class TetrisGame {
  private grid: (PieceKind | null)[][] = [];
  private bag: PieceKind[] = [];
  private curKind: PieceKind = 'T';
  private nextKind: PieceKind = 'I';
  private curX = 3;
  private curY = 0;
  private curRot = 0;

  private score = 0;
  private lines = 0;
  private level = 1;
  private hiScore = readHighScore();
  private newHi = false;
  private ended = false;

  private gravityAccum = 0;
  private lockAccum = 0;
  private lockResets = 0;
  private isGrounded = false;

  private clearingRows: number[] = [];
  private flashTimer = 0;

  // Continuous hold state (both D-pad hold and keyboard hold)
  private dpadLeft = false;
  private dpadRight = false;
  private keyLeft = false;
  private keyRight = false;
  private keyDown = false;
  private activeHorizDir: -1 | 0 | 1 = 0;
  private dasAccum = 0;
  private arrAccum = 0;
  private dasTriggered = false;
  private downAccum = 0;

  private readonly callbacks: TetrisCallbacks;

  constructor(callbacks: TetrisCallbacks) {
    this.callbacks = callbacks;
    this.resetBoard();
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

  public getLines(): number {
    return this.lines;
  }

  public getLevel(): number {
    return this.level;
  }

  public isEnded(): boolean {
    return this.ended;
  }

  public start(): void {
    this.hiScore = Math.max(this.hiScore, readHighScore());
    this.newHi = false;
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.ended = false;
    this.clearingRows = [];
    this.flashTimer = 0;
    this.clearHolds();
    this.resetBoard();
    this.bag = [];
    this.fillBag();
    this.nextKind = this.drawFromBag();
    this.spawnNextPiece();
    this.callbacks.onScoreChange?.(this.score, this.lines, this.level);
  }

  public clearHolds(): void {
    this.dpadLeft = false;
    this.dpadRight = false;
    this.keyLeft = false;
    this.keyRight = false;
    this.keyDown = false;
    this.activeHorizDir = 0;
    this.dasAccum = 0;
    this.arrAccum = 0;
    this.dasTriggered = false;
    this.downAccum = 0;
  }

  private resetBoard(): void {
    this.grid = Array.from({ length: ROWS }, () => Array<PieceKind | null>(COLS).fill(null));
  }

  private fillBag(): void {
    const nextBag: PieceKind[] = [...PIECE_KINDS];
    for (let i = nextBag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = nextBag[i]!;
      nextBag[i] = nextBag[j]!;
      nextBag[j] = tmp;
    }
    this.bag.push(...nextBag);
  }

  private drawFromBag(): PieceKind {
    if (this.bag.length <= 2) {
      this.fillBag();
    }
    return this.bag.shift() ?? 'T';
  }

  private spawnNextPiece(): void {
    this.curKind = this.nextKind;
    this.nextKind = this.drawFromBag();
    this.curRot = 0;
    this.curX = 3;
    this.curY = this.curKind === 'I' ? -1 : 0;
    this.gravityAccum = 0;
    this.lockAccum = 0;
    this.lockResets = 0;
    this.isGrounded = false;

    if (!this.canPlace(this.curX, this.curY, this.curRot)) {
      if (this.canPlace(this.curX, this.curY - 1, this.curRot)) {
        this.curY -= 1;
      } else {
        this.triggerGameOver();
        return;
      }
    }
    this.isGrounded = !this.canPlace(this.curX, this.curY + 1, this.curRot);
  }

  private getCells(kind: PieceKind, rot: number): readonly CellCoord[] {
    return SHAPES[kind][((rot % 4) + 4) % 4]!;
  }

  private canPlace(x: number, y: number, rot: number): boolean {
    const cells = this.getCells(this.curKind, rot);
    for (const [cx, cy] of cells) {
      const gx = x + cx;
      const gy = y + cy;
      if (gx < 0 || gx >= COLS || gy >= ROWS) return false;
      if (gy >= 0 && this.grid[gy]![gx] !== null) return false;
    }
    return true;
  }

  private getGhostY(): number {
    let gy = this.curY;
    while (this.canPlace(this.curX, gy + 1, this.curRot)) {
      gy++;
    }
    return gy;
  }

  private getGravityIntervalSec(): number {
    return Math.max(0.095, 0.72 * Math.pow(0.84, this.level - 1));
  }

  private onPieceManipulated(): void {
    const groundedNow = !this.canPlace(this.curX, this.curY + 1, this.curRot);
    if (groundedNow && this.lockResets < MAX_LOCK_RESETS) {
      this.lockAccum = 0;
      this.lockResets++;
    } else if (!groundedNow) {
      this.lockAccum = 0;
    }
    this.isGrounded = groundedNow;
  }

  private moveX(dx: -1 | 1): boolean {
    if (this.ended || this.clearingRows.length > 0) return false;
    if (!this.canPlace(this.curX + dx, this.curY, this.curRot)) return false;
    this.curX += dx;
    this.onPieceManipulated();
    playSound('microTick');
    return true;
  }

  private rotate(dir: 1 | -1): boolean {
    if (this.ended || this.clearingRows.length > 0) return false;
    if (this.curKind === 'O') {
      playSound('microTick');
      return true;
    }
    const prevRot = this.curRot;
    const nextRot = (prevRot + dir + 4) & 3;
    const table = this.curKind === 'I' ? SRS_KICKS_I_CW : SRS_KICKS_JLSTZ_CW;
    const kicks = dir === 1 ? table[prevRot]! : table[nextRot]!;

    for (const [kx, ky] of kicks) {
      const dx = dir === 1 ? kx : -kx;
      const dy = dir === 1 ? ky : -ky;
      if (this.canPlace(this.curX + dx, this.curY + dy, nextRot)) {
        this.curX += dx;
        this.curY += dy;
        this.curRot = nextRot;
        this.onPieceManipulated();
        playSound('tick');
        return true;
      }
    }
    return false;
  }

  private softDrop(playSfx = true): boolean {
    if (this.ended || this.clearingRows.length > 0) return false;
    if (this.canPlace(this.curX, this.curY + 1, this.curRot)) {
      this.curY += 1;
      this.gravityAccum = 0;
      this.addScore(1);
      this.isGrounded = !this.canPlace(this.curX, this.curY + 1, this.curRot);
      if (playSfx) playSound('microTick');
      return true;
    }
    return false;
  }

  private hardDrop(): void {
    if (this.ended || this.clearingRows.length > 0) return;
    const targetY = this.getGhostY();
    const dropped = Math.max(0, targetY - this.curY);
    this.curY = targetY;
    if (dropped > 0) {
      this.addScore(dropped * 2);
    }
    this.lockCurrentPiece();
  }

  private lockCurrentPiece(): void {
    const cells = this.getCells(this.curKind, this.curRot);
    let toppedOut = false;
    for (const [cx, cy] of cells) {
      const gx = this.curX + cx;
      const gy = this.curY + cy;
      if (gy < 0) {
        toppedOut = true;
      } else if (gy < ROWS && gx >= 0 && gx < COLS) {
        this.grid[gy]![gx] = this.curKind;
      }
    }

    if (toppedOut) {
      this.triggerGameOver();
      return;
    }

    const fullRows: number[] = [];
    for (let r = 0; r < ROWS; r++) {
      if (this.grid[r]!.every((cell) => cell !== null)) {
        fullRows.push(r);
      }
    }

    if (fullRows.length > 0) {
      this.clearingRows = fullRows;
      this.flashTimer = CLEAR_FLASH_SEC;
      playSound('shutter');
      emitAmbientPulse(fullRows.length >= 4 ? 1.25 : 0.9, 'shutter');
    } else {
      playSound('latch');
      this.spawnNextPiece();
    }
  }

  private finishLineClear(): void {
    const cleared = this.clearingRows.length;
    if (cleared <= 0) return;

    const clearSet = new Set(this.clearingRows);
    const remaining = this.grid.filter((_, idx) => !clearSet.has(idx));
    while (remaining.length < ROWS) {
      remaining.unshift(Array<PieceKind | null>(COLS).fill(null));
    }
    this.grid = remaining;
    this.clearingRows = [];

    const pts = (LINE_POINTS[Math.min(4, cleared)] ?? 800) * this.level;
    this.lines += cleared;
    this.level = 1 + Math.floor(this.lines / 10);
    this.addScore(pts);
    this.callbacks.onLinesCleared?.(pts, cleared);
    this.spawnNextPiece();
  }

  private addScore(delta: number): void {
    if (delta <= 0) return;
    this.score += delta;
    if (this.score > this.hiScore) {
      this.hiScore = this.score;
      this.newHi = true;
      writeHighScore(this.hiScore);
      this.callbacks.onHighScore?.(this.hiScore);
    }
    this.callbacks.onScoreChange?.(this.score, this.lines, this.level);
  }

  private triggerGameOver(): void {
    this.ended = true;
    this.clearHolds();
    if (this.score > this.hiScore) {
      this.hiScore = this.score;
      this.newHi = true;
      writeHighScore(this.hiScore);
      this.callbacks.onHighScore?.(this.hiScore);
    }
    playSound('shutter');
    emitAmbientPulse(0.95, 'shutter');
    this.callbacks.onGameOver(this.score, this.hiScore, this.newHi);
  }

  private syncHorizHold(): void {
    const left = this.dpadLeft || this.keyLeft;
    const right = this.dpadRight || this.keyRight;
    const nextDir: -1 | 0 | 1 = left && !right ? -1 : right && !left ? 1 : 0;
    if (nextDir !== this.activeHorizDir) {
      this.activeHorizDir = nextDir;
      this.dasAccum = 0;
      this.arrAccum = 0;
      this.dasTriggered = false;
    }
  }

  public step(dtSec: number): void {
    if (this.ended) return;

    if (this.clearingRows.length > 0) {
      this.flashTimer -= dtSec;
      if (this.flashTimer <= 0) {
        this.finishLineClear();
      }
      return;
    }

    if (this.activeHorizDir !== 0) {
      if (!this.dasTriggered) {
        this.dasAccum += dtSec;
        if (this.dasAccum >= DAS_SEC) {
          this.dasTriggered = true;
          this.arrAccum = 0;
          this.moveX(this.activeHorizDir);
        }
      } else {
        this.arrAccum += dtSec;
        while (this.arrAccum >= ARR_SEC) {
          this.arrAccum -= ARR_SEC;
          if (!this.moveX(this.activeHorizDir)) break;
        }
      }
    }

    if (this.keyDown) {
      this.downAccum += dtSec;
      while (this.downAccum >= SOFT_DROP_ARR_SEC) {
        this.downAccum -= SOFT_DROP_ARR_SEC;
        if (!this.softDrop(false)) break;
      }
    }

    this.isGrounded = !this.canPlace(this.curX, this.curY + 1, this.curRot);
    if (this.isGrounded) {
      this.lockAccum += dtSec;
      if (this.lockAccum >= LOCK_DELAY_SEC) {
        this.lockCurrentPiece();
      }
    } else {
      this.lockAccum = 0;
      this.gravityAccum += dtSec;
      const interval = this.getGravityIntervalSec();
      while (this.gravityAccum >= interval) {
        this.gravityAccum -= interval;
        if (this.canPlace(this.curX, this.curY + 1, this.curRot)) {
          this.curY += 1;
        } else {
          this.isGrounded = true;
          break;
        }
      }
    }
  }

  public onDpad(dir: LizOsDir): boolean {
    if (this.ended) return false;
    if (dir === 'left') {
      this.moveX(-1);
      return true;
    }
    if (dir === 'right') {
      this.moveX(1);
      return true;
    }
    if (dir === 'up') {
      this.rotate(1);
      return true;
    }
    if (dir === 'down') {
      this.softDrop(true);
      return true;
    }
    return false;
  }

  public onDpadHold(dir: 'left' | 'right', held: boolean): void {
    if (dir === 'left') this.dpadLeft = held;
    else this.dpadRight = held;
    this.syncHorizHold();
  }

  public onConfirm(): boolean {
    if (this.ended) return false;
    this.hardDrop();
    return true;
  }

  public onKeyDown(e: KeyboardEvent): boolean {
    if (this.ended) return false;
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') {
      e.preventDefault();
      if (!e.repeat) {
        this.keyLeft = true;
        this.syncHorizHold();
        this.moveX(-1);
      }
      return true;
    }
    if (k === 'ArrowRight' || k === 'd' || k === 'D') {
      e.preventDefault();
      if (!e.repeat) {
        this.keyRight = true;
        this.syncHorizHold();
        this.moveX(1);
      }
      return true;
    }
    if (k === 'ArrowUp' || k === 'w' || k === 'W') {
      e.preventDefault();
      if (!e.repeat) this.rotate(1);
      return true;
    }
    if (k === 'z' || k === 'Z' || k === 'q' || k === 'Q') {
      e.preventDefault();
      if (!e.repeat) this.rotate(-1);
      return true;
    }
    if (k === 'ArrowDown' || k === 's' || k === 'S') {
      e.preventDefault();
      if (!e.repeat) {
        this.keyDown = true;
        this.downAccum = 0;
        this.softDrop(true);
      }
      return true;
    }
    if (k === ' ') {
      e.preventDefault();
      if (!e.repeat) this.hardDrop();
      return true;
    }
    return false;
  }

  public onKeyUp(e: KeyboardEvent): void {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') {
      this.keyLeft = false;
      this.syncHorizHold();
    } else if (k === 'ArrowRight' || k === 'd' || k === 'D') {
      this.keyRight = false;
      this.syncHorizHold();
    } else if (k === 'ArrowDown' || k === 's' || k === 'S') {
      this.keyDown = false;
      this.downAccum = 0;
    }
  }

  public render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    // Pure Obsidian OLED backdrop
    ctx.fillStyle = '#07080A';
    ctx.fillRect(0, 0, w, h);

    const cell = Math.max(6, Math.floor((h - 8) / ROWS));
    const boardW = cell * COLS;
    const boardH = cell * ROWS;
    const gap = Math.max(12, Math.min(20, Math.floor((w - boardW) * 0.12)));
    const sideW = Math.min(138, Math.max(96, w - boardW - gap - 14));
    const totalW = boardW + gap + sideW;
    const ox = Math.max(8, Math.floor((w - totalW) * 0.5));
    const oy = Math.floor((h - boardH) * 0.5);

    // Playfield obsidian well + crisp Style D hairline grid
    ctx.fillStyle = '#050608';
    ctx.fillRect(ox, oy, boardW, boardH);

    ctx.strokeStyle = 'rgba(142, 153, 168, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < COLS; c++) {
      const lx = ox + c * cell + 0.5;
      ctx.moveTo(lx, oy);
      ctx.lineTo(lx, oy + boardH);
    }
    for (let r = 1; r < ROWS; r++) {
      const ly = oy + r * cell + 0.5;
      ctx.moveTo(ox, ly);
      ctx.lineTo(ox + boardW, ly);
    }
    ctx.stroke();

    // Subtle Style D dot-matrix intersection pins
    if (cell >= 10) {
      ctx.fillStyle = 'rgba(142, 153, 168, 0.18)';
      for (let r = 1; r < ROWS; r++) {
        for (let c = 1; c < COLS; c++) {
          ctx.fillRect(ox + c * cell, oy + r * cell, 1, 1);
        }
      }
    }

    // Style A architectural U-rail frame (turns #E05320 on danger top rows)
    const danger = this.grid[2]!.some((c) => c !== null) || this.grid[1]!.some((c) => c !== null);
    ctx.strokeStyle = danger ? '#E05320' : '#4E5766';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(ox - 0.5, oy);
    ctx.lineTo(ox - 0.5, oy + boardH + 0.5);
    ctx.lineTo(ox + boardW + 0.5, oy + boardH + 0.5);
    ctx.lineTo(ox + boardW + 0.5, oy);
    ctx.stroke();

    // Subtle top boundary hairline
    ctx.strokeStyle = danger ? 'rgba(224, 83, 32, 0.45)' : 'rgba(142, 153, 168, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ox, oy + 0.5);
    ctx.lineTo(ox + boardW, oy + 0.5);
    ctx.stroke();

    // Locked blocks (#FFFFFF / #8E99A8 sharp contrast)
    const clearSet = this.clearingRows.length > 0 ? new Set(this.clearingRows) : null;
    const flashBright = clearSet ? Math.floor(this.flashTimer * 24) % 2 === 0 : false;
    const blockRadius = cell >= 9 ? 1.5 : 0;

    for (let r = 0; r < ROWS; r++) {
      const isFlashingRow = clearSet?.has(r) ?? false;
      for (let c = 0; c < COLS; c++) {
        const kind = this.grid[r]![c];
        if (!kind) continue;
        const px = ox + c * cell + 1;
        const py = oy + r * cell + 1;
        const sz = cell - 2;
        if (isFlashingRow) {
          ctx.fillStyle = flashBright ? '#FFFFFF' : '#E05320';
          fillRoundedRect(ctx, px, py, sz, sz, blockRadius);
        } else {
          ctx.fillStyle = LOCKED_SHADE[kind];
          fillRoundedRect(ctx, px, py, sz, sz, blockRadius);
          if (sz >= 7) {
            ctx.fillStyle = 'rgba(7, 8, 10, 0.24)';
            ctx.fillRect(px + 2, py + 2, sz - 4, sz - 4);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
            ctx.fillRect(px + 1, py + 1, sz - 2, 1);
          }
        }
      }
    }

    // Ghost & Active piece
    if (!this.ended && this.clearingRows.length === 0) {
      const cells = this.getCells(this.curKind, this.curRot);
      const ghostY = this.getGhostY();

      // Crisp dotted Ghost Piece
      if (ghostY > this.curY) {
        ctx.save();
        for (const [cx, cy] of cells) {
          const gx = this.curX + cx;
          const gy = ghostY + cy;
          if (gy < 0 || gy >= ROWS) continue;
          const px = ox + gx * cell + 1;
          const py = oy + gy * cell + 1;
          const sz = cell - 2;
          ctx.fillStyle = 'rgba(224, 83, 32, 0.08)';
          ctx.fillRect(px, py, sz, sz);
          ctx.strokeStyle = 'rgba(224, 83, 32, 0.65)';
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 2]);
          ctx.strokeRect(px + 0.5, py + 0.5, sz - 1, sz - 1);
        }
        ctx.restore();
      }

      // Vivid #E05320 active falling piece with subtle OLED bloom
      ctx.save();
      ctx.shadowColor = 'rgba(224, 83, 32, 0.55)';
      ctx.shadowBlur = 7;
      for (const [cx, cy] of cells) {
        const gx = this.curX + cx;
        const gy = this.curY + cy;
        if (gy < 0 || gy >= ROWS) continue;
        const px = ox + gx * cell + 1;
        const py = oy + gy * cell + 1;
        const sz = cell - 2;
        ctx.fillStyle = '#E05320';
        fillRoundedRect(ctx, px, py, sz, sz, blockRadius);
      }
      ctx.restore();

      // Crisp un-shadowed specular edges on active piece
      for (const [cx, cy] of cells) {
        const gx = this.curX + cx;
        const gy = this.curY + cy;
        if (gy < 0 || gy >= ROWS) continue;
        const px = ox + gx * cell + 1;
        const py = oy + gy * cell + 1;
        const sz = cell - 2;
        if (sz >= 6) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
          ctx.fillRect(px + 1, py + 1, sz - 2, 1);
          ctx.fillRect(px + 1, py + 1, 1, sz - 2);
        }
      }
    }

    // Bold Style A Vertical Right HUD Column
    const sx = ox + boardW + gap;
    const monoFont = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';

    // Oversized SCORE (Style A dimmed-leading-zeros readout)
    let ty = oy;
    ctx.fillStyle = '#6D7684';
    ctx.font = `600 7.5px ${monoFont}`;
    ctx.textBaseline = 'top';
    ctx.fillText('SCORE', sx, ty);
    ty += 10;

    drawDimmedZeroNumber(
      ctx,
      sx,
      ty,
      this.score,
      6,
      `700 17px ${monoFont}`,
      '#FFFFFF',
      '#464E5C'
    );
    ty += 22;

    // Hairline divider
    ctx.fillStyle = '#1E222B';
    ctx.fillRect(sx, ty, sideW, 1);
    ty += 7;

    // NEXT preview box
    ctx.fillStyle = '#6D7684';
    ctx.font = `600 7.5px ${monoFont}`;
    ctx.fillText('NEXT', sx, ty);
    ty += 10;

    const nextCell = Math.max(6, Math.min(9, cell - 1));
    const nextBoxW = sideW;
    const nextBoxH = nextCell * 3 + 10;
    ctx.fillStyle = '#050608';
    ctx.fillRect(sx, ty, nextBoxW, nextBoxH);
    ctx.strokeStyle = '#1E222B';
    ctx.lineWidth = 1;
    ctx.strokeRect(sx + 0.5, ty + 0.5, nextBoxW - 1, nextBoxH - 1);

    const nextCells = this.getCells(this.nextKind, 0);
    let minX = 4;
    let maxX = 0;
    let minY = 4;
    let maxY = 0;
    for (const [cx, cy] of nextCells) {
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;
    }
    const pieceW = (maxX - minX + 1) * nextCell;
    const pieceH = (maxY - minY + 1) * nextCell;
    const npx0 = sx + Math.floor((nextBoxW - pieceW) * 0.5) - minX * nextCell;
    const npy0 = ty + Math.floor((nextBoxH - pieceH) * 0.5) - minY * nextCell;
    for (const [cx, cy] of nextCells) {
      const px = npx0 + cx * nextCell + 1;
      const py = npy0 + cy * nextCell + 1;
      const sz = nextCell - 2;
      ctx.fillStyle = '#E05320';
      fillRoundedRect(ctx, px, py, sz, sz, 1);
      if (sz >= 5) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
        ctx.fillRect(px + 1, py + 1, sz - 2, 1);
      }
    }
    ty += nextBoxH + 10;

    // LINES & LVL side-by-side
    const col2X = sx + Math.floor(sideW * 0.56);
    ctx.fillStyle = '#6D7684';
    ctx.font = `600 7.5px ${monoFont}`;
    ctx.fillText('LINES', sx, ty);
    ctx.fillText('LVL', col2X, ty);
    ty += 10;

    drawDimmedZeroNumber(ctx, sx, ty, this.lines, 3, `700 13px ${monoFont}`, '#F3F5F8', '#464E5C');
    drawDimmedZeroNumber(
      ctx,
      col2X,
      ty,
      this.level,
      2,
      `700 13px ${monoFont}`,
      this.level > 1 ? '#E05320' : '#FFFFFF',
      '#464E5C'
    );
    ty += 20;

    // Orange HI readout
    ctx.fillStyle = '#E05320';
    ctx.font = `600 7.5px ${monoFont}`;
    ctx.fillText('HI', sx, ty);
    ty += 10;
    drawDimmedZeroNumber(
      ctx,
      sx,
      ty,
      this.hiScore,
      6,
      `700 13px ${monoFont}`,
      '#E05320',
      'rgba(224, 83, 32, 0.36)'
    );
  }
}
