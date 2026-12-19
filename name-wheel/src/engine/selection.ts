/**
 * selection.ts — Winner selection and pool building.
 *
 * See RANDOMIZATION §7, DATA_MODEL §3.
 *
 * INVARIANT I1: selectWinner is called exactly once per spin, before play().
 * INVARIANT I7: No Math.random() anywhere in this file.
 *
 * Pure functions only — no DOM, no React, no store imports.
 */

import { WEIGHT_MIN, WEIGHT_MAX, WEIGHT_SCALE } from '../constants';
import {
  NoEligibleEntriesError,
  InvalidWeightError,
  type Entry,
  type PoolSnapshot,
  type PoolState,
  type Settings,
} from '../types';
import { getSharedSource, secureInt, type RandomSource } from './random';

// ─── Weight validation ────────────────────────────────────────────────────────

/**
 * Validates a weight value.
 * Returns the cleaned value or throws InvalidWeightError.
 *
 * @see DATA_MODEL §8 (Weight rules)
 */
export function validateWeight(raw: unknown): number {
  const w = typeof raw === 'number' ? raw : Number(raw);
  if (!isFinite(w) || isNaN(w)) {
    throw new InvalidWeightError(`Weight must be a finite number, got ${String(raw)}`);
  }
  if (w < 0) {
    throw new InvalidWeightError(`Weight must be ≥ 0, got ${w}`);
  }
  if (w > WEIGHT_MAX) {
    throw new InvalidWeightError(`Weight must be ≤ ${WEIGHT_MAX}, got ${w}`);
  }
  if (w > 0 && w < WEIGHT_MIN) {
    throw new InvalidWeightError(`Weight must be 0 or ≥ ${WEIGHT_MIN}, got ${w}`);
  }
  // Round to 2 decimal places
  return Math.round(w * 100) / 100;
}

/**
 * Converts a weight float to integer unit weight.
 * unit = round(weight × WEIGHT_SCALE).
 *
 * Weight 0 → unit 0 (excluded from pool — caller must filter these out).
 */
export function weightToUnit(weight: number): number {
  return Math.round(weight * WEIGHT_SCALE);
}

// ─── buildPool ───────────────────────────────────────────────────────────────

/**
 * Builds a PoolSnapshot from the entries and current pool state.
 *
 * Filters to entries that are: enabled, weight > 0, not in usedIds (if no-repeat mode).
 * Converts weights to integer units and computes cumulative sums.
 *
 * @see RANDOMIZATION §7.1, DATA_MODEL §7
 */
export function buildPool(
  entries: readonly Entry[],
  poolState: Pick<PoolState, 'usedIds'>,
  settings: Pick<Settings, 'afterSpin'>
): PoolSnapshot {
  const usedSet = new Set(
    settings.afterSpin === 'no-repeat' ? poolState.usedIds : []
  );

  // Filter eligible entries
  const eligible = entries.filter(
    (e) => e.enabled && e.weight > 0 && !usedSet.has(e.id)
  );

  const n = eligible.length;
  const entryIds: string[] = new Array(n);
  const unitWeights = new Uint32Array(n);
  const cumulative = new Float64Array(n);

  let cumSum = 0;
  let allUnit = -1;
  let allEqual = true;

  for (let i = 0; i < n; i++) {
    const entry = eligible[i];
    if (!entry) throw new Error(`eligible[${i}] is undefined`);
    const unit = weightToUnit(entry.weight);
    entryIds[i] = entry.id;
    unitWeights[i] = unit;
    cumSum += unit;
    cumulative[i] = cumSum;

    if (allUnit === -1) {
      allUnit = unit;
    } else if (unit !== allUnit) {
      allEqual = false;
    }
  }

  // Validate total fits in uint32
  if (cumSum > 4_294_967_295) {
    throw new InvalidWeightError(
      `Total weight units (${cumSum}) exceed 2^32 − 1. Reduce weights.`
    );
  }

  return {
    entryIds,
    unitWeights,
    cumulative,
    total: cumSum,
    allEqual: n === 0 ? true : allEqual,
  };
}

// ─── selectWinner ─────────────────────────────────────────────────────────────

/**
 * Selects a winner index from the pool using secure integer arithmetic.
 *
 * The ONLY place where randomness is used for the winner path.
 *
 * @param pool - Pool snapshot built from the eligible entries.
 * @param rng - Random source (injectable for tests).
 * @returns Winner index into pool.entryIds.
 * @throws NoEligibleEntriesError if pool is empty.
 *
 * @see RANDOMIZATION §7.2 (Algorithm)
 * @see ARCHITECTURE Invariant I1
 */
export function selectWinner(
  pool: PoolSnapshot,
  rng: RandomSource = getSharedSource()
): number {
  const n = pool.entryIds.length;
  if (n === 0) throw new NoEligibleEntriesError();

  // Fast path for equal weights — simple uniform integer
  if (pool.allEqual) {
    return secureInt(n, rng);
  }

  // Weighted path: draw a uniform integer in [0, total)
  // then binary search the cumulative array.
  const r = secureInt(pool.total, rng);

  // Binary search: first index i such that cumulative[i] > r
  let lo = 0;
  let hi = n - 1;

  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((pool.cumulative[mid] ?? 0) > r) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }

  return lo;
}

// ─── shuffle ─────────────────────────────────────────────────────────────────

/**
 * Performs a Fisher-Yates shuffle on an array in place.
 * Uses secureInt for each swap — no Math.random.
 *
 * Changes display order only; never influences selection distribution.
 *
 * @see RANDOMIZATION §9
 */
export function shuffleInPlace<T>(arr: T[], rng: RandomSource = getSharedSource()): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = secureInt(i + 1, rng);
    // Swap arr[i] and arr[j]
    const tmp = arr[i];
    // We know i and j are valid indices
    arr[i] = arr[j] as T;
    arr[j] = tmp as T;
  }
  return arr;
}

/**
 * Returns a shuffled copy of an array (non-destructive).
 */
export function shuffle<T>(arr: readonly T[], rng: RandomSource = getSharedSource()): T[] {
  return shuffleInPlace([...arr], rng);
}
