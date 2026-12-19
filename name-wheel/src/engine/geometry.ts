/**
 * geometry.ts — Wheel geometry: slice boundaries, index lookup, coordinate helpers.
 *
 * See WHEEL_ENGINE §1–3.
 *
 * This is pure math only — no DOM, no React, no store imports.
 * Fully testable in Node with zero dependencies.
 *
 * Coordinate convention (WHEEL_ENGINE §1):
 *   - φ (phi) is measured CLOCKWISE from 12 o'clock (top).
 *   - φ = 0 = top, φ = π/2 = right, φ = π = bottom, φ = 3π/2 = left.
 *   - θ (theta) is the wheel's clockwise rotation from its drawn position.
 *   - Under the pointer: φ_under = mod(P − θ, TAU)
 *   - Canvas arc() uses 0 = 3 o'clock, so: canvasAngle = φ − π/2.
 */

import { TAU } from '../constants';
import type { Layout, PoolSnapshot, SliceMode } from '../types';

// ─── Module-level layout version counter ─────────────────────────────────────

let _layoutVersionCounter = 0;

/** Returns a new monotonically increasing layout version number. */
function nextLayoutVersion(): number {
  return ++_layoutVersionCounter;
}

// ─── mod helper ──────────────────────────────────────────────────────────────

/**
 * Modulo that always returns a value in [0, m).
 * JavaScript's % operator can return negative values for negative operands.
 *
 * @see WHEEL_ENGINE §1
 */
export function mod(x: number, m: number): number {
  return ((x % m) + m) % m;
}

// ─── buildLayout ─────────────────────────────────────────────────────────────

/**
 * Builds the immutable Layout (slice boundaries) from a pool snapshot.
 *
 * @param pool - Pool snapshot with unit weights.
 * @param sliceMode - Equal slices or proportional to weight.
 * @param pointerAngle - Pointer angle P (radians, clockwise from 12 o'clock). Default 0.
 * @returns Immutable Layout with version incremented.
 *
 * @see WHEEL_ENGINE §2
 */
export function buildLayout(
  pool: PoolSnapshot,
  sliceMode: SliceMode,
  pointerAngle = 0
): Layout {
  const n = pool.entryIds.length;
  const boundaries = new Float64Array(n + 1);
  boundaries[0] = 0;

  if (sliceMode === 'equal') {
    const width = TAU / n;
    for (let i = 0; i < n; i++) {
      // Compute from cumulative to avoid float accumulation error
      boundaries[i + 1] = (i + 1) * width;
    }
  } else {
    // Proportional mode: use cumulative integer units to avoid float drift.
    // boundaries[i] = TAU × cumUnits[i] / totalUnits
    const total = pool.total;
    let cumUnits = 0;
    for (let i = 0; i < n; i++) {
      const w = pool.unitWeights[i];
      if (w === undefined) throw new Error(`unitWeights[${i}] is undefined`);
      cumUnits += w;
      boundaries[i + 1] = (TAU * cumUnits) / total;
    }
  }

  // Force last boundary to exactly TAU to eliminate accumulated floating-point error.
  boundaries[n] = TAU;

  return {
    version: nextLayoutVersion(),
    n,
    boundaries,
    sliceMode,
    pointerAngle,
    entryIds: [...pool.entryIds],
    entryNames: [], // filled by caller (renderer) from store
    unitWeights: new Uint32Array(pool.unitWeights),
  };
}

// ─── Derived slice geometry ───────────────────────────────────────────────────

/** Returns the start angle (radians) of slice i. */
export function sliceStart(layout: Layout, i: number): number {
  return layout.boundaries[i] ?? 0;
}

/** Returns the end angle (radians) of slice i. */
export function sliceEnd(layout: Layout, i: number): number {
  return layout.boundaries[i + 1] ?? TAU;
}

/** Returns the centre angle (radians) of slice i. */
export function sliceCenter(layout: Layout, i: number): number {
  return ((layout.boundaries[i] ?? 0) + (layout.boundaries[i + 1] ?? TAU)) / 2;
}

/** Returns the arc width (radians) of slice i. */
export function sliceWidth(layout: Layout, i: number): number {
  return (layout.boundaries[i + 1] ?? TAU) - (layout.boundaries[i] ?? 0);
}

// ─── indexAtAngle ─────────────────────────────────────────────────────────────

/**
 * Returns the slice index for a given local angle φ (radians, in [0, TAU)).
 *
 * Uses binary search: finds the largest i such that boundaries[i] ≤ φ.
 * Clamps to [0, n-1].
 *
 * @see WHEEL_ENGINE §2 (Slice index lookup)
 */
export function indexAtAngle(phi: number, layout: Layout): number {
  const { boundaries, n } = layout;
  // Clamp phi to [0, TAU) — callers should have already done this
  const phiNorm = mod(phi, TAU);

  let lo = 0;
  let hi = n - 1;

  // Binary search: find last i with boundaries[i] <= phiNorm
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if ((boundaries[mid] ?? 0) <= phiNorm) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  return lo;
}

