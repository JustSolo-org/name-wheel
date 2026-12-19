# WHEEL_ENGINE

Geometry, target-angle mathematics, rendering cache, labels, colours and large-N behaviour. Everything here is implementable without guessing.

## 1. Coordinate conventions (read first)

- **Angles are radians.** `TAU = 2π`.
- **Wheel-local angle φ** is measured **clockwise from 12 o'clock** (the top of the wheel). φ = 0 is straight up, φ = π/2 is 3 o'clock, φ = π is 6 o'clock, φ = 3π/2 is 9 o'clock.
- **Rotation θ** is how far the wheel has been rotated **clockwise** from its drawn position. CSS `rotate(θ rad)` and Canvas `ctx.rotate(θ)` are both clockwise-positive on screen (y-axis down), matching this.
- **Pointer angle P** is the *screen* angle of the pointer, clockwise from 12 o'clock. Default **P = 0** (pointer at the top). A right-side pointer would be `P = π/2`. All formulas below take P as a parameter.
- A point at local angle φ appears at screen angle `φ + θ`. Therefore the local angle currently under the pointer is:

```
φ_under_pointer = mod(P − θ, TAU)
mod(x, TAU) = ((x % TAU) + TAU) % TAU        // always in [0, TAU)
```

- **Canvas drawing offset:** Canvas `arc()` uses 0 = 3 o'clock, clockwise. When drawing the wheel bitmap, convert: `canvasAngle = φ − π/2`. This single constant is the *only* place the offset appears.
- Because θ increases clockwise, the angle under a fixed pointer **decreases** over time → slice indices under the pointer **decrease** during a spin (index 0 → n−1 wrap happens at φ = 0 / 2π). Tests must account for this direction.

## 2. Slice geometry

Inputs: pool of `n ≥ 1` eligible entries (in wheel order), `sliceMode`.

- **Equal mode:** `width_i = TAU / n`.
- **Proportional mode:** `width_i = TAU × unitWeight_i / totalUnits`.
- Boundaries (stored in a `Float64Array(n + 1)`):

```
start_0 = 0
start_{i+1} = start_i + width_i
boundaries[n] = TAU          // force exactly TAU to kill accumulated float error
```

Derived values:

```
start_i  = boundaries[i]
end_i    = boundaries[i + 1]
center_i = (start_i + end_i) / 2
width_i  = end_i − start_i
```

Use cumulative **units** for proportional mode (`boundaries[i] = TAU × cumUnits[i] / totalUnits`) to avoid accumulating float error from repeated adds.

**Slice index lookup** (for ticks, live label, verification): `indexAtAngle(φ)`: binary search for the largest `i` with `boundaries[i] ≤ φ`, clamped to `[0, n−1]`. In the animation loop, prefer the incremental form: starting from the previous index, step ±1 while the angle has left the current slice (usually 0–1 steps per frame) — O(1), no allocation.

Single entry (`n = 1`): one slice spanning `[0, TAU)`; everything below still works (the pointer is always inside it).

## 3. Target-angle calculation

### 3.1 Landing point inside the winner's slice
The animation must end with the pointer strictly inside the winner's slice, away from the boundary.

```
margin = jitterMargin(n)                     // fraction of width kept clear on each side (table below)
u      = secureFloat()                       // drawn AFTER winner selection (visual only)
φ_t    = start_w + width_w × (margin + u × (1 − 2 × margin))      // w = winner index
```

| Pool size n | Landing rule | `margin` |
|---|---|---|
| 1–80 | random point in slice | 0.10 (lands in middle 80%) |
| 81–150 | random point in narrower zone | 0.25 (middle 50%) |
| 151–360 | near centre | 0.40 (middle 20%) |
| > 360 | exactly the centre | 0.50 (`u` ignored) |

Rationale: with many slices, a random offset near an edge looks ambiguous even though it is mathematically correct. Edge-ambiguity must never be a visual question.

### 3.2 Rotation needed
We need `φ_under_pointer == φ_t` at the end:

