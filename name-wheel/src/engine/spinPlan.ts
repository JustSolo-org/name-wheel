/**
 * spinPlan.ts — Plans a spin: computes target angle, rotations, duration.
 *
 * See WHEEL_ENGINE §3, ANIMATION §3-4.
 *
 * Pure function: no DOM, no React, no side effects.
 * Invariants I3, I4 are verified here (dev assertion) and at landing.
 */

/// <reference types="vite/client" />
import {
  TAU,
  JITTER_MARGINS,
  K_MIN,
  K_MAX,
  TIER_CONFIG,
} from '../constants';
import type { Layout, SpinPlan, Settings, EasingId } from '../types';
import { mod } from './geometry';
import { secureFloat, secureInt, type RandomSource, getSharedSource } from './random';
import { assertWinnerUnderPointer } from './geometry';

// ─── Jitter margin by pool size ───────────────────────────────────────────────

/**
 * Returns the landing margin fraction for a given pool size n.
 * The wheel lands at φ_t in [start + margin×width, end − margin×width].
 *
 * @see WHEEL_ENGINE §3.1
 */
function jitterMargin(n: number): number {
  if (n <= TIER_CONFIG.B_MAX) return JITTER_MARGINS.SMALL;       // 1–80
  if (n <= TIER_CONFIG.C_MAX) return JITTER_MARGINS.MEDIUM;      // 81–150
  if (n <= 360) return JITTER_MARGINS.LARGE;                      // 151–360
  return JITTER_MARGINS.EXACT_CENTRE;                              // > 360
}

// ─── Rotation count K ────────────────────────────────────────────────────────

/**
 * Computes the number of extra full rotations K.
 * K = clamp(floor(durationSeconds × 0.8), K_MIN, K_MAX) + secureInt(2)
 *
 * @see ANIMATION §3
 */
function computeRotations(durationMs: number, rng: RandomSource): number {
  const durationSecs = durationMs / 1000;
  const base = Math.max(K_MIN, Math.min(K_MAX, Math.floor(durationSecs * 0.8)));
  // Optional variety: add 0 or 1 extra rotation
  const variety = secureInt(2, rng);
  return Math.min(base + variety, K_MAX + 1);
}

// ─── planSpin ────────────────────────────────────────────────────────────────

/**
 * Creates an immutable SpinPlan for a given winner index.
 *
 * Steps (per WHEEL_ENGINE §3.2):
 * 1. Choose a landing point φ_t inside the winner's slice using jitter margin.
 * 2. Compute θ_target_mod = mod(P − φ_t, TAU) — the residue θ_final must have.
 * 3. Compute delta_min = mod(θ_target_mod − mod(θ_0, TAU), TAU) — clockwise distance.
 * 4. Add K full rotations: Δ = K × TAU + delta_min.
 * 5. θ_final = θ_0 + Δ.
 * 6. Assert I4.
 *
 * For reduced motion: K = 0, duration ≈ 700 ms, easeOutCubic.
 *
 * @param layout - Current layout (must match engine.layoutVersion at play).
 * @param winnerIndex - Index in pool/layout.
 * @param theta0 - Current wheel rotation (radians).
 * @param settings - User settings (durationMs, easing, motion).
 * @param reducedMotion - Whether prefers-reduced-motion is active.
 * @param rng - Injectable random source.
 * @returns Immutable SpinPlan.
 *
 * @see WHEEL_ENGINE §3, ANIMATION §3
 */
export function planSpin(
  layout: Layout,
  winnerIndex: number,
  theta0: number,
  settings: Pick<Settings, 'durationMs' | 'easing' | 'motion'>,
  reducedMotion: boolean,
  rng: RandomSource = getSharedSource()
): SpinPlan {
  const { n, boundaries, pointerAngle: P } = layout;

  if (winnerIndex < 0 || winnerIndex >= n) {
    throw new RangeError(
      `planSpin: winnerIndex ${winnerIndex} out of range [0, ${n - 1}]`
    );
  }

  const start = boundaries[winnerIndex] ?? 0;
  const end = boundaries[winnerIndex + 1] ?? TAU;
  const width = end - start;

  // ── Step 1: Landing point inside winner's slice ──────────────────────────
  // φ_t = start + width × (margin + u × (1 − 2 × margin))
  const margin = jitterMargin(n);

  let phiTarget: number;
  if (margin >= 0.5) {
    // Exact centre (n > 360)
    phiTarget = start + width * 0.5;
  } else {
    const u = secureFloat(rng); // visual only — drawn AFTER winner selection
    phiTarget = start + width * (margin + u * (1 - 2 * margin));
  }

  // ── Step 2: θ residue that corresponds to phiTarget under the pointer ────
  // θ_target_mod = mod(P − φ_t, TAU)
  const thetaTargetMod = mod(P - phiTarget, TAU);

  // ── Step 3: Minimum clockwise distance from current θ ────────────────────
  // delta_min = mod(θ_target_mod − mod(θ_0, TAU), TAU)
  const theta0Mod = mod(theta0, TAU);
  const deltaMin = mod(thetaTargetMod - theta0Mod, TAU);

  // ── Step 4: Full spin plan ────────────────────────────────────────────────
  let K: number;
  let durationMs: number;
  let easingId: EasingId;

  if (reducedMotion) {
    K = 0;
    durationMs = 700;
    easingId = 'quart'; // gentle with K=0
  } else {
    K = computeRotations(settings.durationMs, rng);
    durationMs = settings.durationMs;
    easingId = settings.easing;
  }

  const totalDelta = K * TAU + deltaMin;
  const thetaFinal = theta0 + totalDelta;

  // ── Step 6: Assert I4 (dev and test; see WHEEL_ENGINE §3.4) ──────────────
  if (import.meta.env.MODE !== 'production') {
    assertWinnerUnderPointer(thetaFinal, winnerIndex, P, layout, 'planSpin');
  }

  // Generate a unique spinId
  const spinId = generateSpinId();

  return {
    spinId,
    layoutVersion: layout.version,
    winnerIndex,
    winnerEntryId: layout.entryIds[winnerIndex] ?? '',
    pointerAngle: P,
    phiTarget,
    theta0,
    rotations: K,
    totalDelta,
    thetaFinal,
    durationMs,
    easingId,
    reducedMotion,
  };
}

// ─── spinId generator ─────────────────────────────────────────────────────────

function generateSpinId(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback for environments without randomUUID
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}
