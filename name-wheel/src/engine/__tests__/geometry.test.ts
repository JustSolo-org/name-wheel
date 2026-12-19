import { describe, it, expect } from 'vitest';
import { TAU } from '../../constants';
import { buildPool } from '../selection';
import {
  buildLayout,
  indexAtAngle,
  mod,
  phiUnderPointer,
  stepIndex,
  assertWinnerUnderPointer,
} from '../geometry';
import { planSpin } from '../spinPlan';
import { createScriptedSource } from '../random';
import type { Entry } from '../../types';

function makeEntries(n: number, weightFn: (i: number) => number = () => 1): Entry[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `id-${i}`,
    name: `Name ${i + 1}`,
    weight: weightFn(i),
    enabled: true,
  }));
}

describe('geometry.ts & spinPlan.ts', () => {
  it('mod always returns values in [0, m)', () => {
    expect(mod(-0.5, TAU)).toBeCloseTo(TAU - 0.5, 10);
    expect(mod(TAU * 3 + 0.25, TAU)).toBeCloseTo(0.25, 10);
  });

  it('buildLayout sets boundaries[0] = 0 and boundaries[n] = TAU', () => {
    const pool = buildPool(makeEntries(150), { usedIds: [] }, { afterSpin: 'keep' });
    const layout = buildLayout(pool, 'equal', 0);
    expect(layout.boundaries.length).toBe(151);
    expect(layout.boundaries[0]).toBe(0);
    expect(layout.boundaries[150]).toBe(TAU);
  });

  it('stepIndex matches indexAtAngle for 150 equal and weighted slices', () => {
    const poolEq = buildPool(makeEntries(150), { usedIds: [] }, { afterSpin: 'keep' });
    const eqLayout = buildLayout(poolEq, 'equal', 0);
    const poolWt = buildPool(makeEntries(150, (i) => (i % 5) + 1), { usedIds: [] }, { afterSpin: 'keep' });
    const wtLayout = buildLayout(poolWt, 'proportional', 0);

    for (let k = 0; k < 100; k++) {
      const phi = (k / 100) * TAU;
      expect(stepIndex(0, phi, eqLayout)).toBe(indexAtAngle(phi, eqLayout));
      expect(stepIndex(0, phi, wtLayout)).toBe(indexAtAngle(phi, wtLayout));
    }
  });

  it('planSpin always lands the winner strictly under the pointer (150 slices, all pointer sides)', () => {
    const pool = buildPool(makeEntries(150, (i) => (i % 3) + 1), { usedIds: [] }, { afterSpin: 'keep' });
    const pointerAngles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];

    for (const P of pointerAngles) {
      const layout = buildLayout(pool, 'proportional', P);
      for (const winnerIndex of [0, 37, 74, 149]) {
        const rng = createScriptedSource([123456, 789012, 1]);
        const plan = planSpin(
          layout,
          winnerIndex,
          1.23,
          { durationMs: 6000, easing: 'quart', motion: 'full' },
          false,
          rng
        );
        expect(plan.thetaFinal).toBeGreaterThan(plan.theta0);
        expect(() =>
          assertWinnerUnderPointer(plan.thetaFinal, winnerIndex, P, layout, 'test')
        ).not.toThrow();
        const phi = phiUnderPointer(plan.thetaFinal, P);
        expect(indexAtAngle(phi, layout)).toBe(winnerIndex);
      }
    }
  });

  it('planSpin respects reducedMotion with K = 0', () => {
    const pool = buildPool(makeEntries(20), { usedIds: [] }, { afterSpin: 'keep' });
    const layout = buildLayout(pool, 'equal', 0);
    const plan = planSpin(
      layout,
      5,
      0.5,
      { durationMs: 6000, easing: 'quint', motion: 'reduce' },
      true,
      createScriptedSource([1000, 2000])
    );
    expect(plan.rotations).toBe(0);
    expect(plan.durationMs).toBe(700);
    expect(plan.reducedMotion).toBe(true);
    expect(() =>
      assertWinnerUnderPointer(plan.thetaFinal, 5, 0, layout, 'reduced-motion')
    ).not.toThrow();
  });
});