/**
 * Incremental step-index for the animation loop.
 * O(1) amortised — usually 0 or 1 steps per frame.
 *
 * Returns the current slice index under the pointer given:
 *   - prevIndex: index at previous frame
 *   - phi: current φ = mod(P − θ, TAU)
 *
 * During a spin, φ DECREASES (θ increases clockwise).
 * When φ passes near 0, it wraps from near-0 to near-TAU.
 *
 * HOT PATH: no allocations.
 */
export function stepIndex(
  prevIndex: number,
  phi: number,
  layout: Layout,
  maxSteps = 16
): number {
  const { boundaries, n, sliceMode } = layout;
  const phiNorm = mod(phi, TAU);

  // O(1) fast path for equal slices, reconciled against boundaries[] so it matches indexAtAngle() bit-for-bit
  if (sliceMode === 'equal') {
    let idx = Math.floor((phiNorm * n) / TAU);
    if (idx < 0) idx = 0;
    else if (idx >= n) idx = n - 1;
    if (idx > 0 && phiNorm < (boundaries[idx] ?? 0)) return idx - 1;
    if (idx < n - 1 && phiNorm >= (boundaries[idx + 1] ?? TAU)) return idx + 1;
    return idx;
  }

  let idx = prevIndex;

  // Check if current position is still in the same slice
  const curStart = boundaries[idx] ?? 0;
  const curEnd = boundaries[idx + 1] ?? TAU;

  if (phiNorm >= curStart && phiNorm < curEnd) {
    return idx; // still in same slice
  }

  // φ decreases during spin → look at lower indices (or wrap)
  // Try stepping down first, then up if needed
  for (let step = 0; step < maxSteps; step++) {
    if (phiNorm >= (boundaries[idx] ?? 0) && phiNorm < (boundaries[idx + 1] ?? TAU)) {
      return idx;
    }
    // Decide direction: if phiNorm < current start, go down; else go up
    if (phiNorm < (boundaries[idx] ?? 0)) {
      idx = idx > 0 ? idx - 1 : n - 1; // wrap down
    } else {
      idx = idx < n - 1 ? idx + 1 : 0; // wrap up
    }
  }

  // Safety fallback to binary search if incremental steps weren't enough
  return indexAtAngle(phiNorm, layout);
}

// ─── φ under pointer ─────────────────────────────────────────────────────────

/**
 * Computes the wheel-local angle (φ) currently under the pointer.
 *
 * @param theta - Current wheel rotation (radians, clockwise).
 * @param P - Pointer angle (radians, clockwise from 12 o'clock). Default 0.
 * @returns φ in [0, TAU).
 *
 * @see WHEEL_ENGINE §1: φ_under_pointer = mod(P − θ, TAU)
 */
export function phiUnderPointer(theta: number, P = 0): number {
  return mod(P - theta, TAU);
}

// ─── Hit test (click/hover on canvas) ─────────────────────────────────────────

/**
 * Converts a pointer position (CSS pixels relative to wheel centre) to a
 * local angle φ and slice index.
 *
 * Returns null if the point is outside the wheel radius or inside the hub.
 *
 * @param dx - X offset from wheel centre (CSS px).
 * @param dy - Y offset from wheel centre (CSS px).
 * @param theta - Current wheel rotation (radians).
 * @param radius - Wheel radius in CSS px.
 * @param hubRadius - Hub radius in CSS px.
 * @param layout - Current layout.
 * @returns Slice index or null.
 *
 * @see WHEEL_ENGINE §9
 */
export function hitTest(
  dx: number,
  dy: number,
  theta: number,
  radius: number,
  hubRadius: number,
  layout: Layout
): number | null {
  const dist = Math.hypot(dx, dy);
  if (dist > radius || dist < hubRadius) return null;

  // φ = mod(atan2(dx, -dy) - θ, TAU) — clockwise from 12 o'clock
  // Note: atan2(dx, -dy) measures CW from top (y-up in math → y-down on screen)
  const phi = mod(Math.atan2(dx, -dy) - theta, TAU);
  return indexAtAngle(phi, layout);
}

// ─── Verification helpers (dev + test) ───────────────────────────────────────

/**
 * Asserts invariant I4: the winner is under the pointer at θ_final.
 *
 * @see ARCHITECTURE §8 invariant I4
 */
export function assertWinnerUnderPointer(
  thetaFinal: number,
  winnerIndex: number,
  pointerAngle: number,
  layout: Layout,
  context = 'verification'
): void {
  const phi = phiUnderPointer(thetaFinal, pointerAngle);
  const actualIndex = indexAtAngle(phi, layout);
  if (actualIndex !== winnerIndex) {
    throw new Error(
      `[${context}] Invariant I4 violated: ` +
      `pointer is at slice ${actualIndex} but expected winner slice ${winnerIndex}. ` +
      `θ_final=${thetaFinal.toFixed(6)}, P=${pointerAngle.toFixed(6)}, φ=${phi.toFixed(6)}`
    );
  }
}
