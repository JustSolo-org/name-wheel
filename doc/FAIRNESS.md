# FAIRNESS

An in-app **Fairness Test** lets users (and developers) simulate many selections and inspect the distribution. It runs the **exact production selection function** with no wheel animation.

## 1. Purpose and honest limits

- Purpose: detect *obvious* implementation problems (bias, off-by-one, weight mishandling, position bias) and increase transparency.
- Limit (must be stated in the UI): **statistical testing can reveal gross problems but cannot prove perfect randomness.** A passing result means "no evidence of a problem in this sample", not "proven fair".
- A correct generator still fails a 5%-level test about 1 time in 20. The UI explains this and offers "Run again".

## 2. Inputs

- Source: the **current eligible pool** (names, weights, enabled/used states respected) — or a synthetic pool (N equal entries) via "Test with N names" for large-scale checks.
- Spin count presets: **1,000 · 10,000 · 100,000** (advanced: custom up to 1,000,000; warn about time).
- Mode: *Current weights* / *Treat all as equal* (to validate the equal path).
- Button: **Run simulation**; **Cancel** while running.

## 3. Execution rules

- Calls `selectWinner(poolSnapshot, secureSource)` directly — the **same function** the spin uses (import, don't re-implement).
- Does not touch the wheel, animation, history, no-repeat state, or localStorage. It operates on a snapshot (in no-repeat mode it simulates single independent draws from the current eligible pool, not sequential removal; state this in the UI).
- Counts in a preallocated `Uint32Array(n)`.
- **Non-blocking:** process in chunks (e.g. 5,000–20,000 draws per chunk) and yield with `setTimeout(0)`/`scheduler.yield()` or `requestIdleCallback`; update progress ≤ 10 Hz. Optional Web Worker for ≥ 1M draws (the worker imports the same module; the secure source is available in workers).
- Peak cost: 100k draws ≈ tens of ms; no concern for UI if chunked.
- UI locked from starting a spin while the fairness test runs (or the test cancelled when a spin starts).

## 4. Outputs

Summary header: spins, entries, mode, duration (ms), chi-square statistic, degrees of freedom, p-value, verdict text.

Per-entry table (sortable, virtualised for large n):

| Column | Meaning |
|---|---|
| Name | Entry name |
| Weight | Weight (and share % of total) |
| Wins | Observed count `O_i` |
| Expected prob. | `p_i = w_i / W` |
| Actual prob. | `O_i / N` |
| Expected count | `E_i = N × p_i` |
| Deviation | `O_i − E_i` and percentage-points difference `(O_i/N − p_i)` |
| z-score | `(O_i − E_i) / sqrt(N p_i (1 − p_i))` |

Visualisations (cheap): horizontal bar chart of actual vs expected (canvas or div bars; for n > 100 show a histogram of z-scores plus the 10 largest absolute deviations). No chart library.

Verdict wording (examples):
- p ≥ 0.01: "No evidence of bias in this sample."
- 0.001 ≤ p < 0.01: "Slight deviation. Run again — this happens by chance fairly often."
- p < 0.001: "Large deviation. Re-run; if it persists, report a bug."
Never "proves fair/random".

## 5. Chi-square goodness-of-fit

For `k` entries with `p_i > 0`, `N` draws, observed `O_i`, expected `E_i = N p_i`:

```
χ² = Σ (O_i − E_i)² / E_i          df = k − 1
p-value = P(χ²_df ≥ χ²) = Q(df/2, χ²/2)       // regularised upper incomplete gamma
```

Validity rule: require `E_i ≥ 5` for all i (rule of thumb). If violated, show warning "Too few expected wins per entry (n=… spins=…). Increase spins or pool entries into bins" and still compute but mark "unreliable". Zero-weight/disabled entries are excluded from k.

Equal-weight special case: `E = N / k` for all entries (the classical test). Weighted case uses `p_i = w_i/W` (the same test applies).

### p-value implementation (pure, in `stats.ts`; no dependency)
- `Q(a, x)`: if `x < a + 1` use series expansion for `P(a,x)` and return `1 − P`; else use Lentz's continued fraction for `Q` directly. Use `lgamma` via Lanczos approximation. Convergence: ≤ 200 iterations, ε = 1e-12.
- For very large df (>1000) results must remain stable; test.
- Reference checks (critical values at p = 0.05): df=1 → 3.841; df=2 → 5.991; df=5 → 11.070; df=10 → 18.307; df=20 → 31.410; df=99 → ≈123.225; df=149 → ≈178.485. Implementation must return p within 1e-3 of 0.05 for these.

### Supplementary checks (cheap, optional but recommended)
1. **Position bias:** chi-square on the count of wins grouped by slice index quartile (catches systematic first/last-slice bias independent of weights).
2. **Serial independence:** for equal weights, count pairs (winner_t, winner_{t+1}); verify "same as previous" frequency ≈ `Σ p_i²` using a z-test.
3. **Max deviation:** report the largest |z| across entries. Simple flagging rule: with up to ~1000 entries, a correct generator will almost never produce |z| > 4.5 (two-sided tail ≈ 7×10⁻⁶ per entry), so flag |z| > 4.5 as "investigate" and treat 3 < |z| ≤ 4.5 as normal for large pools (many comparisons make moderate z-scores expected).
These are sanity checks; they do not turn the tool into a randomness certification.

## 6. Developer self-test ("known-bad" generators)
In the debug panel, a dropdown of **intentionally flawed** selectors to prove the tool works:
- `Math.random()`-based modulo of a tiny range (e.g. mapping a byte to 10 outcomes with `% 10`) → detectable at ~100k–1M spins.
- Weight-skewed selector (adds +2% to index 0).
- First-slice bias (retry once if winner is index 0 with p=0.02).
Dev-only, excluded from production bundle (dynamic import behind `import.meta.env.DEV`).

## 7. UI placement & copy
- Entry point: footer link "Run a fairness test" and Settings → About/Trust.
- Panel intro: "Simulates many selections using the same algorithm as the wheel, without animation."
- Required disclaimer near results: "Statistical tests can detect obvious problems but can't prove perfect randomness."
- Winner selection statement: "Winner selection uses browser cryptographic randomness."
- Export: "Copy results as CSV/JSON" (counts, expected, deviation, parameters, timestamp, user agent).

## 8. Accessibility
Progress with `role="progressbar"`; results table is a real `<table>` with headers; verdict in `aria-live="polite"`; charts have text alternatives (the table). No colour-only encoding (use icons/text for over/under).

## 9. Acceptance criteria
- [ ] Runs 100k spins on 150 entries without freezing the UI (frames stay < 50 ms during run).
- [ ] Uses `selectWinner` imported from production module (verified by test that spies on it).
- [ ] χ², df, p-value correct against reference values.
- [ ] Biased demo generators are flagged at documented spin counts; production selector passes repeated runs (nightly 10⁷-draw job with p > 1e-6 criterion).
- [ ] Weighted pool results compare against `w_i/W`; zero-weight and disabled entries excluded.
- [ ] Disclaimer text present.
