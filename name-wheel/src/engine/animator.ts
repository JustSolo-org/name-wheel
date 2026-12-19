/**
 * animator.ts — rAF-based animation loop with easing, tick detection, skip/cancel.
 *
 * See ANIMATION.md for the full specification.
 *
 * This class is framework-free (no React). It reads only from the SpinPlan
 * after play() is called; it never reads entries/pool/settings.
 *
 * HOT PATH: the frame callback must allocate nothing and touch no React state.
 *
 * Invariants:
 *   I5: θ is monotonically non-decreasing.
 *   I6: No React state updates from the rAF callback.
 */

/// <reference types="vite/client" />
import { TAU } from '../constants';
import type { SpinPlan, AnimationPhase, Layout, TickEvent } from '../types';
import { mod, phiUnderPointer, stepIndex, assertWinnerUnderPointer } from './geometry';

// ─── Easing functions ────────────────────────────────────────────────────────
// All are monotonic non-decreasing, f(0)=0, f(1)=1 → no overshoot.
// @see ANIMATION §4

function easeOutQuart(t: number): number {
  const u = 1 - t;
  return 1 - u * u * u * u;
}

function easeOutQuint(t: number): number {
  const u = 1 - t;
  return 1 - u * u * u * u * u;
}

function easeFriction(t: number, k = 5): number {
  return (1 - Math.exp(-k * t)) / (1 - Math.exp(-k));
}

function getEasing(id: string): (t: number) => number {
  switch (id) {
    case 'quint': return easeOutQuint;
    case 'friction': return easeFriction;
    case 'quart':
    default: return easeOutQuart;
  }
}

// ─── Animator ────────────────────────────────────────────────────────────────

export type AnimatorEventType = 'phase' | 'tick' | 'pointerIndex' | 'landed' | 'cancelled';

export type AnimatorPhaseHandler = (phase: AnimationPhase) => void;
export type AnimatorTickHandler = (event: TickEvent) => void;
export type AnimatorPointerIndexHandler = (index: number) => void;
export type AnimatorLandedHandler = (plan: SpinPlan) => void;
export type AnimatorCancelledHandler = () => void;

export interface AnimatorOptions {
  /** Called when rotation changes (every frame). Set CSS transform or drawImage here. */
  onRotation: (theta: number) => void;
  /** Layout accessor for tick detection — read-only after play(). */
  getLayout: () => Layout | null;
}

export class Animator {
  // ── State (plain fields — never React state) ─────────────────────────────
  private phase: AnimationPhase = 'idle';
  private plan: SpinPlan | null = null;

  // Animation state fields — see ANIMATION §1
  private theta = 0;
  private theta0 = 0;
  private delta = 0;
  private startTime = 0;
  private duration = 0;
  private easingFn: (t: number) => number = easeOutQuart;
  private rafId: number | null = null;

  // Tick detection state
  private prevIndex = 0;
  private readonly tickEvent: TickEvent = { crossings: 0, speed: 0, index: 0 };

  // Options
  private readonly onRotation: (theta: number) => void;
  private readonly getLayout: () => Layout | null;

  // Event handlers
  private phaseHandlers: AnimatorPhaseHandler[] = [];
  private tickHandlers: AnimatorTickHandler[] = [];
  private pointerIndexHandlers: AnimatorPointerIndexHandler[] = [];
  private landedHandlers: AnimatorLandedHandler[] = [];
  private cancelledHandlers: AnimatorCancelledHandler[] = [];

