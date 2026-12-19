/**
 * stats.ts — Statistical testing for Fairness Panel.
 *
 * See FAIRNESS §11.
 */

// Gamma function approximation (Lanczos) for p-value calculation
function logGamma(z: number): number {
  const c = [
    76.18009172947146,
    -86.50532032941676,
    24.01409824083091,
    -1.231739572450155,
    0.1208650973866179e-2,
    -0.5395239384953e-5
  ];
  const x = z;
  let y = x;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.00000000019;
  for (let j = 0; j < c.length; j++) {
    y += 1;
    ser += c[j]! / y;
  }
  return -tmp + Math.log(2.506628274631 * ser / x);
}

function incompleteGammaC(a: number, x: number): number {
  const gln = logGamma(a);
  let b = x + 1.0 - a;
  let c = 1.0 / 1.0e-30;
  let d = 1.0 / b;
  let h = d;
  for (let i = 1; i <= 100; i++) {
    const an = -i * (i - a);
    b += 2.0;
    d = an * d + b;
    if (Math.abs(d) < 1.0e-30) d = 1.0e-30;
    c = b + an / c;
    if (Math.abs(c) < 1.0e-30) c = 1.0e-30;
    d = 1.0 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1.0) < 3.0e-7) break;
  }
  return Math.exp(-x + a * Math.log(x) - gln) * h;
}

function incompleteGammaSeries(a: number, x: number): number {
  const gln = logGamma(a);
  let sum = 1.0 / a;
  let del = sum;
  for (let n = 1; n <= 100; n++) {
    del *= x / (a + n);
    sum += del;
    if (Math.abs(del) < Math.abs(sum) * 3.0e-7) {
      return sum * Math.exp(-x + a * Math.log(x) - gln);
    }
  }
  return sum;
}

export function chiSquarePValue(chiSq: number, df: number): number {
  if (chiSq < 0 || df < 1) return 0;
  const a = df / 2.0;
  const x = chiSq / 2.0;
  if (x < a + 1.0) {
    return 1.0 - incompleteGammaSeries(a, x);
  } else {
    return incompleteGammaC(a, x);
  }
}

export interface SimulationResult {
  totalSpins: number;
  results: { id: string; name: string; expected: number; actual: number; diff: number }[];
  chiSquare: number;
  pValue: number;
  isFair: boolean;
}
