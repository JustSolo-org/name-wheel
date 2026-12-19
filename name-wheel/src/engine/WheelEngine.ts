/**
 * WheelEngine.ts — Facade that wires the renderer, animator, and DOM together.
 *
 * See ARCHITECTURE §7.
 *
 * Responsibilities:
 *   - Owns an Animator instance.
 *   - Strategy A (CSS transform): canvas.style.transform = 'rotate(θrad)'.
 *   - Rebuilds the bitmap cache when layout/theme/size changes (lazily before play).
 *   - Tracks layoutVersion; validates plan.layoutVersion === engine.layoutVersion at play.
 *   - Updates liveLabelEl.textContent on pointerIndex changes (no React state).
 *   - Debounces rebuild after resize (150ms) — shows old scaled bitmap meanwhile.
 *   - React StrictMode safe: attach/dispose are idempotent; guarded against double mount.
 *
 * Imports: '../types', '../constants', './animator', './renderer', './geometry',
 *          './labelLayout', './palette'
 */

import { REBUILD_DEBOUNCE_MS } from '../constants';
import type {
  Layout,
  SpinPlan,
  AnimationPhase,
  LabelMode,
  SliceMode,
  TickEvent,
} from '../types';
import { Animator} from './animator';
import { buildWheelBitmap, getEffectivePxSize, type WheelBitmapParams } from './renderer';
import { phiUnderPointer, indexAtAngle } from './geometry';
import { buildLabels, computeTier, type LabelInfo } from './labelLayout';
import { buildColorPalette, type SliceColors } from './palette';

// ─── Event types ──────────────────────────────────────────────────────────────

export type WheelEngineEventType =
  | 'phase'
  | 'tick'
  | 'pointerIndex'
  | 'landed'
  | 'cancelled';

export type WheelEnginePhaseHandler = (phase: AnimationPhase) => void;
export type WheelEngineTickHandler = (event: TickEvent) => void;
export type WheelEnginePointerIndexHandler = (index: number) => void;
export type WheelEngineLandedHandler = (plan: SpinPlan) => void;
export type WheelEngineCancelledHandler = () => void;

// Union for internal storage
type AnyHandler =
  | WheelEnginePhaseHandler
  | WheelEngineTickHandler
  | WheelEnginePointerIndexHandler
  | WheelEngineLandedHandler
  | WheelEngineCancelledHandler;

// ─── Internal state ────────────────────────────────────────────────────────────

interface EngineState {
  /** Attached canvas element (Strategy A: CSS transform applied here). */
  canvas: HTMLCanvasElement | null;
  /** Optional overlay element that displays the currently-pointed-at name. */
  liveLabelEl: HTMLElement | null;
  /** Current layout (set via setLayout). */
  layout: Layout | null;
  /** Entry names in layout order. */
  names: string[];
  /** Current CSS size (wheel diameter, px). */
  cssSize: number;
  /** Current device pixel ratio. */
  dpr: number;
  /** Current theme. */
  themeId: 'light' | 'dark';
  /** Whether the bitmap needs to be rebuilt before the next play(). */
  dirty: boolean;
  /** Timer ID for the resize debounce. */
  rebuildTimer: ReturnType<typeof setTimeout> | null;
  /** Cached per-slice colours. */
  colors: SliceColors[];
  /** Cached label layout. */
  labels: LabelInfo[];
  /** Current label mode (from settings — callers must push this in). */
  labelMode: LabelMode;
  /** Current slice mode (from layout). */
  sliceMode: SliceMode;
  /** Whether engine is attached (guard against double-attach in StrictMode). */
  attached: boolean;
}

// ─── WheelEngine ─────────────────────────────────────────────────────────────

/**
 * WheelEngine — facade that owns Animator and bridges canvas/DOM.
 *
 * Usage:
 *   const engine = new WheelEngine();
 *   engine.attach(canvasEl, undefined, liveLabelEl);
 *   engine.setLayout(layout, names);
 *   engine.setTheme('light');
 *   engine.resize(400, window.devicePixelRatio);
 *   engine.play(plan);   // starts animation
 *   engine.dispose();    // cleans up on unmount
 */
