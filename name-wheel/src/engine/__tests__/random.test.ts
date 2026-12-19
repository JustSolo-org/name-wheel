import { describe, it, expect } from 'vitest';
import {
  createScriptedSource,
  createSecureSource,
  secureFloat,
  secureInt,
} from '../random';

describe('random.ts', () => {
  it('secureInt returns 0 when n === 1 without consuming randomness', () => {
    const rng = createScriptedSource([]);
    expect(secureInt(1, rng)).toBe(0);
  });

  it('secureInt rejects biased tail values and redraws', () => {
    // For n = 3, floor(2^32 / 3) * 3 = 4_294_967_295.
    // Value 4_294_967_295 must be rejected; next value 5 -> 5 % 3 = 2.
    const rng = createScriptedSource([4_294_967_295, 5]);
    expect(secureInt(3, rng)).toBe(2);
  });

  it('secureInt throws RangeError for invalid n', () => {
    const rng = createScriptedSource([0]);
    expect(() => secureInt(0, rng)).toThrow(RangeError);
    expect(() => secureInt(-5, rng)).toThrow(RangeError);
    expect(() => secureInt(1.5, rng)).toThrow(RangeError);
  });

  it('secureFloat returns values strictly in [0, 1)', () => {
    const rngMin = createScriptedSource([0, 0]);
    expect(secureFloat(rngMin)).toBe(0);

    const rngMax = createScriptedSource([0xffff_ffff, 0xffff_ffff]);
    const val = secureFloat(rngMax);
    expect(val).toBeGreaterThanOrEqual(0);
    expect(val).toBeLessThan(1);
  });

  it('createSecureSource produces values across uint32 range', () => {
    const src = createSecureSource();
    const seen = new Set<number>();
    for (let i = 0; i < 64; i++) {
      const v = src.nextUint32();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(0xffff_ffff);
      seen.add(v);
    }
    expect(seen.size).toBeGreaterThan(50);
  });
});