```
θ_target_mod = mod(P − φ_t, TAU)            // the residue θ_final must have, mod TAU
θ_0          = current rotation (any real, typically normalised to [0, TAU))
delta_min    = mod(θ_target_mod − mod(θ_0, TAU), TAU)    // forward (clockwise) distance in [0, TAU)
K            = number of full extra rotations (ANIMATION.md: rotations rule), integer ≥ 2
Δ            = K × TAU + delta_min          // total clockwise travel, always ≥ K×TAU
θ_final      = θ_0 + Δ
```

Check: `mod(P − θ_final, TAU) = mod(P − θ_0 − delta_min, TAU) = φ_t` ✔ (since `θ_0 + delta_min ≡ θ_target_mod`).

After landing, normalise: `θ_rest = mod(θ_final, TAU)`; set the engine rotation to `θ_rest` (visually identical). This keeps numbers small and avoids precision drift over thousands of spins.

### 3.3 Worked examples (P = 0, equal slices, degrees for readability)

| n | winner i | slice [start,end) | centre | `θ_final mod 360°` for centre landing (= −centre mod 360) |
|---|---|---|---|---|
| 2 | 0 | [0°,180°) | 90° | 270° |
| 2 | 1 | [180°,360°) | 270° | 90° |
| 3 | 0 | [0°,120°) | 60° | 300° |
| 3 | 1 | [120°,240°) | 180° | 180° |
| 3 | 2 | [240°,360°) | 300° | 60° |
| 4 | 0 | [0°,90°) | 45° | 315° |
| 150 | 0 | [0°,2.4°) | 1.2° | 358.8° |
| 150 | 74 | [177.6°,180°) | 178.8° | 181.2° |
| 150 | 149 | [357.6°,360°) | 358.8° | 1.2° |