export class WheelEngine {
  // ── Animator ───────────────────────────────────────────────────────────────
  private readonly animator: Animator;

  // ── State ──────────────────────────────────────────────────────────────────
  private state: EngineState = {
    canvas: null,
    liveLabelEl: null,
    layout: null,
    names: [],
    cssSize: 400,
    dpr: 1,
    themeId: 'light',
    dirty: true,
    rebuildTimer: null,
    colors: [],
    labels: [],
    labelMode: 'auto',
    sliceMode: 'equal',
    attached: false,
  };

  /** Timestamp of last live-label DOM write (throttled to avoid layout/AX churn). */
  private lastLabelUpdateMs = 0;
  private lastLabelIndex = -1;

  // ── Cached text-measurement context (reused across rebuilds) ───────────────
  private measureCtx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null = null;
  private measureCtxInitialized = false;

  // ── Event handler registries ───────────────────────────────────────────────
  private phaseHandlers: WheelEnginePhaseHandler[] = [];
  private tickHandlers: WheelEngineTickHandler[] = [];
  private pointerIndexHandlers: WheelEnginePointerIndexHandler[] = [];
  private landedHandlers: WheelEngineLandedHandler[] = [];
  private cancelledHandlers: WheelEngineCancelledHandler[] = [];

  constructor() {
    // Create the animator with the required callbacks
    this.animator = new Animator({
      onRotation: (theta: number) => this._applyRotation(theta),
      getLayout: () => this.state.layout,
    });

    // Forward animator events to WheelEngine subscribers
    this.animator.on('phase', (phase) => {
      this.phaseHandlers.forEach((h) => h(phase));
    });
    this.animator.on('tick', (event) => {
      this.tickHandlers.forEach((h) => h(event));
    });
    this.animator.on('pointerIndex', (index) => {
      this._onPointerIndexChanged(index);
    });
    this.animator.on('landed', (plan) => {
      this._updateLiveLabel(plan.winnerIndex, true);
      this.landedHandlers.forEach((h) => h(plan));
      if (this.state.dirty) {
        this._scheduleRebuild();
      }
    });
    this.animator.on('cancelled', () => {
      this.cancelledHandlers.forEach((h) => h());
      if (this.state.dirty) {
        this._scheduleRebuild();
      }
    });
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  /**
   * Attaches the engine to a canvas element.
   * Idempotent — safe to call multiple times (StrictMode guard).
   *
   * @param canvasEl   - The wheel's <canvas> element.
   * @param pointerEl  - Optional pointer/marker element (unused in Strategy A — CSS only).
   * @param liveLabelEl - Optional element whose textContent is updated as the wheel spins.
   */
  attach(
    canvasEl: HTMLCanvasElement,
    _pointerEl?: HTMLElement,
    liveLabelEl?: HTMLElement
  ): void {
    // StrictMode guard: if already attached to this same canvas, do nothing.
    if (this.state.attached && this.state.canvas === canvasEl) return;

    this.state.canvas = canvasEl;
    this.state.liveLabelEl = liveLabelEl ?? null;
    this.state.attached = true;
    this.state.dirty = true;
  }

  /**
   * Updates the layout and entry names.
   * Marks the bitmap as dirty so it will be rebuilt before the next play().
   *
   * @param layout - New immutable layout object.
   * @param names  - Entry names in layout order.
   */
  setLayout(layout: Layout, names: string[]): void {
    this.state.layout = layout;
    this.state.names = names;
    this.state.sliceMode = layout.sliceMode;
    this.lastLabelIndex = -1;
    this.state.dirty = true;
    this._scheduleRebuild();
  }

  /**
   * Sets the label mode (auto / names / initials / none).
   * Marks the bitmap as dirty.
   */
  setLabelMode(mode: LabelMode): void {
    if (this.state.labelMode === mode) return;
    this.state.labelMode = mode;
    this.state.dirty = true;
    this._scheduleRebuild();
  }

  /**
   * Switches the colour theme.
   * Marks the bitmap as dirty.
   */
  setTheme(themeId: 'light' | 'dark'): void {
    if (this.state.themeId === themeId) return;
    this.state.themeId = themeId;
    this.state.dirty = true;
    this._scheduleRebuild();
  }

  /**
   * Notifies the engine of a new CSS size / DPR.
   * Immediately scales the canvas CSS size so the old bitmap stretches rather
   * than going blank. The actual bitmap rebuild is debounced by REBUILD_DEBOUNCE_MS.
   *
   * @param cssSize - Wheel diameter in CSS pixels.
   * @param dpr     - Device pixel ratio.
   */
  resize(cssSize: number, dpr: number): void {
    const changed = cssSize !== this.state.cssSize || dpr !== this.state.dpr;
    this.state.cssSize = cssSize;
    this.state.dpr = dpr;

    if (!changed) return;

    // Update canvas CSS dimensions immediately so the old bitmap scales
    if (this.state.canvas) {
      this.state.canvas.style.width = `${cssSize}px`;
      this.state.canvas.style.height = `${cssSize}px`;
    }

    this.state.dirty = true;
    this._scheduleRebuildDebounced();
  }

  /**
   * Starts the animation for a given plan.
   *
   * Validates that plan.layoutVersion matches the engine's current layout
   * version before proceeding. Lazily rebuilds the bitmap if dirty.
   *
   * @throws Error if layoutVersion mismatches.
   * @throws Error if already spinning.
   */
  play(plan: SpinPlan): void {
    const { layout } = this.state;
    if (!layout) throw new Error('WheelEngine.play: no layout set');

    if (plan.layoutVersion !== layout.version) {
      throw new Error(
        `WheelEngine.play: plan.layoutVersion (${plan.layoutVersion}) ` +
          `!== engine.layoutVersion (${layout.version}). ` +
          `Re-build the plan after setLayout().`
      );
    }

    // Rebuild bitmap now if dirty (lazy — before play)
    if (this.state.dirty) {
      this._rebuildBitmap();
    }

    this.animator.play(plan);
  }

  /**
   * Skips to the end of the current animation immediately.
   */
  skip(): void {
    this.animator.skip();
  }

  /**
   * Cancels the current spin with no commit.
   */
  cancel(): void {
    this.animator.cancel();
  }

  /** Returns the currently active layout, if any. */
  getLayout(): Layout | null {
    return this.state.layout;
  }

  /** Resets the animator back to idle phase. */
  resetToIdle(): void {
    this.animator.resetToIdle();
  }

  /** Returns current wheel rotation θ in radians. */
  getRotation(): number {
    return this.animator.getRotation();
  }

  /**
   * Manually sets the wheel rotation (used for reset / idle position).
   * Applies CSS transform immediately.
   */
  setRotation(theta: number): void {
    this.animator.setRotation(theta);
  }

  /**
   * Registers an event handler.
   *
   * Events:
   *   'phase'        — AnimationPhase changes (spinning → landed → idle)
   *   'tick'         — A slice boundary was crossed during spin
   *   'pointerIndex' — The currently-pointed slice index changed
   *   'landed'       — Animation complete; plan included
   *   'cancelled'    — Spin was cancelled
   */
  on(event: 'phase', handler: WheelEnginePhaseHandler): void;
  on(event: 'tick', handler: WheelEngineTickHandler): void;
  on(event: 'pointerIndex', handler: WheelEnginePointerIndexHandler): void;
  on(event: 'landed', handler: WheelEngineLandedHandler): void;
  on(event: 'cancelled', handler: WheelEngineCancelledHandler): void;
  on(event: WheelEngineEventType, handler: AnyHandler): void {
    switch (event) {
      case 'phase':
        this.phaseHandlers.push(handler as WheelEnginePhaseHandler);
        break;
      case 'tick':
        this.tickHandlers.push(handler as WheelEngineTickHandler);
        break;
      case 'pointerIndex':
        this.pointerIndexHandlers.push(handler as WheelEnginePointerIndexHandler);
        break;
      case 'landed':
        this.landedHandlers.push(handler as WheelEngineLandedHandler);
        break;
      case 'cancelled':
        this.cancelledHandlers.push(handler as WheelEngineCancelledHandler);
        break;
    }
  }

  /**
   * Disposes all resources: cancels animation, clears timer, removes handlers.
   * Idempotent — safe to call multiple times (StrictMode unmount guard).
   */
  dispose(): void {
    this.animator.dispose();

    if (this.state.rebuildTimer !== null) {
      clearTimeout(this.state.rebuildTimer);
      this.state.rebuildTimer = null;
    }

    // Clear event handler arrays
    this.phaseHandlers = [];
    this.tickHandlers = [];
    this.pointerIndexHandlers = [];
    this.landedHandlers = [];
    this.cancelledHandlers = [];

    // Detach DOM references
    this.state.canvas = null;
    this.state.liveLabelEl = null;
    this.state.attached = false;
  }

  // ── Private: rotation application ──────────────────────────────────────────

  /**
   * Applies θ to the canvas via CSS transform (Strategy A).
   * Called by Animator on every frame — MUST NOT update React state.
   * HOT PATH: no allocations.
   */
  private _applyRotation(theta: number): void {
    const { canvas } = this.state;
    if (!canvas) return;
    // Strategy A: rotate the canvas element via GPU-composited CSS transform.
    // Rounding to 4 decimal places (~0.05px at 960px diameter) cuts string churn.
    canvas.style.transform = `rotate(${theta.toFixed(4)}rad)`;
  }

  // ── Private: live label update ─────────────────────────────────────────────

  /**
   * Called by the Animator when the pointer-index changes.
   * Throttled (~20 Hz) during high-speed spins to avoid per-frame layout/AX churn.
   * Always updated immediately on landing (force = true).
   */
  private _onPointerIndexChanged(index: number): void {
    this.pointerIndexHandlers.forEach((h) => h(index));
    this._updateLiveLabel(index, false);
  }

  private _updateLiveLabel(index: number, force: boolean): void {
    const { liveLabelEl, names } = this.state;
    if (!liveLabelEl) return;

    if (!force) {
      const now = performance.now();
      if (now - this.lastLabelUpdateMs < 50) return;
      this.lastLabelUpdateMs = now;
    }

    if (index === this.lastLabelIndex) return;
    this.lastLabelIndex = index;

    const name = names[index] ?? '';
    // Direct DOM mutation — intentionally bypasses React
    if (liveLabelEl.textContent !== name) {
      liveLabelEl.textContent = name;
    }
  }

  // ── Private: bitmap rebuild ────────────────────────────────────────────────

  /**
   * Schedules an immediate rebuild (after setLayout / setTheme / setLabelMode).
   * Clears any pending debounced rebuild.
   */
  private _scheduleRebuild(): void {
    if (this.animator.getPhase() === 'spinning') {
      // Defer bitmap rebuild until spin finishes to avoid clearing canvas mid-animation
      return;
    }
    if (this.state.rebuildTimer !== null) {
      clearTimeout(this.state.rebuildTimer);
      this.state.rebuildTimer = null;
    }
    // Rebuild synchronously on next microtask to batch multiple setX() calls
    this.state.rebuildTimer = setTimeout(() => {
      this.state.rebuildTimer = null;
      if (this.state.dirty && this.animator.getPhase() !== 'spinning') {
        this._rebuildBitmap();
      }
    }, 0);
  }

  /**
   * Schedules a debounced rebuild after resize (150ms).
   * The old bitmap scales via CSS meanwhile (set in resize()).
   */
  private _scheduleRebuildDebounced(): void {
    if (this.animator.getPhase() === 'spinning') {
      return;
    }
    if (this.state.rebuildTimer !== null) {
      clearTimeout(this.state.rebuildTimer);
    }
    this.state.rebuildTimer = setTimeout(() => {
      this.state.rebuildTimer = null;
      if (this.state.dirty && this.animator.getPhase() !== 'spinning') {
        this._rebuildBitmap();
      }
    }, REBUILD_DEBOUNCE_MS);
  }

  /**
   * Rebuilds the wheel bitmap and paints it onto the attached canvas.
   * Updates cached colors and labels as well.
   */
  private _rebuildBitmap(): void {
    const { layout, names, cssSize, dpr, themeId, labelMode, canvas } = this.state;
    if (!layout) return;

    const n = layout.n;
    const tier = computeTier(n);
    const pxSize = getEffectivePxSize(cssSize, dpr);
    const effectiveScale = cssSize > 0 ? pxSize / cssSize : dpr;

    // ── Rebuild colours ────────────────────────────────────────────────────
    this.state.colors = buildColorPalette(n, themeId);

    // ── Rebuild label layout ───────────────────────────────────────────────
    if (!this.measureCtxInitialized) {
      this.measureCtxInitialized = true;
      const measureCanvas =
        typeof OffscreenCanvas !== 'undefined'
          ? new OffscreenCanvas(1, 1)
          : (typeof document !== 'undefined' ? document.createElement('canvas') : null);
      if (measureCanvas) {
        this.measureCtx = measureCanvas.getContext('2d') as
          | OffscreenCanvasRenderingContext2D
          | CanvasRenderingContext2D
          | null;
      }
    }

    const mCtx = this.measureCtx;
    const measureWidth = mCtx
      ? (font: string, text: string): number => {
          mCtx.font = font;
          return mCtx.measureText(text).width;
        }
      : (_font: string, text: string): number => text.length * 8;

    const radius = pxSize / 2;
    const padOuter = 12 * effectiveScale;
    const hubRadius = 44 * effectiveScale;
    this.state.labels = buildLabels(
      layout,
      names,
      labelMode,
      radius,
      measureWidth,
      padOuter,
      hubRadius
    );

    // ── Build bitmap params ────────────────────────────────────────────────
    const params: WheelBitmapParams = {
      layout,
      names,
      colors: this.state.colors,
      labels: this.state.labels,
      cssSize,
      dpr,
      tier,
      themeId,
      labelMode,
    };

    const bitmap = buildWheelBitmap(params);

    // ── Paint onto attached canvas ─────────────────────────────────────────
    if (canvas) {
      // Resize the canvas backing store
      canvas.width = pxSize;
      canvas.height = pxSize;
      canvas.style.width = `${cssSize}px`;
      canvas.style.height = `${cssSize}px`;

      const ctx2d = canvas.getContext('2d') as CanvasRenderingContext2D | null;
      if (ctx2d) {
        ctx2d.clearRect(0, 0, pxSize, pxSize);
        // Draw the pre-built bitmap onto the live canvas
        if (bitmap instanceof HTMLCanvasElement || bitmap instanceof OffscreenCanvas) {
          ctx2d.drawImage(bitmap as CanvasImageSource, 0, 0);
        }
      }
    }

    this.state.dirty = false;
  }

  // ── Utility: compute pointer index at current θ ────────────────────────────

  /**
   * Returns the slice index currently under the pointer given the current θ.
   * Useful for initialising liveLabelEl on attach.
   */
  getPointerIndex(): number | null {
    const { layout } = this.state;
    if (!layout) return null;
    const theta = this.animator.getRotation();
    const phi = phiUnderPointer(theta, layout.pointerAngle);
    return indexAtAngle(phi, layout);
  }
}
