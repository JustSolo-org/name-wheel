# PERFORMANCE

Target: **150 names + 5–8 s spin + smooth animation + minimal React overhead**, i.e. ~60 FPS (frame interval ≤ ~16.7 ms) on a normal modern desktop/laptop, and a responsive page throughout.

## 1. Why this is easy if (and only if) work is split correctly

The expensive things (geometry, colours, text measurement, rasterising 150 labelled wedges) are **independent of rotation**. Do them once into a bitmap. Rotation is then a transform of an already-rasterised image. The animation loop becomes: *compute θ → write it → detect tick*.

## 2. Canvas vs 150 DOM slices

| Concern | 150 DOM/SVG slices | Cached canvas |
|---|---|---|
| Nodes | ~150–300 (+text) in the DOM, a11y tree noise | 1 element |
| Build/edit cost | Style recalc + layout + React reconcile of 150 children per edit | One rebuild of a bitmap (≤ 50 ms) |
| Text | Browser text layout per node, rotated text per node | `fillText` once per label at build |
| Memory | Node + style objects per slice; risk of 150 compositor layers if promoted | One bitmap (~16 MB at 2048² RGBA worst case, typically 4–9 MB) |
| Resize | Reflow of every slice | One rebuild |
| Per-frame rotation | Cheap *if* a single parent is rotated, but any child change invalidates | Cheap: transform on one layer |
| Scaling to 500–1000 | Degrades badly | Same per-frame cost |

Conclusion: canvas moves cost from "every edit/every frame" to "once per layout".

## 3. Work allocation

### 3.1 Before spinning (allowed to be slow, ≤ ~50 ms at n=150)
1. Build pool (filter, unit weights, cumulative array).
2. Compute geometry (`boundaries`).
3. Compute label strings, fitted font sizes, truncation (measure text once; cached by `font|text`).
4. Compute colours + text colours.
5. Render the wheel bitmap (cache) if the cache key changed.
6. **Select winner** (µs).
7. Build `SpinPlan` (target angle, rotations, duration).
8. Preallocate animator scratch state (no allocation afterwards).

Do (1)–(5) eagerly when entries change (debounced) so that pressing SPIN usually finds a valid cache; if dirty at spin time, rebuild synchronously before step 6 (the user already expects a tiny delay; keep ≤ 100 ms at n=150, ≤ 300 ms at n=1000).

### 3.2 During spinning (per frame budget: ≲ 1 ms JS)
Only:
1. Read time from the rAF timestamp argument.
2. `t = clamp((now − start)/duration, 0, 1)`; `θ = θ0 + Δ × ease(t)`.
3. Apply rotation (strategy A: one `style.transform` write; strategy B: `setTransform` + `drawImage`).
4. Advance tick detector: `idx = stepIndex(prevIdx, φ)`; if changed → fire tick (rate-limited), update pointer deflection, update live label text *only if index changed*.
5. Schedule next rAF unless finished.

Nothing else. No store reads, no React setState, no `getBoundingClientRect`, no `measureText`, no colour maths, no object literals/arrays/closures created per frame.

## 4. Rotation strategies

- **A – CSS transform on the cached canvas (default candidate):** the browser rasterises the canvas once and the compositor rotates the layer; main-thread cost ≈ nothing. Use `will-change: transform`, `transform: translateZ(0)` is unnecessary on modern browsers; set `contain: layout paint size`. Rotation string per frame is a tiny short-lived string — acceptable; verify no GC sawtooth growth.
- **B – `drawImage` per frame:** `ctx.setTransform(1,0,0,1,0,0); clearRect; translate(c,c); rotate(θ); drawImage(cache,-c,-c)` on a visible canvas; costs a full-canvas blit per frame (cheap on GPU-accelerated canvas, but can be CPU-bound on some devices).
- The benchmark (§7) runs both at n=10/150/1000 on target devices and sets the default. Both implement `setRotation(θ)`.
- Ensure the wheel's visible size is not enormous (cap CSS diameter ≈ 960 px; backing store ≤ ~4 M px).

