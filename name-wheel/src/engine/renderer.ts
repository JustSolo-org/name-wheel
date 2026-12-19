/**
 * renderer.ts — Wheel bitmap builder for OffscreenCanvas (or detached HTMLCanvasElement).
 *
 * See WHEEL_ENGINE §4.
 *
 * Invariants:
 *   - No React imports, no store imports.
 *   - Canvas bitmap is cached; never recomputed per frame.
 *   - Cache key: (layoutVersion, cssSize, dpr, themeId, tier, labelMode, sliceMode)
 *
 * Exports:
 *   buildWheelBitmap(params) → OffscreenCanvas | HTMLCanvasElement
 *   buildCounterForTest     → number (incremented on each rebuild)
 */

import { TAU, LABEL_FONT_MIN_PX, MAX_CANVAS_PIXELS } from '../constants';
import type { Layout, RenderingTier, LabelMode, SliceMode } from '../types';
import type { SliceColors } from './palette';
import type { LabelInfo } from './labelLayout';

const MAX_CANVAS_SIDE = Math.floor(Math.sqrt(MAX_CANVAS_PIXELS));

/**
 * Returns the effective backing-store side length (px), clamped to MAX_CANVAS_PIXELS.
 */
export function getEffectivePxSize(cssSize: number, dpr: number): number {
  const raw = Math.max(1, Math.round(cssSize * dpr));
  return Math.min(raw, MAX_CANVAS_SIDE);
}

// ─── Public counter for tests ─────────────────────────────────────────────────

/** Incremented each time a new bitmap is actually built (cache miss). Exposed for tests. */
export let buildCounterForTest = 0;

// ─── Parameter types ──────────────────────────────────────────────────────────

export interface WheelBitmapParams {
  /** Current layout (slice boundaries, n, version). */
  layout: Layout;
  /** Entry names in layout order. */
  names: string[];
  /** Per-slice fill and text colours (parallel to layout.n). */
  colors: SliceColors[];
  /** Pre-built label info (text, fontPx, mode, textRadius) per slice. */
  labels: LabelInfo[];
  /** Wheel diameter in CSS pixels. */
  cssSize: number;
  /** Device pixel ratio. */
  dpr: number;
  /** Rendering tier (A/B/C/D). */
  tier: RenderingTier;
  /** Theme identifier. */
  themeId: 'light' | 'dark';
  /** Label mode — stored in the cache key for invalidation. */
  labelMode: LabelMode;
}

// ─── Cache ────────────────────────────────────────────────────────────────────

interface CacheEntry {
  key: string;
  canvas: OffscreenCanvas | HTMLCanvasElement;
}

/** LRU-1 cache: holds at most one entry. */
let _cache: CacheEntry | null = null;

function buildCacheKey(p: WheelBitmapParams): string {
  const { layout, cssSize, dpr, themeId, tier, labelMode } = p;
  const sliceMode: SliceMode = layout.sliceMode;
  return `${layout.version}|${cssSize}|${dpr}|${themeId}|${tier}|${labelMode}|${sliceMode}`;
}

// ─── Canvas creation ──────────────────────────────────────────────────────────

function createCanvas(px: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(px, px);
  }
  // Fallback: detached <canvas> (SSR / test environments)
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  return canvas;
}

function getContext(
  canvas: OffscreenCanvas | HTMLCanvasElement
): OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d') as
    | OffscreenCanvasRenderingContext2D
    | CanvasRenderingContext2D
    | null;
  if (!ctx) throw new Error('renderer: failed to acquire 2d context');
  return ctx;
}

// ─── Divider colour ───────────────────────────────────────────────────────────

/**
 * Returns a slightly lighter/darker stroke colour for dividers.
 * Blends fill with white (light) or black (dark) at 40%.
 */
function dividerColor(fillHex: string, themeId: 'light' | 'dark'): string {
  const h = fillHex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const blend = themeId === 'dark' ? 255 : 0;
  const t = 0.35;
  const nr = Math.round(r + (blend - r) * t);
  const ng = Math.round(g + (blend - g) * t);
  const nb = Math.round(b + (blend - b) * t);
  return `rgb(${nr},${ng},${nb})`;
}

// ─── Main build function ──────────────────────────────────────────────────────

/**
 * Builds (or retrieves from cache) the wheel bitmap.
 *
 * Cache policy: single-entry keyed on (layoutVersion, cssSize, dpr, themeId,
 * tier, labelMode, sliceMode). Returns the cached canvas if the key matches.
 *
 * @see WHEEL_ENGINE §4
 */
