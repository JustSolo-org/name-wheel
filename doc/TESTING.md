# TESTING

## 1. Strategy

| Layer | Tool | Scope |
|---|---|---|
| Unit (pure engine) | Vitest (Node env) | `random`, `selection`, `geometry`, `spinPlan`, `palette`, `labelLayout`, `stats`, `csv`, `text` |
| Engine integration | Vitest + fake clock/rAF (jsdom or Node) | `animator`, `WheelEngine` with a stubbed renderer |
| Component/UI | Vitest + Testing Library + user-event (jsdom) | Entry panel, import dialog, result dialog, settings, history |
| E2E | Playwright (Chromium, Firefox, WebKit; mobile viewport) | Full flows, persistence, visual landing, perf smoke |
| Accessibility | `@axe-core/playwright` + manual checklist | See ACCESSIBILITY.md |
| Performance | Dev benchmark harness + Playwright trace smoke | See PERFORMANCE.md |

Principles: test the **pure core exhaustively** (it is where correctness lives); keep UI tests behavioural; deterministic tests use an **injected RNG** and a **fake clock**; statistical tests use thresholds so lax that a correct implementation essentially never fails (p < 10⁻⁶ failure rule), never a flaky 5% threshold.

Coverage goals: `engine/pure` ≥ 95% lines/branches; stores ≥ 85%; components ≥ 70%; E2E covers every acceptance criterion in ROADMAP.

## 2. Randomisation tests

| Test | Method | Pass criterion |
|---|---|---|
| `secureFloat` range | 1e6 draws with real source | All in [0,1); never 1; min/max sane |
| `secureFloat` resolution | Scripted source: hi=max, lo=max → value | `(2^53−1)/2^53` < 1 |
| `secureInt` range | n ∈ {1,2,3,6,10,150,1000,2^31+1,2^32}; many draws | All in [0,n) |
| `secureInt` argument validation | n=0, −1, 1.5, NaN, 2^32+1 | Throws `RangeError` |
| Rejection sampling | Scripted source returning values ≥ limit then valid | Rejects exactly values ≥ `limit`; returns `x % n` of first accepted; consumed count correct |
| Boundary values | Source returns 0, limit−1, limit, 2^32−1 for n=6 | 0→0, limit−1→(limit−1)%6, limit→rejected, 2^32−1→rejected |
| Bias proof (tiny model) | Parameterised sampler with M = 8 or 16 outputs, enumerate all M inputs | Each output count identical across [0,n) (exact uniformity) |
| Loop safety | Source that always returns ≥ limit | Throws after max iterations (no hang) |
| Uniformity (statistical) | n=6, 600k draws; chi-square | p > 1e-6 |
| Uniformity at awkward n | n=150, 1.5M draws | p > 1e-6 |
| Weighted selection exactness | Scripted source, weights 1,1,3,1 (units 100,100,300,100): r values 0,99,100,199,200,499,500,599 | Alice, Alice, Bob, Bob, Charlie, Charlie, David, David |
| Weighted distribution | 600k spins with 1,1,3,1 | Observed within 5σ of 1/6,1/6,1/2,1/6 |
| Zero weights | Pool builder with weight 0 | Entry never selected; absent from pool; all zero → `NoEligibleEntriesError` |
| Invalid weights | −1, NaN, Infinity, "abc", 0.001, 1001 | Rejected at validation; never reaches selector |
| Huge weights | 1000 vs 0.01 | Pool valid; total units ≤ 2^32; tiny entry selectable with scripted source |
| Rounding | 0.005 → rejected; 0.015 → unit 2 (documented rounding) | As specified |
| Single entry | n=1 | Returns 0 |
| allEqual shortcut | Equal weights | Same distribution as weighted path (chi-square on both) |
| Shuffle | n=4, 240k shuffles | All 24 permutations ≈ equal (chi-square, df=23) |
| No `Math.random` | Test greps source of winner-path files and/or stubs `Math.random` to throw during selection | No call occurs |
| Missing crypto | Delete `globalThis.crypto` in test | `createSecureSource` throws; `useSpin` surfaces disabled state; no fallback |

## 3. Geometry tests