## 5. React rules

- No state/prop that changes per frame. No `useEffect` fed by θ.
- The `WheelStage` component must not re-render during the spin (verify with React Profiler: **0 commits** between `spinning` start and `landed` apart from the 1–2 phase commits).
- While spinning, side-panel inputs are disabled; the entry list is virtualised; the list does not subscribe to the phase beyond a boolean `locked`.
- Heavy panels (History, Fairness, Settings) unmounted or hidden (`display:none`) mid-spin if not visible.
- Memoise row components by id; pass stable callbacks (`useCallback` or store actions).
- Avoid layout thrash: no reads of layout properties inside the loop; the pointer's deflection uses transform only.

## 6. Memory & GC

- Typed arrays for `boundaries` (Float64Array), `unitWeights` (Uint32Array), `cumulative` (Float64Array).
- One reusable cache surface; reuse when size unchanged.
- Animator holds fixed fields (`startTime, duration, theta0, delta, prevIdx, lastTickTime`) — no per-frame objects.
- Do not use `Array.prototype.map/filter/slice` inside the loop.
- Fairness/benchmark use preallocated `Float32Array`s for samples.
- Check in DevTools Memory/Performance: heap flat during spin; minor GC events rare (≤ 1–2 per spin).

## 7. Benchmark harness (dev-only, `?debug=1` or Ctrl+Shift+D)

Test matrix: **10, 50, 100, 150, 500, 1000** names (generated names like "Name 0001", realistic length mix incl. long and emoji names) × rotation strategies A/B × DPR (1, 2).

Per run (automated, ~6 s spin, sound off, plan with fixed seed for repeatability):

| Metric | How |
|---|---|
| Layout/build time | `performance.now()` around `buildLayout + labels + colours` (repeat 5×, report median) |
| Cache render time | `performance.now()` around bitmap build (median of 5) |
| Frame intervals | In the rAF callback, store `now − prevNow` into a **preallocated `Float32Array`** (index counter; no push) |
| Per-frame JS time | `performance.now()` at callback start/end into a second preallocated array |
| FPS (approx.) | `1000 / mean(frameInterval)`; also p50/p95/p99 interval; % of frames > 20 ms (dropped/jank), longest frame |
| Spin duration | measured vs planned (should differ < 1 frame) |
| Long tasks | `PerformanceObserver({type:'longtask'})` count during spin |
| Memory | Chrome only: `performance.memory.usedJSHeapSize` before/after (non-standard; label as approximate); `performance.measureUserAgentSpecificMemory()` only if cross-origin isolated. Otherwise show "n/a" |
| React commits | Optional dev counter via `<Profiler>` around WheelStage; must be 0 during spin |

Output: table in the debug panel + "Copy as JSON/Markdown". Overlay of live FPS is dev-only and itself must be cheap (update text at ≤ 4 Hz).

Note rAF is capped to display refresh (60 or 120 Hz...). Report `refresh ≈ median interval` and judge budgets relative to it (60 Hz: ≤ 16.7 ms, 120 Hz: ≤ 8.3 ms).

## 8. Performance budgets (reference: mid-range laptop, integrated GPU, Chrome stable, DPR 1–2)

| Metric | n=150 target | n=1000 target |
|---|---|---|
| Wheel layout + labels + colours | ≤ 10 ms | ≤ 40 ms |
| Bitmap render | ≤ 40 ms | ≤ 250 ms |
| Per-frame JS during spin | ≤ 1 ms (A) / ≤ 3 ms (B) | same |
| Frame interval p95 | ≤ 18 ms (60 Hz) | ≤ 20 ms |
| Dropped frames (> 20 ms) | < 1% | < 3% |
| React commits during spin | 0 | 0 |
| JS heap growth during spin | < 2 MB | < 2 MB |
| Time to interactive (cold, fast network) | < 2 s | — |
| JS bundle (gz) | ≤ 150 KB | — |

