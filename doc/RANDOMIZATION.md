# RANDOMIZATION

Winner selection is a **pure, standalone function** over a snapshot of the eligible pool. It uses browser cryptographic randomness. It is independent of animation, timing, pointer position, physics and frame rate.

## 1. What we claim (and don't)

- ✅ "Winner selection uses browser cryptographic randomness (`crypto.getRandomValues`)."
- ✅ "The wheel animation is cosmetic: the winner is chosen before the wheel moves."
- ❌ Never "perfectly random", "100% fair", "mathematically guaranteed random", "cannot be predicted by anyone".
- The honest guarantee: given a correct browser CSPRNG, each eligible entry is selected with probability exactly `weight / totalWeight` (integer arithmetic, no modulo bias).

## 2. Forbidden in the winner path

`Math.random()`, `Date.now()`/`performance.now()` as entropy, animation progress, pointer position, frame counters, DOM state, array position bias, "pick then verify visually" logic.
Enforce with a lint rule (no `Math.random` in `engine/random.ts`, `engine/selection.ts`, `hooks/useSpin.ts`) and a unit test that greps those files.

Visual-only variation (landing jitter inside the winner's slice, extra rotations, confetti) may use the same secure helper for simplicity but is drawn **after** the winner and cannot affect it.

## 3. RNG abstraction

```
interface RandomSource {
  nextUint32(): number          // uniform integer in [0, 2^32 − 1]
}
```

- Production: `createSecureSource()` backed by `crypto.getRandomValues`.
- Tests: scripted/seeded sources implementing the same interface (e.g. returns a queue of predetermined values) to exercise rejection and boundaries deterministically.
- All higher-level functions (`secureFloat`, `secureInt`, `selectWinner`, `shuffle`) take a `RandomSource` parameter defaulting to the shared secure instance.

### Buffered secure source
Calling `getRandomValues` for every number is correct but slower for 100k+ draws (fairness tool). Implementation spec:
- Allocate one `Uint32Array(1024)` (4 KB; the API limit is 65,536 bytes per call).
- `nextUint32()` returns `buf[i++]`; when `i === buf.length` refill with a single `getRandomValues(buf)` call and reset `i = 0`.
- Never reuse values; never seed from time.
- If `globalThis.crypto?.getRandomValues` is missing, `createSecureSource()` **throws** `RandomUnavailableError`; the UI disables spinning (no fallback).

## 4. Secure random float in [0, 1)

Use 53 bits (the full double mantissa):

```
hi = nextUint32() >>> 5        // top 27 bits
lo = nextUint32() >>> 6        // top 26 bits
float = (hi * 2^26 + lo) / 2^53     // exactly representable, uniform on k/2^53, never 1.0
```

Use floats only for **visual** parameters and statistics. Winner selection uses integers (see §7).

## 5. Modulo bias — why naive `x % n` is wrong

If you map a uniform value in `[0, M)` to `[0, n)` with `x % n` and `M` is not a multiple of `n`, the first `M mod n` outputs occur once more than the others.

Tiny example: one random **byte** (M = 256) mapped to 10 outcomes. `256 mod 10 = 6`, so outcomes 0–5 each appear 26 times and 6–9 appear 25 times. Probability 10.16% vs 9.77% — a visible, exploitable bias.

With 32-bit draws (M = 2³² = 4,294,967,296):
- n = 6 → `M mod 6 = 4` → 4 outcomes slightly favoured.
- n = 150 → `M mod 150 = 46` → 46 outcomes appear one extra time in 28,633,116 vs 28,633,115 (relative bias ≈ 3.5×10⁻⁸). Tiny, but there is no reason to accept any bias, and the fairness tool should be able to certify the algorithm is structurally unbiased.

## 6. Unbiased integer in [0, n) — rejection sampling

Spec for `secureInt(n, rng)` with integer `1 ≤ n ≤ 2^32`:

```
if n is not a safe integer ≥ 1 or n > 2^32 → throw RangeError
if n == 1 → return 0 (consume no randomness is acceptable; or consume one — be consistent)
limit = floor(2^32 / n) * n          // largest multiple of n ≤ 2^32 (use exact double arithmetic; 2^32 fits in a double)
loop (max 1000 iterations as a safety valve; throw if exceeded):
    x = rng.nextUint32()
    if x < limit → return x % n
    // else reject and redraw
```

Properties:
- Every value in `[0, limit)` is equally likely; `limit` is a multiple of `n`, so `x % n` is exactly uniform.
- Rejection probability = `(2^32 − limit) / 2^32 < n / 2^32` ≤ 50% worst case (n just over 2^31), typically ≈ 10⁻⁷ for n ≈ 150. Expected draws < 2.
- Worked check, n = 6: `limit = 4,294,967,292`; values 4,294,967,292…4,294,967,295 (four values) are rejected.
- Use `>>> 0` or `Number` carefully so values stay unsigned (`Uint32Array` already yields unsigned).

Limits: max entries 10,000; max total weight units 10,000 × 100,000 = 10⁹ < 2³², so one 32-bit rejection-sampled draw always suffices. If a future change exceeds 2³², extend with a two-word (64-bit via BigInt) rejection sampler — do not silently fall back to floats.

## 7. Winner selection

### 7.1 Data structure

```
PoolSnapshot {
  entryIds:   string[]            // length n, order == wheel order (pool order)
  unitWeights: Uint32Array (n)    // integer weight units, each ≥ 1
  cumulative:  Float64Array (n)   // inclusive prefix sums; cumulative[n−1] = total
  total:       number             // ≤ 2^32 − 1 (validated)
  allEqual:    boolean
}
```

`buildPool(entries, usedIds, mode)` filters to `enabled && weight > 0 && (not used in no-repeat)`, converts `weight → unitWeight = round(weight × 100)`, and builds the arrays. This is derived data, rebuilt on entry/setting changes, not per spin (but cheap enough to rebuild per spin if simpler).

### 7.2 Algorithm (cumulative weights + binary search)

```
if n == 0 → throw NoEligibleEntriesError
if allEqual → return secureInt(n)                    // same distribution, skips arrays
r = secureInt(total)                                 // uniform integer in [0, total)
// first index i such that cumulative[i] > r
lo = 0; hi = n − 1
while lo < hi:
    mid = (lo + hi) >>> 1
    if cumulative[mid] > r: hi = mid else lo = mid + 1
return lo
```

Because `r` and `cumulative` are exact integers, there is **no floating-point rounding** in the selection. Probability of index `i` = `unitWeight[i] / total` exactly.

Worked example (weights ×100): Alice 1, Bob 1, Charlie 3, David 1 → units 100, 100, 300, 100 → cumulative 100, 200, 500, 600, total 600.
`r ∈ [0,100)` Alice · `[100,200)` Bob · `[200,500)` Charlie · `[500,600)` David → Charlie 50%, others ≈ 16.67% each (Charlie is 3× each).

### 7.3 Why an integer path rather than `random float × total`
`floor(rand() × total)` or `rand() × total` compared with float prefix sums can (a) have non-uniform granularity for large totals, (b) land on `cumulative[n−1]` after rounding when `rand()` is close to 1, selecting a non-existent index. The integer approach eliminates both. If a float fallback is ever needed (non-integer weights beyond precision), clamp the result to the last index with positive weight and document it — but v1 must not need it.

## 8. Weight rules & edge cases

| Case | Behaviour |
|---|---|
| Weight is integer or decimal with ≤ 2 decimals within [0.01, 1000] | Valid; `unit = round(w × 100)` |
| More than 2 decimals | UI rounds to 2 decimals on blur; parser rounds and warns |
| Weight `0` | Entry is **excluded from the pool** (acts like disabled). Show a "0 weight" badge. Does not appear on the wheel. |
| Negative, `NaN`, `±Infinity`, non-numeric | **Invalid**: input rejected with message; CSV row error; never reaches `selectWinner` |
| `0 < w < 0.01` | Invalid (would round to 0); message "Minimum weight is 0.01" |
| `w > 1000` | Invalid; clamp message "Maximum weight is 1000" |
| Very large relative weights (e.g. 1000 vs 0.01) | Valid; the tiny entry is selectable (probability 1 in 100,000 relative). Wheel slice may be a sliver in proportional mode → suggest "equal slices" |
| Pool of size 1 | `secureInt(1)` → index 0; still animate |
| All weights zero / empty pool | Spin disabled with message; `selectWinner` throws if called |
| Total weight units > 2³² − 1 | Cannot occur under limits; if it does (corrupt storage), validation rejects the load |
| Duplicate names | Distinct entries (distinct ids); each has own probability |
| Disabled entries | Not in pool |
| No-repeat used entries | Not in pool until reset |

## 9. Shuffle (for "Shuffle order" button)

Fisher–Yates, in place, using `secureInt` for each swap:
```
for i from n−1 down to 1:
    j = secureInt(i + 1)
    swap(a[i], a[j])
```
Do not use `sort(() => rng − 0.5)` (biased and implementation-defined). Shuffle changes display order only; it never influences a subsequent spin's winner distribution.

## 10. Orchestration contract

`useSpin()`:
1. Reads store snapshot → `buildPool`.
2. `index = selectWinner(pool, secureSource)`.
3. `winnerId = pool.entryIds[index]`; map to layout slice index (pool order == layout order by construction).
4. Pass to `planSpin(...)`.
Nothing after step 2 may alter `index`. The result dialog displays `winnerId`'s name snapshot taken at step 3.

## 11. Security notes

- A browser CSPRNG is only as trustworthy as the browser/OS; do not make claims beyond that.
- Do not log winners before reveal; do not expose plan/winner on `window` in production builds (test hooks only in dev/test builds).
- Randomness is not "visible" to the user, so the UI should offer the Fairness Test (FAIRNESS.md) as transparency, with honest wording.

## 12. Acceptance checklist

- [ ] `secureInt` unit tests with scripted RNG prove rejection occurs exactly for `x ≥ limit`.
- [ ] Exhaustive small-M test: replace 32-bit with a tiny test source (e.g. 3-bit) in a parameterised variant to prove uniformity analytically.
- [ ] Weighted distribution within statistical tolerance (see TESTING.md).
- [ ] No `Math.random` in winner path (lint + test).
- [ ] Missing Web Crypto → spin disabled, no fallback.