  constructor(options: AnimatorOptions) {
    this.onRotation = options.onRotation;
    this.getLayout = options.getLayout;
    this._frameCallback = this._frameCallback.bind(this);
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  play(plan: SpinPlan): void {
    if (this.rafId !== null) {
      throw new Error('Animator.play: already spinning. Cancel or wait for landing first.');
    }

    this.plan = plan;
    this.theta0 = plan.theta0;
    this.delta = plan.totalDelta;
    this.duration = plan.durationMs;
    this.easingFn = getEasing(plan.easingId);
    this.theta = plan.theta0;
    this.startTime = 0;
    this.prevIndex = 0;

    this._setPhase('spinning');
    this.rafId = requestAnimationFrame(this._frameCallback);
  }

  skip(): void {
    if (this.phase !== 'spinning' || !this.plan) return;
    this._cancelRaf();
    this._land(this.plan.thetaFinal);
  }

  cancel(): void {
    if (this.phase === 'idle') return;
    this._cancelRaf();
    this.plan = null;
    this._setPhase('idle');
    this.cancelledHandlers.forEach((h) => h());
  }

  getRotation(): number {
    return this.theta;
  }

  setRotation(theta: number): void {
    this.theta = theta;
    this.onRotation(theta);
  }

  getPhase(): AnimationPhase {
    return this.phase;
  }

  resetToIdle(): void {
    this.plan = null;
    this._setPhase('idle');
  }

  on(event: 'phase', handler: AnimatorPhaseHandler): void;
  on(event: 'tick', handler: AnimatorTickHandler): void;
  on(event: 'pointerIndex', handler: AnimatorPointerIndexHandler): void;
  on(event: 'landed', handler: AnimatorLandedHandler): void;
  on(event: 'cancelled', handler: AnimatorCancelledHandler): void;
  on(event: AnimatorEventType, handler: unknown): void {
    switch (event) {
      case 'phase': this.phaseHandlers.push(handler as AnimatorPhaseHandler); break;
      case 'tick': this.tickHandlers.push(handler as AnimatorTickHandler); break;
      case 'pointerIndex': this.pointerIndexHandlers.push(handler as AnimatorPointerIndexHandler); break;
      case 'landed': this.landedHandlers.push(handler as AnimatorLandedHandler); break;
      case 'cancelled': this.cancelledHandlers.push(handler as AnimatorCancelledHandler); break;
    }
  }

  dispose(): void {
    this._cancelRaf();
    this.phaseHandlers = [];
    this.tickHandlers = [];
    this.pointerIndexHandlers = [];
    this.landedHandlers = [];
    this.cancelledHandlers = [];
    this.plan = null;
    this.phase = 'idle';
  }

  // ── Private: rAF frame callback ─────────────────────────────────────────────

  private _frameCallback(now: number): void {
    if (this.phase !== 'spinning' || !this.plan) return;

    if (this.startTime === 0) {
      this.startTime = now;
    }

    const elapsed = now - this.startTime;

    if (elapsed >= this.duration) {
      this._land(this.plan.thetaFinal);
      return;
    }

    const t = elapsed / this.duration;
    const newTheta = this.theta0 + this.delta * this.easingFn(t);

    this.theta = Math.max(this.theta, newTheta);
    this.onRotation(this.theta);
    this._detectTicks(now);

    this.rafId = requestAnimationFrame(this._frameCallback);
  }

  // ── Private: tick detection ─────────────────────────────────────────────────

  private _detectTicks(now: number): void {
    const layout = this.getLayout();
    if (!layout || !this.plan) return;

    const phi = phiUnderPointer(this.theta, this.plan.pointerAngle);
    const newIndex = stepIndex(this.prevIndex, phi, layout);

    if (newIndex !== this.prevIndex) {
      const crossings = this._countCrossings(this.prevIndex, newIndex, layout.n);
      const speed = Math.abs(this.delta * this._easingDerivative(now)) / (this.duration / 1000);

      this.tickEvent.crossings = crossings;
      this.tickEvent.speed = speed;
      this.tickEvent.index = newIndex;
      this.tickHandlers.forEach((h) => h(this.tickEvent));
      this.pointerIndexHandlers.forEach((h) => h(newIndex));

      this.prevIndex = newIndex;
    }
  }

  private _easingDerivative(now: number): number {
    if (!this.plan || this.startTime === 0) return 0;
    const t = Math.min(1, (now - this.startTime) / this.duration);
    const eps = 0.001;
    const t2 = Math.min(1, t + eps);
    return (this.easingFn(t2) - this.easingFn(t)) / eps;
  }

  private _countCrossings(prev: number, cur: number, n: number): number {
    const diff = ((prev - cur) + n) % n;
    return diff === 0 ? 1 : diff;
  }

  // ── Private: landing sequence ─────────────────────────────────────────────

  private _land(thetaFinal: number): void {
    if (!this.plan) return;

    this._cancelRaf();

    this.theta = thetaFinal;
    this.onRotation(this.theta);

    if (import.meta.env.MODE !== 'production') {
      const layout = this.getLayout();
      if (layout) {
        assertWinnerUnderPointer(
          thetaFinal,
          this.plan.winnerIndex,
          this.plan.pointerAngle,
          layout,
          'animator landing'
        );
      }
    }

    this.theta = mod(thetaFinal, TAU);
    this.onRotation(this.theta);

    this._setPhase('landed');
    const plan = this.plan;
    this.landedHandlers.forEach((h) => h(plan));
  }

  private _cancelRaf(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private _setPhase(phase: AnimationPhase): void {
    this.phase = phase;
    this.phaseHandlers.forEach((h) => h(phase));
  }
}
