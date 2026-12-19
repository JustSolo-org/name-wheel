/**
 * palette.ts — Deterministic wheel colour generation.
 *
 * See WHEEL_ENGINE §6.
 *
 * Pure function: same inputs → same colours every time. No Math.random.
 * Colours are computed at layout build time, never per frame.
 */


// ─── Curated 12-colour palettes ──────────────────────────────────────────────
// 12 hand-tuned colours per theme; contrast-checked.
// Used when n ≤ 12.

const LIGHT_PALETTE_12: readonly string[] = [
  '#E63946', // vibrant red
  '#2A9D8F', // teal
  '#E9C46A', // yellow
  '#F4A261', // orange
  '#457B9D', // blue
  '#A8DADC', // light teal
  '#6A994E', // green
  '#BC6C25', // brown
  '#8338EC', // purple
  '#FB5607', // orange-red
  '#219EBC', // sky blue
  '#023047', // dark navy
];

const DARK_PALETTE_12: readonly string[] = [
  '#FF6B6B', // coral red
  '#4ECDC4', // turquoise
  '#FFE66D', // bright yellow
  '#FF9E44', // bright orange
  '#74B9FF', // light blue
  '#A8E6CE', // mint
  '#88D8B0', // sage green
  '#FFAAA5', // salmon
  '#B39DDB', // lavender
  '#FF7675', // rose
  '#81ECEC', // cyan
  '#FFEAA7', // cream
];

// ─── Relative luminance (WCAG) ────────────────────────────────────────────────

function linearise(c: number): number {
  const cs = c / 255;
  return cs <= 0.04045 ? cs / 12.92 : Math.pow((cs + 0.055) / 1.055, 2.4);
}

function relativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * linearise(r) + 0.7152 * linearise(g) + 0.0722 * linearise(b);
}

function parseHexColor(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return [r ?? 0, g ?? 0, b ?? 0];
}

/**
 * Returns '#ffffff' or '#111111' for maximum WCAG contrast against the fill.
 * Targets ≥ 4.5:1 for normal text, ≥ 3:1 for compact initials.
 *
 * @see WHEEL_ENGINE §5.4
 */
export function contrastTextColor(fillHex: string): string {
  const [r, g, b] = parseHexColor(fillHex);
  const L = relativeLuminance(r, g, b);
  // WCAG contrast ratio: (L_lighter + 0.05) / (L_darker + 0.05)
  // White text: (1 + 0.05) / (L + 0.05) = 1.05 / (L + 0.05)
  // Black text: (L + 0.05) / (0 + 0.05) = (L + 0.05) / 0.05
  const whiteContrast = 1.05 / (L + 0.05);
  const blackContrast = (L + 0.05) / 0.05;
  return whiteContrast >= blackContrast ? '#ffffff' : '#111111';
}

// ─── HSL generation for n > 12 ───────────────────────────────────────────────
// Golden-angle method: hue = (h0 + index × 137.508°) mod 360
// 3-step lightness cycle, 2-step saturation cycle.
// @see WHEEL_ENGINE §6

const GOLDEN_ANGLE = 137.508; // degrees

interface ThemeHslParams {
  h0: number;
  lightnesses: [number, number, number]; // L1, L2, L3 (%)
  saturations: [number, number]; // S1, S2 (%)
}

const LIGHT_HSL: ThemeHslParams = {
  h0: 14,
  lightnesses: [50, 62, 45],
  saturations: [75, 60],
};

const DARK_HSL: ThemeHslParams = {
  h0: 14,
  lightnesses: [55, 65, 48],
  saturations: [80, 65],
};

function hslToHex(h: number, s: number, l: number): string {
  const ls = l / 100;
  const ss = s / 100;
  const a = ss * Math.min(ls, 1 - ls);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = ls - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function generateColor(index: number, params: ThemeHslParams): string {
  const hue = (params.h0 + index * GOLDEN_ANGLE) % 360;
  const L = params.lightnesses[index % 3] ?? 50;
  const S = params.saturations[Math.floor(index / 3) % 2] ?? 75;
  return hslToHex(hue, S, L);
}

// ─── colorFor ────────────────────────────────────────────────────────────────

export interface SliceColors {
  fill: string;
  text: string;
}

/**
 * Deterministic colour for a slice.
 * Same (index, n, themeId) always → same result.
 *
 * @param index - Slice index in pool order [0, n).
 * @param n - Total number of slices.
 * @param themeId - 'light' | 'dark'.
 * @returns fill and text colours.
 *
 * @see WHEEL_ENGINE §6
 */
export function colorFor(
  index: number,
  n: number,
  themeId: 'light' | 'dark'
): SliceColors {
  const palette12 = themeId === 'dark' ? DARK_PALETTE_12 : LIGHT_PALETTE_12;

  let fill: string;

  if (n <= 12) {
    fill = palette12[index % 12] ?? '#888888';
  } else {
    const params = themeId === 'dark' ? DARK_HSL : LIGHT_HSL;
    fill = generateColor(index, params);
  }

  return { fill, text: contrastTextColor(fill) };
}

/**
 * Computes all colours for a layout, applying the wrap guard.
 * Returns parallel arrays of fill and text hex strings.
 *
 * Wrap guard (WHEEL_ENGINE §6): if first and last colours would be too similar
 * (within 40° hue AND same lightness step), bump the last one.
 *
 * @see WHEEL_ENGINE §6
 */
export function buildColorPalette(
  n: number,
  themeId: 'light' | 'dark',
  
): SliceColors[] {
  if (n === 0) return [];

  const colors: SliceColors[] = new Array(n);
  for (let i = 0; i < n; i++) {
    colors[i] = colorFor(i, n, themeId);
  }

  // Wrap guard: check if first and last are too similar
  if (n > 12) {
    const params = themeId === 'dark' ? DARK_HSL : LIGHT_HSL;

    const firstHue = params.h0 % 360;
    const lastHue = (params.h0 + (n - 1) * GOLDEN_ANGLE) % 360;
    const hueDiff = Math.abs(firstHue - lastHue);
    const normalised = Math.min(hueDiff, 360 - hueDiff);

    const firstLStep = 0 % 3;
    const lastLStep = (n - 1) % 3;

    if (normalised < 40 && firstLStep === lastLStep) {
      // Bump last slice's lightness step by one
      const L = params.lightnesses[(lastLStep + 1) % 3] ?? 50;
      const S = params.saturations[Math.floor((n - 1) / 3) % 2] ?? 75;
      const fill = hslToHex(lastHue, S, L);
      colors[n - 1] = { fill, text: contrastTextColor(fill) };
    }
  }

  return colors;
}
