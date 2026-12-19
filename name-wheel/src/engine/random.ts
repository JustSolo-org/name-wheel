/**
 * random.ts — Cryptographically secure random number generation.
 *
 * See RANDOMIZATION.md for the full specification.
 *
 * INVARIANT I7: No Math.random() anywhere in this file.
 * Enforced by ESLint rule (no-restricted-properties on Math.random).
 *
 * HOT PATH NOTE: The buffered source is designed for the fairness tool
 * (100k+ draws). For the spinner itself, direct calls are fine.
 */

import { REJECTION_SAMPLE_LIMIT } from '../constants';
import { RandomUnavailableError } from '../types';

// ─── RandomSource interface ──────────────────────────────────────────────────
// See RANDOMIZATION §3

/**
 * Abstraction over a source of uniform uint32 values.
 * Production: createSecureSource().
 * Tests: scripted sources (deterministic, injectable).
 */
export interface RandomSource {
  /** Returns a uniform integer in [0, 2^32 − 1]. */
  nextUint32(): number;
}

// ─── Buffered Secure Source ───────────────────────────────────────────────────
// See RANDOMIZATION §3 (Buffered secure source)

const BUFFER_SIZE = 1024; // 4 KB; within the getRandomValues API limit (65536 bytes)

/**
 * Creates a buffered, secure random source backed by crypto.getRandomValues.
 * Throws RandomUnavailableError if Web Crypto is unavailable.
 *
 * Buffer of 1024 uint32s is refilled with a single API call when exhausted.
 * This is efficient for bulk use (fairness tool: 100k+ draws).
 *
 * @throws RandomUnavailableError if crypto.getRandomValues is unavailable
 */
export function createSecureSource(): RandomSource {
  // Feature detect — no fallback; fail fast and hard.
  if (typeof globalThis.crypto?.getRandomValues !== 'function') {
    throw new RandomUnavailableError();
  }

  const buf = new Uint32Array(BUFFER_SIZE);
  let cursor = BUFFER_SIZE; // start exhausted so first call refills

  function refill(): void {
    globalThis.crypto.getRandomValues(buf);
    cursor = 0;
  }

  return {
    nextUint32(): number {
      if (cursor >= BUFFER_SIZE) refill();
      // buf[cursor] is always defined here because cursor < BUFFER_SIZE
      const value = buf[cursor];
      if (value === undefined) {
        // Should never happen, but TypeScript needs this branch
        throw new Error('Buffer read out of bounds');
      }
      cursor++;
      return value;
    },
  };
}

// Shared singleton for production use. Lazily initialised.
let _sharedSource: RandomSource | null = null;

/**
 * Returns the shared production secure source.
 * Creates it on first call. Throws RandomUnavailableError if unavailable.
 */
export function getSharedSource(): RandomSource {
  if (_sharedSource === null) {
    _sharedSource = createSecureSource();
  }
  return _sharedSource;
}

/**
 * Returns true if crypto.getRandomValues is available.
 * Used by the UI to disable the spin button.
 */
export function isCryptoAvailable(): boolean {
  return typeof globalThis.crypto?.getRandomValues === 'function';
}

// ─── Secure float [0, 1) ─────────────────────────────────────────────────────
// See RANDOMIZATION §4 — 53-bit double mantissa method

/**
 * Returns a uniform float in [0, 1) using 53 bits of entropy.
 * Never returns exactly 1.0.
 *
 * Uses for: visual parameters (landing jitter), extra rotations variety.
 * NOT used for: winner selection (which uses integer arithmetic).
 *
 * @see RANDOMIZATION §4
 */
export function secureFloat(rng: RandomSource = getSharedSource()): number {
  // top 27 bits
  const hi = rng.nextUint32() >>> 5;
  // top 26 bits
  const lo = rng.nextUint32() >>> 6;
  // Combine: exactly representable, uniform on k/2^53, never 1.0
  // 2^26 = 67108864, 2^53 = 9007199254740992
  return (hi * 67_108_864 + lo) / 9_007_199_254_740_992;
}

// ─── Secure integer [0, n) ───────────────────────────────────────────────────
// See RANDOMIZATION §6 — rejection sampling

/**
 * Returns a uniform integer in [0, n) with zero modulo bias.
 *
 * Uses rejection sampling: draw a uint32; reject if ≥ largest multiple of n
 * that fits in 2^32. Each accepted value maps exactly to one outcome in [0,n).
 *
 * Expected draws < 2 in all practical cases.
 * Safety valve: throws RangeError after REJECTION_SAMPLE_LIMIT iterations.
 *
 * @param n - Integer in [1, 2^32]. n=1 always returns 0.
 * @param rng - Random source (injectable for testing).
 * @throws RangeError if n < 1, n > 2^32, or n is not a safe integer.
 * @throws Error if safety valve exceeded (indicates broken RNG).
 *
 * @see RANDOMIZATION §6
 */
export function secureInt(n: number, rng: RandomSource = getSharedSource()): number {
  // Validate n
  if (!Number.isSafeInteger(n) || n < 1 || n > 4_294_967_296) {
    throw new RangeError(`secureInt: n must be a safe integer in [1, 2^32], got ${n}`);
  }

  // Trivial case: only one outcome
  if (n === 1) return 0;

  // n = 2^32: any uint32 is valid (no rejection needed)
  if (n === 4_294_967_296) {
    return rng.nextUint32();
  }

  // Largest multiple of n that fits in [0, 2^32)
  // floor(2^32 / n) * n — computed in exact double arithmetic (2^32 fits in a double)
  const limit = Math.floor(4_294_967_296 / n) * n;

  for (let i = 0; i < REJECTION_SAMPLE_LIMIT; i++) {
    const x = rng.nextUint32();
    if (x < limit) {
      return x % n;
    }
    // x >= limit → reject and redraw
  }

  throw new Error(
    `secureInt: rejection sampling exceeded ${REJECTION_SAMPLE_LIMIT} iterations. ` +
    'This indicates a broken or adversarial random source.'
  );
}

// ─── Scripted Test Source ────────────────────────────────────────────────────

/**
 * Creates a deterministic RandomSource from a fixed sequence of uint32s.
 * For use in tests only — never in production.
 *
 * After the queue is exhausted, throws an error so tests don't silently consume
 * more randomness than expected.
 */
export function createScriptedSource(values: number[]): RandomSource {
  const queue = [...values];
  let callIndex = 0;
  return {
    nextUint32(): number {
      if (queue.length === 0) {
        throw new Error(
          `Scripted RandomSource exhausted after ${callIndex} calls. Provide more values.`
        );
      }
      callIndex++;
      const val = queue.shift()!;
      // Mask to uint32 range to match real source behaviour
      return val >>> 0;
    },
  };
}
