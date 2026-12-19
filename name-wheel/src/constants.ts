// ─── Constants ──────────────────────────────────────────────────────────────
// Single source of truth for all numeric limits and defaults.
// See DATA_MODEL §1

/** Hard cap on number of entries. Import/paste truncates with warning. */
export const MAX_ENTRIES = 10_000;

/** Show info note above this count. */
export const RECOMMENDED_MAX_ENTRIES = 1_000;

/** Maximum grapheme count for an entry name. */
export const NAME_MAX_LEN = 100;

/** Minimum allowed weight (above 0). */
export const WEIGHT_MIN = 0.01;

/** Maximum allowed weight. */
export const WEIGHT_MAX = 1000;

/**
 * Integer scaling factor. unit = round(weight × WEIGHT_SCALE).
 * Guarantees total weight units ≤ 10^9 < 2^32.
 */
export const WEIGHT_SCALE = 100;

/** Default weight for new entries. */
export const DEFAULT_WEIGHT = 1;

/** Maximum history items kept (FIFO). */
export const HISTORY_MAX = 500;

/** Debounce delay for localStorage writes (ms). */
export const PERSIST_DEBOUNCE_MS = 400;

/** Default spin duration in milliseconds. */
export const DURATION_MS_DEFAULT = 6_000;

/** Minimum allowed spin duration. */
export const DURATION_MS_MIN = 3_000;

/** Maximum allowed spin duration. */
export const DURATION_MS_MAX = 10_000;

/** Maximum allowed CSV file size in bytes. */
export const CSV_MAX_BYTES = 1_000_000;

/** localStorage schema version. Increment on breaking schema changes. */
export const STORAGE_VERSION = 1;

/** localStorage key prefix. */
export const STORAGE_PREFIX = `namewheel:v${STORAGE_VERSION}`;

// ─── Geometry Constants ──────────────────────────────────────────────────────

/** Two pi — full rotation. */
export const TAU = 2 * Math.PI;

/** Default pointer angle (P = 0 = top / 12 o'clock). */
export const DEFAULT_POINTER_ANGLE = 0;

// ─── Rendering Tier Thresholds ───────────────────────────────────────────────
// See WHEEL_ENGINE §7

export const TIER_CONFIG = {
  /** A – Rich: n ≤ this value. */
  A_MAX: 30,
  /** B – Moderate: n ≤ this value. */
  B_MAX: 80,
  /** C – Performance: n ≤ this value. */
  C_MAX: 150,
  /** D – Degraded: n > C_MAX. */
} as const;

// ─── Landing Jitter Margins ───────────────────────────────────────────────────
// See WHEEL_ENGINE §3.1 — fraction of slice width kept clear on each side.

export const JITTER_MARGINS = {
  /** n 1–80: random in middle 80%. */
  SMALL: 0.10,
  /** n 81–150: middle 50%. */
  MEDIUM: 0.25,
  /** n 151–360: middle 20%. */
  LARGE: 0.40,
  /** n > 360: exactly centre. */
  EXACT_CENTRE: 0.50,
} as const;

// ─── Animation ────────────────────────────────────────────────────────────────
// See ANIMATION §3

/** Minimum full extra rotations K. */
export const K_MIN = 2;

/** Maximum full extra rotations K. */
export const K_MAX = 8;

/** Safety valve for rejection sampling loop. */
export const REJECTION_SAMPLE_LIMIT = 1000;

// ─── Performance ─────────────────────────────────────────────────────────────

/** Maximum canvas backing-store pixels (~4M ≈ 2048²). */
export const MAX_CANVAS_PIXELS = 4_194_304;

/** Minimum wheel CSS diameter (px). */
export const WHEEL_MIN_SIZE = 240;

/** Maximum wheel CSS diameter (px). */
export const WHEEL_MAX_SIZE = 960;

/** Debounce for wheel rebuild after resize/edit (ms). */
export const REBUILD_DEBOUNCE_MS = 150;

/** Minimum font size for labels (px). */
export const LABEL_FONT_MIN_PX = 7;

/** Maximum font size for labels as a fraction of (R/300). */
export const LABEL_FONT_MAX_SCALE = 28;

/** Tick audio rate limit: minimum ms between tick sounds. */
export const TICK_RATE_LIMIT_MS = 25;

/** Maximum confetti particles. */
export const CONFETTI_MAX_PARTICLES = 80;

/** Confetti max duration (ms). */
export const CONFETTI_DURATION_MS = 1500;

// ─── Undo ─────────────────────────────────────────────────────────────────────

/** How long Undo toast stays before auto-dismiss (ms). */
export const UNDO_TOAST_MS = 8_000;

/** How long regular toasts stay (ms). */
export const TOAST_MS = 5_000;
