/**
 * labelLayout.ts — Label text fitting and density tier computation.
 *
 * See WHEEL_ENGINE §5, §7.
 *
 * Pure functions — no DOM (measureText is injected as a callback).
 * All text measurement happens at build time, never in the animation loop.
 */

import {
  LABEL_FONT_MIN_PX,
  LABEL_FONT_MAX_SCALE,
  TIER_CONFIG,
} from '../constants';
import type { LabelMode, RenderingTier, Layout } from '../types';

// ─── Rendering tier ───────────────────────────────────────────────────────────

/**
 * Returns the rendering tier for a given pool size n.
 *
 * @see WHEEL_ENGINE §7
 */
export function computeTier(n: number): RenderingTier {
  if (n <= TIER_CONFIG.A_MAX) return 'A';
  if (n <= TIER_CONFIG.B_MAX) return 'B';
  if (n <= TIER_CONFIG.C_MAX) return 'C';
  return 'D';
}

// ─── Grapheme splitting ───────────────────────────────────────────────────────

/**
 * Splits a string into grapheme clusters.
 * Uses Intl.Segmenter where available (emoji-safe); falls back to Array.from.
 *
 * @see WHEEL_ENGINE §5.3
 */
export function graphemes(str: string): string[] {
  if (typeof Intl !== 'undefined' && typeof (Intl as unknown as Record<string, unknown>).Segmenter === 'function') {
    const segmenter = new (Intl as unknown as { Segmenter: new (locale?: string, opts?: { granularity?: string }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(segmenter.segment(str), (s) => s.segment);
  }
  return Array.from(str);
}

/**
 * Gets initials from a name: first grapheme of first and last word, max 2.
 *
 * @see WHEEL_ENGINE §5.3
 */
export function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  if (words.length === 1) {
    return graphemes(words[0] ?? '').slice(0, 1).join('');
  }
  const firstG = graphemes(words[0] ?? '').slice(0, 1).join('');
  const lastG = graphemes(words[words.length - 1] ?? '').slice(0, 1).join('');
  return firstG + lastG;
}

// ─── Font fitting ─────────────────────────────────────────────────────────────

/**
 * Computes the fitted font size (px) for a slice.
 *
 * fontPx = clamp(arcAtText × 0.70, minPx, maxPx)
 * where arcAtText = sliceArcWidth × textRadius
 *
 * @see WHEEL_ENGINE §5.2
 */
export function computeFontSize(
  sliceArcWidth: number, // radians
  radius: number,
  padOuter = 12,
  hubRadius = 44
): number {
  const textRadius = Math.max(1, radius - padOuter - hubRadius / 2);
  const arcAtText = sliceArcWidth * textRadius;
  const maxPx = LABEL_FONT_MAX_SCALE * (radius / 300);
  return Math.max(0, Math.min(maxPx, arcAtText * 0.70));
}

// ─── Label mode per slice ─────────────────────────────────────────────────────

export type LabelRenderMode = 'full' | 'initials' | 'none';

/**
 * Determines the effective rendering mode for a slice given font size.
 *
 * @see WHEEL_ENGINE §5.3 (auto mode)
 */
export function effectiveLabelMode(
  fontPx: number,
  setting: LabelMode
): LabelRenderMode {
  if (setting === 'none') return 'none';
  if (setting === 'initials') return fontPx >= 5 ? 'initials' : 'none';
  if (setting === 'names') return 'full';
  // 'auto'
  if (fontPx >= 9) return 'full';
  if (fontPx >= LABEL_FONT_MIN_PX) return 'initials';
  return 'none';
}

// ─── Text truncation ──────────────────────────────────────────────────────────

/**
 * Truncates a string to fit within maxWidth using binary search on grapheme count.
 * Appends '…' if truncated. Measures ≤ ~7 times per label.
 *
 * @param text - Full text to potentially truncate.
 * @param maxWidth - Maximum width in pixels.
 * @param measureWidth - Injected measurement function (from canvas ctx.measureText).
 * @returns Possibly truncated string.
 *
 * @see WHEEL_ENGINE §5.2
 */
export function truncateToFit(
  text: string,
  maxWidth: number,
  measureWidth: (s: string) => number
): string {
  if (measureWidth(text) <= maxWidth) return text;

  const gs = graphemes(text);
  const ellipsis = '…';
  const ellipsisWidth = measureWidth(ellipsis);

  if (ellipsisWidth >= maxWidth) return ellipsis;

  // Binary search on grapheme count
  let lo = 1;
  let hi = gs.length - 1;

  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    const candidate = gs.slice(0, mid).join('') + ellipsis;
    if (measureWidth(candidate) <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  return gs.slice(0, lo).join('') + ellipsis;
}

// ─── Built label info ─────────────────────────────────────────────────────────

export interface LabelInfo {
  /** Text to render (possibly truncated or initials). */
  text: string;
  /** Font size in pixels. */
  fontPx: number;
  /** Render mode. */
  mode: LabelRenderMode;
  /** Distance from centre to render the text end (near rim). */
  textRadius: number;
}

/**
 * Builds label info for all slices at build time.
 * Uses an injected measureWidth function to cache measurements.
 *
 * @param layout - Current layout.
 * @param names - Entry names in layout order.
 * @param labelMode - User setting.
 * @param radius - Wheel radius (CSS px × DPR).
 * @param measureWidth - measureText injected from canvas context.
 * @param padOuter - Outer padding (px).
 * @param hubRadius - Hub radius (px).
 * @returns Array of LabelInfo per slice.
 *
 * @see WHEEL_ENGINE §5.2
 */
export function buildLabels(
  layout: Layout,
  names: readonly string[],
  labelMode: LabelMode,
  radius: number,
  measureWidth: (font: string, text: string) => number,
  padOuter = 12,
  hubRadius = 44
): LabelInfo[] {
  const { n } = layout;
  const textRadius = Math.max(1, radius - padOuter - hubRadius / 2);
  const maxTextLen = Math.max(1, radius - padOuter - hubRadius - 8); // 8px inner padding

  const result: LabelInfo[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const startAngle = layout.boundaries[i] ?? 0;
    const endAngle = layout.boundaries[i + 1] ?? 0;
    const arcWidth = endAngle - startAngle;

    const rawFontPx = computeFontSize(arcWidth, radius, padOuter, hubRadius);
    const mode = effectiveLabelMode(rawFontPx, labelMode);
    const fontPx = mode === 'full' ? Math.max(LABEL_FONT_MIN_PX, rawFontPx) : rawFontPx;

    const fontKey = `${fontPx}px system-ui,sans-serif`;
    let text = '';

    if (mode !== 'none') {
      const name = names[i] ?? '';

      if (mode === 'initials') {
        text = getInitials(name);
      } else {
        // Full name, possibly truncated
        const measured = (t: string) => measureWidth(fontKey, t);
        text = truncateToFit(name, maxTextLen, measured);
      }
    }

    result[i] = { text, fontPx, mode, textRadius };
  }

  return result;
}
