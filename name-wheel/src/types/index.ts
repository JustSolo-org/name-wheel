// ─── Types / Entities ────────────────────────────────────────────────────────
// See DATA_MODEL §2 and ARCHITECTURE §1
// Pure types only — no imports from React, DOM, store, engine.

// ─── Entry ───────────────────────────────────────────────────────────────────

export interface Entry {
  /** Unique, stable, opaque id (crypto.randomUUID or getRandomValues fallback). Never reused. */
  id: string;
  /** Normalised display name (see normaliseName). */
  name: string;
  /**
   * Weight in range [0.01, 1000] (2 decimal places); 0 = excluded from pool.
   * @see DATA_MODEL §8 Weight rules
   */
  weight: number;
  /** Whether this entry is eligible to appear on the wheel. Default true. */
  enabled: boolean;
}

// ─── Settings ────────────────────────────────────────────────────────────────

export type Theme = 'light' | 'dark' | 'system';
export type MotionPreference = 'system' | 'reduce' | 'full';
export type SliceMode = 'equal' | 'proportional';
export type AfterSpin = 'keep' | 'no-repeat' | 'remove';
export type LabelMode = 'auto' | 'names' | 'initials' | 'none';
export type PointerSide = 'top' | 'right' | 'left' | 'bottom';
export type EasingId = 'quart' | 'quint' | 'friction';

export interface Settings {
  theme: Theme;
  soundEnabled: boolean;
  volume: number; // 0..1
  tickSound: boolean;
  winnerSound: boolean;
  confetti: boolean;
  motion: MotionPreference;
  durationMs: number;
  sliceMode: SliceMode;
  afterSpin: AfterSpin;
  labelMode: LabelMode;
  showWeights: boolean;
  pointerSide: PointerSide;
  centerImage?: string | null;
  centerImageSize?: number;
  pageTitle?: string;
  /** Debug only — easing selection. */
  easing: EasingId;
}

// ─── History ─────────────────────────────────────────────────────────────────

export interface HistoryItem {
  id: string;
  /** Monotonic spin number, never reused, persists across clears. */
  spinNumber: number;
  /** entryId may no longer exist (entry was deleted). */
  entryId: string;
  /** Snapshot of name at time of win. */
  name: string;
  /** Epoch milliseconds (UTC). Display with Intl.DateTimeFormat. */
  timestamp: number;
}

// ─── Pool ────────────────────────────────────────────────────────────────────

export interface PoolState {
  /** Ids that already won in the current no-repeat round. */
  usedIds: string[];
  /** Total spins ever (next spinNumber = counter + 1). */
  spinCounter: number;
  /** Increments on pool reset. Display as "Round 2". */
  round: number;
}

// ─── Persistence ─────────────────────────────────────────────────────────────

export interface PersistedState {
  version: 1;
  entries: Entry[];
  settings: Settings;
  history: HistoryItem[];
  pool: PoolState;
}

// ─── Pool Snapshot (derived, never persisted) ────────────────────────────────

/**
 * Immutable snapshot of eligible entries passed to selectWinner.
 * @see RANDOMIZATION §7.1
 */
export interface PoolSnapshot {
  /** Length n, order == wheel order (pool order = entry order within eligible entries). */
  entryIds: string[];
  /** Integer weight units (weight × 100, rounded). Each ≥ 1. */
  unitWeights: Uint32Array;
  /** Inclusive prefix sums; cumulative[n-1] = total. */
  cumulative: Float64Array;
  /** Sum of all unit weights. ≤ 2^32 − 1 validated. */
  total: number;
  /** True if all weights are equal (fast path). */
  allEqual: boolean;
}

// ─── Geometry / Layout ───────────────────────────────────────────────────────

/**
 * Derived geometry for the current pool. Immutable after creation.
 * @see WHEEL_ENGINE §2
 */
export interface Layout {
  /** Monotonically increasing version counter. Increment on every rebuild. */
  version: number;
  /** Number of slices = pool size. */
  n: number;
  /**
   * Slice boundaries in radians [0, TAU]. Length = n + 1.
   * boundaries[0] = 0, boundaries[n] = TAU.
   * Stored as Float64Array for performance.
   */
  boundaries: Float64Array;
  /** Slice mode used for this layout. */
  sliceMode: SliceMode;
  /** Pointer angle P (radians, clockwise from 12 o'clock). */
  pointerAngle: number;
  /** Entry ids in wheel order (same as pool order). */
  entryIds: string[];
  /** Entry names snapshot. */
  entryNames: string[];
  /** Integer unit weights. */
  unitWeights: Uint32Array;
}