Use degrees helper in tests only; engine uses radians.

| Test | Expected |
|---|---|
| n=1 | boundaries `[0, TAU]`; any θ valid |
| n=2 | boundaries `[0, π, TAU]`; winner0 centre-landing residue 270°, winner1 90° (P=0) |
| n=3 | centres 60°,180°,300°; residues 300°,180°,60° |
| n=4 | residue for i=0 is 315° |
| n=150 equal | width 2.4°; i=0 residue 358.8°; i=74 residue 181.2°; i=149 residue 1.2° |
| Proportional | weights 1,1,3,1: widths 60°,60°,180°,60°; boundaries `0,60,120,300,360` |
| Boundaries exactness | `boundaries[n] === TAU` for n ∈ {1..2000} incl. awkward weights |
| Monotonic boundaries | strictly increasing |
| `indexAtAngle` | For every slice: start→i, just below end→i, end→i+1 (end of last → clamps to n−1 or wraps by contract), 0→0, TAU−ε→n−1 |
| `mod` helper | negative, large (±1e6), exactly TAU → 0 |
| Wrap-around | θ_0 = 359.9°, winner 0 → `delta_min` correct, `Δ ≥ K×TAU` |
| Plan correctness (property) | For random n∈[1,1000], random weights, random winner, random θ_0 ∈ ℝ (incl. negative/huge), P ∈ {0, π/2}, random jitter u: `indexAtAngle(mod(P−θ_final,TAU)) === winner` (10⁵ cases) |
| Margin | Landing φ_t always in `[start+margin·w, end−margin·w]` |
| Hit-test inverse | `hitTest` of slice centre at θ returns slice for random θ |
| Colour determinism | Same inputs → identical colours; first/last differ for n ∈ 2..300 |
| Label fitting | Font size monotone with n; tier thresholds produce expected label mode at 30/31/80/81/150/151 |

## 4. Animation tests (fake clock + manual rAF stepping)

Provide the animator with injected `now()` and `requestFrame()` so tests can step frames deterministically.

| Test | Verification |
|---|---|
| Correct target | After stepping to t ≥ duration, θ === `thetaFinal` (exact assignment) |
| Winner under pointer | For n ∈ {1,2,3,7,30,31,80,81,150,500,1000} × every winner index: assertion I4 |
| Monotonic | Step with irregular frame times (16, 33, 8, 200 ms…): θ never decreases |
| No overshoot | Max θ over run ≤ thetaFinal |
| Duration | Landing frame within 1 frame of planned duration; heavy stalls still end at first frame after duration |
| Dropped frames | 10 fps and 144 Hz stepping give same final state |
| Skip | `skip()` mid-spin lands immediately at `thetaFinal`; emits exactly one `landed` |
| Cancel/dispose | No further callbacks; no `landed`; no commit; rAF cancelled |
| Rapid repeated spins | Second `play()`/`spin()` while spinning is rejected; only one rAF scheduled; `event.repeat` ignored |
| Tick events | Boundaries crossed count equals analytic expectation (compute crossings from θ trajectory); never more than one `tick` emit per frame |
| Hidden tab | Single huge time jump → lands, no loop of catch-up frames |
| Resize during spin | Call `resize()` mid-run: θ trajectory and final slice identical to control run |
| Entry mutation during spin | Store rejects; plan unchanged; I3 holds |
| Reduced motion | Plan K=0, short duration, same winner; no tick/flap/confetti emitted |
| Allocation guard | Heap sampled (Node `--expose-gc`) over 10k simulated frames: growth < threshold |
| Winner independence | Same RNG script with different frame timings/durations/resizes ⇒ same winner id |

## 5. UI tests (Testing Library)