export function buildWheelBitmap(
  params: WheelBitmapParams
): OffscreenCanvas | HTMLCanvasElement {
  const key = buildCacheKey(params);

  // Cache hit: return immediately without touching the canvas
  if (_cache !== null && _cache.key === key) {
    return _cache.canvas;
  }

  // Cache miss → build
  buildCounterForTest++;

  const { layout, colors, labels, cssSize, dpr, tier, themeId } = params;
  const pxSize = getEffectivePxSize(cssSize, dpr);
  const canvas = createCanvas(pxSize);
  const ctx = getContext(canvas);

  const cx = pxSize / 2;
  const cy = pxSize / 2;
  const R = cx; // radius = half the canvas pixel size
  
  // Clear
  ctx.clearRect(0, 0, pxSize, pxSize);

  const n = layout.n;
  if (n === 0) {
    // Draw a subtle placeholder ring when there are no eligible entries
    const segs = 8;
    const step = TAU / segs;
    const c1 = themeId === 'dark' ? '#1f2c42' : '#e5eaf2';
    const c2 = themeId === 'dark' ? '#263652' : '#eef2f7';
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < segs; i++) {
      const a0 = i * step - Math.PI / 2;
      const a1 = (i + 1) * step - Math.PI / 2 + 0.002;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, R, a0, a1);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? c1 : c2;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, R - Math.max(1, dpr * 0.5), 0, TAU);
    ctx.strokeStyle = themeId === 'dark' ? 'rgba(255,255,255,0.12)' : 'rgba(21,34,56,0.12)';
    ctx.lineWidth = Math.max(2, dpr * 1.5);
    ctx.stroke();
    ctx.restore();
    _cache = { key, canvas };
    return canvas;
  }

  // ── Translate to centre ────────────────────────────────────────────────────
  ctx.save();
  ctx.translate(cx, cy);

  // ── Draw wedges ────────────────────────────────────────────────────────────
  // Canvas arc() convention: 0 = 3 o'clock.
  // Our φ = 0 = 12 o'clock → canvasAngle = φ − π/2.

  for (let i = 0; i < n; i++) {
    const a0 = (layout.boundaries[i] ?? 0) - Math.PI / 2;
    const a1 = (layout.boundaries[i + 1] ?? TAU) - Math.PI / 2;

    // Extend a1 by a tiny overlap to prevent seams between adjacent wedges
    const a1Ext = a1 + 0.001;

    const color = colors[i] ?? { fill: '#888888', text: '#ffffff' };

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, R, a0, a1Ext);
    ctx.closePath();
    ctx.fillStyle = color.fill;
    ctx.fill();
  }

  // ── Draw dividers (tier A and B only) ─────────────────────────────────────
  const drawDividers = tier === 'A' || tier === 'B';
  if (drawDividers) {
    ctx.lineWidth = Math.max(1, dpr);
    for (let i = 0; i < n; i++) {
      const a = (layout.boundaries[i] ?? 0) - Math.PI / 2;
      const color = colors[i] ?? { fill: '#888888', text: '#ffffff' };
      const stroke = dividerColor(color.fill, themeId);

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(R * Math.cos(a), R * Math.sin(a));
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }

  // ── Draw labels ────────────────────────────────────────────────────────────
  // Strategy: translate to centre, rotate to slice midpoint (clockwise from top),
  // then draw text anchored at textRadius to the left (textAlign='right').
  //
  // Per spec:
  //   ctx.save()
  //   ctx.rotate(center_i − π/2)   // convert φ to canvas angle
  //   ctx.textAlign = 'right'
  //   ctx.textBaseline = 'middle'
  //   ctx.font = fontPx+'px system-ui,sans-serif'
  //   ctx.fillStyle = textColor
  //   ctx.fillText(label, textRadius, 0)
  //   ctx.restore()

  for (let i = 0; i < n; i++) {
    const label = labels[i];
    if (!label || label.mode === 'none' || label.text === '') continue;

    const { text, fontPx, textRadius } = label;

    // Only render if font is at or above minimum threshold (or initials mode with valid size)
    if (label.mode === 'full' && fontPx < LABEL_FONT_MIN_PX) continue;
    if (fontPx < 5) continue;

    const color = colors[i] ?? { fill: '#888888', text: '#ffffff' };

    // Centre angle of slice i in our φ coordinate, then convert to canvas
    const centerPhi =
      ((layout.boundaries[i] ?? 0) + (layout.boundaries[i + 1] ?? TAU)) / 2;
    const canvasAngle = centerPhi - Math.PI / 2;

    // Radius and fontPx are already in backing-store pixels (computed from pxSize/2)
    const textRadiusPx = textRadius;
    const fontPxScaled = fontPx;

    ctx.save();
    ctx.rotate(canvasAngle);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = `${fontPxScaled}px system-ui,sans-serif`;
    ctx.fillStyle = color.text;
    ctx.fillText(text, textRadiusPx, 0);
    ctx.restore();
  }

  // ── Draw rim (tier A only) ─────────────────────────────────────────────────
  if (tier === 'A') {
    const rimColor = themeId === 'dark' ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.15)';
    ctx.beginPath();
    ctx.arc(0, 0, R - Math.max(1, dpr * 0.5), 0, TAU);
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = Math.max(2, dpr * 2);
    ctx.stroke();
  }

  // ── Restore context ────────────────────────────────────────────────────────
  ctx.restore();

  // Store in cache
  _cache = { key, canvas };
  return canvas;
}