**Success** = all rows met on the reference machine, and a recorded Chrome Performance trace of a 150-name spin shows: green frames only, scripting ≪ 16 ms, no layout/style recalc per frame, no long tasks.

## 9. Chrome DevTools procedure

1. Open the production build (`vite preview`), incognito, extensions off, laptop on power.
2. **Rendering tab**: enable *Frame Rendering Stats* (FPS meter); enable *Paint flashing* (the wheel must not flash during A; for B it flashes the canvas only) and *Layer borders*.
3. **Performance tab**: set CPU throttle 4× for a stress check; click Record; press SPIN; stop after landing.
4. Inspect the **Frames** lane: no red/partially presented frames. **Main** lane: tiny per-frame tasks (`Animation Frame Fired`), no `Recalculate Style`/`Layout` per frame; GPU lane busy lightly.
5. **Memory** checkbox: JS heap should be flat; no sawtooth of large GC.
6. **Layers panel** (More tools → Layers): wheel is one composited layer; memory estimate reasonable.
7. **React DevTools Profiler**: record a spin; commits should be at start and end only.
8. **Lighthouse/Performance Insights** for load; check bundle in `vite build` report or `source-map-explorer`.
9. Test on: 60 Hz laptop, 120/144 Hz monitor, a mid-range Android phone, an iPhone Safari; record results in `docs`/PR.

## 10. Troubleshooting matrix

| Symptom | Likely cause | Fix |
|---|---|---|
| Janky spin only at start | Cache rebuilt at spin time / font load | Pre-build on entry change; wait for `fonts.ready` |
| Per-frame `Layout` events | Reading layout props or changing text/size in loop | Remove; update live label only on index change; use transform only |
| Blurry wheel | DPR ignored / CSS-scaled bitmap | Rebuild at `cssSize × dpr` |
| Sawtooth heap | Allocations in loop (strings, arrays, closures) | Hoist/reuse; avoid template strings except the single transform string |
| Tick audio stutters | Creating nodes per tick, no rate limit | Pre-render buffer, cap tick rate, `AudioBufferSourceNode` per tick only (cheap) |
| Typing in textarea laggy at 500+ names | Parse/rebuild on every keystroke | Debounce; incremental parse; virtualised list |
| Resize jank | Rebuild on every ResizeObserver callback | Debounce; CSS-scale in between |
| Slow on 1000 names | Label measurement | Cache widths; compact/none labels tier D |

## 11. Anti-patterns — the implementation must NOT do

```
DO NOT:
- render wheel slices as 150 (or more) DOM nodes
- update React state every animation frame (or put θ in React state/context/store)
- use Math.random() for winner selection (or anywhere on the winner path)
- derive the winner from the final pointer position, timing or physics
- calculate geometry (angles, boundaries) every frame
- measure text (measureText / getBoundingClientRect) every frame
- generate colours (or parse CSS colours) every frame
- recompute labels/truncation every frame
- redraw 150 wedges + text each frame
- write localStorage during the spin or per frame (persist only debounced, on committed changes)
- run expensive effects on every frame (box-shadow/filter/blur changes, SVG filters, backdrop-filter on the wheel)
- create objects/arrays/closures/promises in the animation loop
- use setInterval/setTimeout to drive the animation (use rAF + timestamps)
- use CSS transitions/keyframes whose end state is not exactly θ_final
- call console.log in the loop in production
- run the fairness simulator on the main thread without yielding
- let a dropped frame change the outcome or the duration (animation is time-based)
- keep animating hidden tabs
```

## 12. Effects budget (winner celebration)
Confetti: ≤ 80 particles, ≤ 1.5 s, own canvas, starts after landing, pooled typed arrays, stops its own rAF when finished, disabled under reduced motion. No full-screen blur/filters. Winner dialog opens with CSS opacity/transform transition only.
