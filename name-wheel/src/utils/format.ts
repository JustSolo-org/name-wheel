/**
 * format.ts — Display-formatting helpers.
 *
 * Pure functions — no DOM, no React, no store imports.
 */

// ─── formatDate ───────────────────────────────────────────────────────────────

/**
 * Formats a Unix epoch millisecond timestamp into a locale-aware date/time
 * string using `Intl.DateTimeFormat`.
 *
 * Uses the user's default locale and a medium date + short time style.
 *
 * @param timestamp - Epoch milliseconds (UTC).
 * @returns Formatted string, e.g. "Oct 4, 2026, 4:30 PM".
 */
export function formatDate(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(timestamp));
}

// ─── formatSpinNumber ─────────────────────────────────────────────────────────

/**
 * Formats a spin counter as a spin number string.
 *
 * @param n - The spin number.
 * @returns Formatted string, e.g. "#12".
 */
export function formatSpinNumber(n: number): string {
  return `#${n}`;
}