// ─── Spin Plan ───────────────────────────────────────────────────────────────

/**
 * Immutable description of one spin.
 * Created by planSpin before any animation. Never mutated.
 * @see WHEEL_ENGINE §3, ANIMATION §2
 */
export interface SpinPlan {
  /** Unique spin id. */
  spinId: string;
  /** Layout version at plan time (must match engine at play time). */
  layoutVersion: number;
  /** Index of the winner in the pool/layout. */
  winnerIndex: number;
  /** Stable entry id of the winner. */
  winnerEntryId: string;
  /** Pointer angle P (radians) used for planning. */
  pointerAngle: number;
  /** Target φ inside the winner's slice (radians). */
  phiTarget: number;
  /** Rotation at start of spin (radians). */
  theta0: number;
  /** Number of full extra rotations K ≥ 2. */
  rotations: number;
  /** Total clockwise travel Δ (radians). Always ≥ K × TAU. */
  totalDelta: number;
  /** Final rotation θ_final = theta0 + totalDelta (radians). */
  thetaFinal: number;
  /** Planned spin duration (ms). */
  durationMs: number;
  /** Easing function id. */
  easingId: EasingId;
  /** True if reduced motion plan (K=0, short duration). */
  reducedMotion: boolean;
}

// ─── Animation Phase ─────────────────────────────────────────────────────────

export type AnimationPhase = 'idle' | 'spinning' | 'landed';

/** Overall UI phase — used by stores to lock/unlock panels. */
export type SpinUiPhase = 'idle' | 'spinning' | 'finished';

// ─── Rendering Tier ──────────────────────────────────────────────────────────

export type RenderingTier = 'A' | 'B' | 'C' | 'D';

// ─── Cache Key ───────────────────────────────────────────────────────────────

/** Key fields that invalidate the wheel bitmap cache. */
export interface CacheKey {
  layoutVersion: number;
  cssSize: number;
  dpr: number;
  themeId: string;
  tier: RenderingTier;
  labelMode: LabelMode;
  sliceMode: SliceMode;
}

// ─── Error Types ─────────────────────────────────────────────────────────────

export class RandomUnavailableError extends Error {
  constructor() {
    super('crypto.getRandomValues is not available in this browser. Winner selection is disabled.');
    this.name = 'RandomUnavailableError';
  }
}

export class NoEligibleEntriesError extends Error {
  constructor() {
    super('No eligible entries to select from. Add entries or reset the pool.');
    this.name = 'NoEligibleEntriesError';
  }
}

export class InvalidWeightError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'InvalidWeightError';
  }
}

// ─── Import / CSV ────────────────────────────────────────────────────────────

export interface CsvRow {
  name: string;
  weight: number;
  line: number;
}

export interface CsvError {
  line: number;
  message: string;
}

export interface CsvWarning {
  line: number;
  message: string;
}

export interface CsvParseResult {
  rows: CsvRow[];
  errors: CsvError[];
  warnings: CsvWarning[];
}

export interface AddManyResult {
  added: number;
  skippedEmpty: number;
  truncated: number;
  warnings: string[];
}

// ─── Wheel Engine Events ─────────────────────────────────────────────────────

export type WheelEngineEventType =
  | 'phase'
  | 'tick'
  | 'pointerIndex'
  | 'landed'
  | 'cancelled';

export interface TickEvent {
  crossings: number;
  /** Angular velocity in rad/s at the time of the tick. */
  speed: number;
  /** Current slice index under the pointer. */
  index: number;
}

export interface PhaseEvent {
  phase: AnimationPhase;
}

export interface LandedEvent {
  plan: SpinPlan;
}

// ─── Toast ───────────────────────────────────────────────────────────────────

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

export interface Toast {
  id: string;
  message: string;
  variant: ToastVariant;
  /** If set, shows an Undo button and calls this on click. */
  onUndo?: () => void;
  durationMs: number;
}