Sanity check n=2, i=0: rotating the wheel 270° clockwise moves local 90° (3 o'clock) to 360° = 12 o'clock ✔.
First-slice and last-slice are the wrap-around cases: the residue `mod(P − φ_t, TAU)` handles them with no special code. A winner in slice 0 with centre 1.2° produces residue 358.8°, i.e. "almost a full turn" — correct.

### 3.4 Verification (assert in dev, test always)
After computing the plan: `indexAtAngle(mod(P − θ_final, TAU)) === winnerIndex`. At landing (animator's last frame) assert again using the actual stored θ. Failing this indicates a bug in plan or layout version mismatch (invariant I3/I4).

Floating-point: with θ up to ~100 rad, double precision error ≈ 1e-14 rad, versus the smallest allowed margin (n=1000 centre landing: half-width ≈ 0.0031 rad). No tolerance fudging needed; do **not** add epsilon hacks to hide logic bugs.

### 3.5 Changing P or layout after the plan
Plans bind to `(layoutVersion, P)`. If either changes (resize does not change them), the plan is invalid. Since the UI locks during a spin, this should never happen; if it does, discard the plan, snap to a freshly computed `θ_final` for the **same winner entry id**, and show the result.

## 4. Rendering cache

### 4.1 What is cached
A single bitmap of the entire wheel (slices, dividers, labels, rim) at `cssSize × dpr` pixels. The hub, pointer, live label and shadows that don't rotate are separate DOM/CSS elements (not part of the bitmap).

### 4.2 Cache key
`(layoutVersion, cssSize, dpr, themeId, densityTier, fontFamily, labelMode, sliceMode)`. Rotation, time and hover state are never part of the key. Changes to any element rebuild the bitmap **once**.

### 4.3 Build procedure (outside the animation loop)
1. Compute `size = floor(cssSize × dpr)` (cap total pixels at ~4 M px ≈ 2048²; reduce effective dpr beyond that).
2. Create/reuse the cache surface (`OffscreenCanvas` if available, else a detached `<canvas>`); resize only when size changed.
3. Translate to centre, radius `R = size/2 − rimPad`.
4. For each slice `i`: set `fillStyle = colors[i]`, `beginPath(); moveTo(0,0); arc(0,0,R, a0, a1); closePath(); fill()`, where `a0 = start_i − π/2`, `a1 = end_i − π/2`. To prevent hairline seams between adjacent wedges, extend each wedge's `a1` by a tiny overlap (≈ 0.25 device px / R) or follow with a same-colour hairline stroke; the last wedge ends at exactly the first's start.
5. Draw dividers only when the tier says so (§7).
6. Draw labels (§5).
7. Draw rim/inner ring (flat or lightly shaded depending on tier).
8. Mark cache valid; engine presents it (move into visible canvas by `drawImage` once, or draw directly into the visible canvas for strategy A).

Time budgets: n=150 ≤ 50 ms, n=500 ≤ 150 ms, n=1000 ≤ 300 ms on the reference machine. Debounce rebuilds during typing/resizing (~120–150 ms) and show the previous bitmap meanwhile (scaled by CSS).

### 4.4 Resize
`ResizeObserver` on the wheel container → compute `cssSize = floor(min(width, height))` clamped to `[240, 960]`. Immediately apply new CSS size (bitmap scales, slightly soft), then rebuild the bitmap at the new size after debounce (or at spin end if mid-spin). Rotation θ is in radians and independent of pixel size, so **resizing never changes the winner or the landing slice**.

### 4.5 DPR
Read `window.devicePixelRatio` on build; listen via `matchMedia('(resolution: Xdppx)')` or on resize to detect monitor moves; rebuild if changed.

## 5. Labels

### 5.1 Placement
Text runs **radially** along each slice's centre line: `ctx.save(); rotate(center_i − π/2); textAlign = 'right'; fillText(label, R − padOuter, 0); restore()` (slice centre direction pointing outward; text ends near the rim, extends toward the hub). `textBaseline = 'middle'`.

### 5.2 Fitting
- `textRadius = R − padOuter − hubClearance/2` is the nominal radius at which the arc is measured; `arcAtText = width_i × textRadius`.
- `fontPx = clamp(arcAtText × 0.70, minPx, maxPx)` with `minPx = 7`, `maxPx = 28 × (R/300)` (scale with wheel size).
- `maxTextLen = R − padOuter − hubRadius − padInner`.
- Measure with `ctx.measureText` **once per label per build**, with a `Map<font + "|" + text, width>` cache that survives rebuilds of the same font.
- If `width > maxTextLen`: truncate via binary search on grapheme count + `…`, measuring ≤ ~7 times per label. Never measure in the animation loop.
- All entries in a tier share a single font size computed from the **smallest** arc (equal mode: all equal). In proportional mode compute per-slice font size, capped by a global max, so text sizes may differ — accepted.

### 5.3 Label modes
`auto` (default), `names`, `initials`, `none` (setting). In `auto`:

| Condition (fitted font px for the slice) | Rendering |
|---|---|
| ≥ 9 px | Full name (truncated with ellipsis if needed) |
| 6–9 px | **Compact**: first 1–2 graphemes (initials) |
| < 6 px | No label |

Graphemes via `Intl.Segmenter` where available (emoji-safe); fallback `Array.from`. Initials for multi-word names: first grapheme of first and last word, max 2 graphemes.

Names are never removed from the pool because their label is hidden. Compensating UI (mandatory when labels are hidden/compact): the **live pointer label** (name currently under the pointer, updated during the spin via `textContent` on an element, throttled to the rate of index changes), hover/tap tooltip on the wheel (index lookup from pointer position), highlight-on-hover between list row and slice (requires redrawing a thin overlay, not the cache), and a "Fullscreen / enlarge" option.

### 5.4 Text colour
Chosen per slice from its fill: compute relative luminance; select `#ffffff` or near-black `#111` for whichever gives the higher WCAG contrast ratio (target ≥ 4.5:1 when font ≥ 14 px; ≥ 3:1 acceptable for compact initials). Computed at build, never at render.

### 5.5 Direction/emoji
RTL names still render radially; do not attempt BiDi reordering beyond what Canvas does. Emoji render via system font. Zero-width/control characters are stripped on input.

## 6. Colours (deterministic)

Pure function `colorFor(index, n, themeId) → {fill, text}`; same inputs always produce the same colours (no `Math.random`).

- **n ≤ 12:** curated palette of 12 hand-tuned colours per theme (contrast-checked), taken in order.
- **n > 12:** generated in HSL using the golden-angle: `hue = (h0 + index × 137.508°) mod 360`, combined with a 3-step lightness cycle `L ∈ {L1, L2, L3}` by `index mod 3` and a 2-step saturation cycle by `floor(index/3) mod 2`. Result: neighbours differ ≥ ~137° in hue *and* differ in lightness.
- **Wrap guard:** if `n > 1` and `colorFor(n−1)` is within 40° hue **and** has the same lightness step as `colorFor(0)`, bump the last slice's lightness step by one so first/last neighbours stay distinguishable.
- **Adjacent-contrast check (build-time, dev assertion):** ΔE (or simple HSL distance) between each adjacent pair above a minimum threshold; log if violated.
- Theme tuning: dark theme reduces lightness range slightly and raises saturation; light theme uses slightly deeper colours so white text keeps contrast.
- Colours are computed when the layout is built and stored in a `string[]` (or packed `Uint32Array` + lookup); never in the animation loop.
- Colour is **position-based** (index in current pool). Removing an entry may shift colours of later entries; this is acceptable and avoids adjacency conflicts.

## 7. Adaptive rendering tiers (by pool size n)

| Tier | n | Visual treatment | Labels | Divider lines | Effects | Notes |
|---|---|---|---|---|---|---|
| **A – Rich** | 1–30 | Subtle radial sheen baked into cache, soft rim, 1 px lighter dividers | Full names, up to ~28 px, text shadow allowed | Yes | Rim shading, inner ring | Visual quality first |
| **B – Moderate** | 31–80 | Flat fills, thin rim | Full names fitted (≈ 10–18 px), ellipsis truncation | Only if arc at rim ≥ 6 px | No text shadow | |
| **C – Performance** | 81–150 | Flat fills, minimal rim | Fitted (≈ 7–13 px), compact/initial fallback per §5.3 | None (colour contrast separates) | None | The 150-name target tier |
| **D – Degraded** | 151–10,000 | Flat fills only | Initials if fitted ≥ 6 px else none | None | None; reduce cache size cap if needed | Live label, tooltip, list highlight are the primary identification |

Rules common to all tiers:
- **Never drop entries.** Degrade presentation, not data.
- Per-frame cost is identical across tiers (same bitmap rotation); tiers only change **build** cost and legibility.
- Tier thresholds are constants in one config object so they can be tuned after profiling.
- At n > ~1000 recommend "equal slices", enlarge button, and show an informational note ("Labels are hidden at this size; the winner name is shown at the pointer and in the result").

## 8. Pointer, hub, and overlays (not in the bitmap)

- **Pointer:** absolutely positioned SVG/CSS element at angle P; deflects slightly on tick crossings (cosmetic, driven by the animator; see ANIMATION.md). Must not overlap/obscure the winning label at landing.
- **Hub/Spin button:** DOM `<button>` at the centre; the primary accessible control. Large target (≥ 64 px on mobile).
- **Live pointer label:** small text element near the pointer showing the name under it (hidden for `prefers-reduced-motion` mid-spin, shown at rest and on landing).
- **Hover highlight (optional):** a transparent overlay canvas drawing one translucent wedge; redraw only on hover change, never during spin.

## 9. Hit-testing (tooltip / click-to-highlight)
Convert pointer position to local angle: `φ = mod(atan2(dx, −dy) − θ, TAU)` where `dx, dy` are offsets from the wheel centre in CSS px (this form measures clockwise from 12 o'clock), ignore if `hypot(dx,dy) > R` or `< hubRadius`; `index = indexAtAngle(φ)`.

## 10. Acceptance criteria for the wheel engine

- [ ] Equal and proportional layouts produce boundaries summing exactly to TAU.
- [ ] For every n in {1,2,3,4,7,30,31,80,81,150,151,360,361,1000} and every winner index, `planSpin` yields `indexAtAngle(mod(P−θ_final,TAU)) === winner`.
- [ ] Cache is rebuilt only on key changes (instrumented counter).
- [ ] No `measureText` calls after build (instrumented in tests).
- [ ] Colours are deterministic and first/last neighbours are distinguishable.
- [ ] Resize before/during/after spin never changes the winner.
