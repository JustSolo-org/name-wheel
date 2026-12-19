/**
 * id.ts — Unique identifier generation.
 *
 * INVARIANT I7: No Math.random() in this file.
 *
 * Uses crypto.randomUUID when available; falls back to building a UUID v4
 * from crypto.getRandomValues for older environments.
 */

// ─── generateId ───────────────────────────────────────────────────────────────

/**
 * Generates a cryptographically random UUID string.
 *
 * Strategy (in priority order):
 *  1. `crypto.randomUUID()` — available in all modern browsers and Node ≥ 19.
 *  2. Build a UUID v4 from `crypto.getRandomValues` — 16 random bytes,
 *     with bits 12–15 of byte 6 set to 0100 (version 4) and bits 6–7 of byte
 *     8 set to 10 (variant 1), formatted as the standard 8-4-4-4-12 hex string.
 *
 * @throws Error if neither crypto API is available.
 */
export function generateId(): string {
  // Fast path: native randomUUID
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }

  // Fallback: build UUID v4 from getRandomValues
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);

    // Set version bits (4) — byte 6: 0100xxxx
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    // Set variant bits (RFC 4122) — byte 8: 10xxxxxx
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;

    // Format as xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return (
      hex.slice(0, 8) +
      '-' +
      hex.slice(8, 12) +
      '-' +
      hex.slice(12, 16) +
      '-' +
      hex.slice(16, 20) +
      '-' +
      hex.slice(20)
    );
  }

  throw new Error(
    'generateId: crypto API (randomUUID / getRandomValues) is not available in this environment.'
  );
}
