import { describe, it, expect } from 'vitest';
import { buildPool, selectWinner, shuffle, validateWeight } from '../selection';
import { createScriptedSource } from '../random';
import { NoEligibleEntriesError, InvalidWeightError, type Entry } from '../../types';

function makeEntries(weights: number[], enabled?: boolean[]): Entry[] {
  return weights.map((w, i) => ({
    id: `e-${i}`,
    name: `Name ${i}`,
    weight: w,
    enabled: enabled?.[i] ?? true,
  }));
}

describe('selection.ts', () => {
  it('filters disabled, zero-weight, and used entries in no-repeat mode', () => {
    const entries = makeEntries([1, 0, 2, 3], [true, true, false, true]);
    const pool = buildPool(entries, { usedIds: ['e-0'] }, { afterSpin: 'no-repeat' });
    expect(pool.entryIds).toEqual(['e-3']);
    expect(pool.total).toBe(300);
  });

  it('selectWinner throws when pool is empty', () => {
    const pool = buildPool([], { usedIds: [] }, { afterSpin: 'keep' });
    expect(() => selectWinner(pool, createScriptedSource([0]))).toThrow(NoEligibleEntriesError);
  });

  it('selectWinner maps weighted draws accurately via prefix sums', () => {
    // Weights 1, 3 -> units 100, 300 -> total 400.
    // r in [0, 99] -> index 0; r in [100, 399] -> index 1.
    const pool = buildPool(makeEntries([1, 3]), { usedIds: [] }, { afterSpin: 'keep' });
    expect(pool.allEqual).toBe(false);
    expect(selectWinner(pool, createScriptedSource([0]))).toBe(0);
    expect(selectWinner(pool, createScriptedSource([99]))).toBe(0);
    expect(selectWinner(pool, createScriptedSource([100]))).toBe(1);
    expect(selectWinner(pool, createScriptedSource([399]))).toBe(1);
  });

  it('validateWeight accepts valid bounds and rejects invalid values', () => {
    expect(validateWeight(0)).toBe(0);
    expect(validateWeight(1.234)).toBe(1.23);
    expect(validateWeight(1000)).toBe(1000);
    expect(() => validateWeight(-1)).toThrow(InvalidWeightError);
    expect(() => validateWeight(0.001)).toThrow(InvalidWeightError);
    expect(() => validateWeight(1001)).toThrow(InvalidWeightError);
    expect(() => validateWeight(NaN)).toThrow(InvalidWeightError);
  });

  it('shuffle preserves all elements without mutating input', () => {
    const input = ['a', 'b', 'c', 'd'];
    const out = shuffle(input, createScriptedSource([0, 1, 0]));
    expect(input).toEqual(['a', 'b', 'c', 'd']);
    expect([...out].sort()).toEqual(['a', 'b', 'c', 'd']);
  });
});