| Area | Cases |
|---|---|
| Add names | Pasting `Alice\nBob\nCharlie\nDavid` → 4 rows; blank lines/whitespace ignored; trims; Ctrl+Enter adds |
| Duplicates | Adding "Alice" twice → two rows with distinct ids, duplicate badge |
| Edit | Inline edit via Enter saves, Esc cancels; empty name rejected |
| Delete | Removes row; wheel pool updates; undo restores |
| Weights | Valid input accepted; invalid shows error & value unchanged; weight 0 badge |
| Enable/disable | Disabled entries excluded from pool count |
| Reorder | Move up/down changes order; keyboard works |
| Search | Filters list only; wheel unaffected; count shown |
| CSV import | Header/no header; weights; quoted commas; semicolon/tab delimiter; BOM; errors per row with line number; append vs replace; undo |
| Persistence | After add/edit/settings/history, reload (re-mount with same storage) restores; corrupt JSON → defaults + toast; quota error → notice, app still works |
| History | Entry appears only after reveal; numbering increases; clear vs reset counter; cap at 500 |
| Remove winner | Dialog button removes entry; undo toast restores |
| No-repeat | Winner leaves pool, stays in list with badge; pool empties → prompt; reset restores; deleting used entry cleans `usedIds`; weights respected among remaining |
| `afterSpin: remove` | Winner auto-removed after reveal |
| Spin gating | Spin disabled for empty pool / while spinning; reasons displayed |
| Lock during spin | Inputs disabled; programmatic edits rejected |
| Theme | Light/Dark/System switch sets `data-theme`; persists |
| Reduced motion | Mocked `matchMedia` → reduced plan |
| Sound | Toggle persists; AudioContext created only after gesture (mock) |
| Dialog a11y | Focus moves into dialog, returns to Spin button on close, Esc closes |
| React profiler | Mount `WheelStage` with Profiler, run fake-clock spin → commit count ≤ 2 |

## 6. E2E (Playwright)

- **Happy path:** load, paste names, spin (with test hook to fast-forward time), dialog shows a winner that is present in the list.
- **Visual landing:** with the dev/test hook exposing `{winnerIndex, thetaFinal}`, read the CSS transform after landing, compute the slice under the pointer using only DOM/CSS math, and assert it equals the winner (independent verification of the render path).
- **Persistence:** reload preserves entries/settings/history.
- **Responsive:** viewports 320×640, 375×812, 768×1024, 1280×800, 1920×1080: no horizontal scroll, spin works, wheel visible.
- **Large:** 150 and 1000 names: build time budget, spin completes, no long tasks > 100 ms during spin, UI responsive (can click Skip).
- **Cross-browser:** Chromium/Firefox/WebKit.
- **Resize mid-spin:** change viewport; result unchanged.
- **Offline:** after load, no network requests occur during any flow (Playwright request listener assertion).

### Test hooks (dev/test builds only; stripped in production)
`window.__wheelTest = { setRandomSource(src), setClock(clock), getLastPlan(), fastForward(ms) }`, guarded by `import.meta.env.MODE !== 'production'`. A CI check ensures the symbol is absent in the production bundle.

## 7. Fairness meta-tests
- The Fairness tool run on a deliberately **biased** generator (e.g., `x % n` with a tiny modulus, or weights skewed by 2%) must produce a failing chi-square at 100k spins (proves the tool can detect problems).
- The tool run on the production selector must pass.
- `stats.ts` verified against known critical values (see FAIRNESS.md §5).

## 8. CI pipeline
1. `tsc --noEmit` (strict) 2. ESLint (incl. banned-API rules) 3. Prettier check 4. Vitest with coverage thresholds 5. Build 6. Bundle-size check (≤ 150 KB gz) 7. Playwright (3 browsers, sharded) 8. axe checks 9. Production-bundle grep (no `__wheelTest`, no `Math.random` in winner modules).
Nightly: larger statistical runs (10⁷ draws), performance smoke on CI hardware (informational; thresholds relaxed since CI hardware varies).

## 9. Manual QA checklist (pre-release)
- Spin 20× at n=2, 3, 7, 150, 500: pointer ends inside highlighted winner slice every time.
- 150-name Chrome Performance trace meets PERFORMANCE §8.
- Mobile Safari + Android Chrome: smooth, audio unlock works, layout correct.
- Screen reader pass (NVDA/Windows, VoiceOver/macOS+iOS, TalkBack).
- High-contrast/forced-colors check; 200% and 400% zoom; keyboard-only run.
- Disable localStorage; private mode; corrupted storage.
- Slow device: CPU throttle 6× still lands correctly (time-based).
