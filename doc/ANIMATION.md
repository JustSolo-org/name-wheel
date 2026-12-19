# ANIMATION

The animation is a **deterministic, time-based interpolation** from the current rotation to a pre-computed final rotation. It never selects, validates or changes the winner.

## 1. Animation state (engine-owned, plain fields)

```
phase:        'idle' | 'spinning' | 'landed'
plan:         SpinPlan (immutable)
theta0:       rotation at start (rad)
delta:        total clockwise travel Δ (rad)  == plan.totalDelta
startTime:    rAF timestamp of first frame (ms)  — set on first callback, not at spin() call
duration:     ms
easing:       function id from plan
rafId:        number | null
prevIndex:    slice index under pointer at previous frame
lastTickTime: ms of last emitted tick
theta:        current rotation (rad)
```

## 2. SpinPlan fields relevant to animation

`spinId, layoutVersion, winnerIndex, winnerEntryId, pointerAngle P, phiTarget, theta0, rotations K, totalDelta Δ, thetaFinal, durationMs, easingId, reducedMotion`.
All created by `planSpin` (pure; see WHEEL_ENGINE §3).

## 3. Duration and rotations

- **Default duration:** 6000 ms; user setting range 3000–10000 ms (slider; labelled "Spin time").
- **Rotations K** (extra full turns, integer): `K = clamp(floor(durationSeconds × 0.8), 2, 8)`, optionally `+ secureInt(2)` for variety (visual only). Examples: 3 s → 2–3, 6 s → 4–5, 8 s → 6–7, 10 s → 8–9 (cap at 9).
- Total travel `Δ = K·TAU + delta_min`, with `delta_min ∈ [0, TAU)`; so `Δ ∈ [K·TAU, (K+1)·TAU)`.
- Peak speed guideline: initial angular speed ≈ `easeSlope(0) × Δ / duration`. Keep it ≲ 4 revolutions/s so a 150-slice wheel isn't a pure strobing blur; adjust `K` formula if profiling/visual review says otherwise.
- Reduced-motion plan: see §9.

## 4. Easing

`θ(t) = θ0 + Δ · ease(t)`, `t = clamp((now − startTime)/duration, 0, 1)`.

| Easing | f(t) | f′(0) (initial speed × Δ/duration) | f′(1) | Feel |
|---|---|---|---|---|
| easeOutCubic | `1 − (1−t)³` | 3 | 0 | Gentle |
| **easeOutQuart (default)** | `1 − (1−t)⁴` | 4 | 0 | Fast launch, long natural slowdown |
| easeOutQuint | `1 − (1−t)⁵` | 5 | 0 | Very fast launch, very long crawl |
| Friction (exp. decay, normalised) | `(1 − e^{−kt}) / (1 − e^{−k})`, k≈5 | `k/(1−e^{−k})` ≈ 5.03 | ≈0.034·k… non-zero | Most "physical", slight abrupt stop |

**Decision:** default **easeOutQuart**. It starts decisively, decelerates continuously, ends with zero velocity (no abrupt stop), and is monotonic. easeOutQuint is an allowed alternative; its final crawl (last ~10% of time moves < 0.01% of angle) must not feel stuck — if used, shorten effective duration by ~10% or blend: `f = 0.7·quart + 0.3·quint`. Easing is selectable only in the debug panel in v1.

All easings listed are monotonic non-decreasing with f(0)=0, f(1)=1 → **no overshoot** and the pointer's slice sequence is monotone.

### Final settling
- Default: **none** — the wheel ends exactly at θ_final at `t = 1` (final frame assigns `θ = thetaFinal` explicitly, not the computed float).
- The "settle" feel comes from (a) the long easing tail, (b) the cosmetic **pointer flap** reacting to boundary crossings (deflect on cross, spring back; amplitude ≤ 25° of arm rotation; independent of wheel θ), and (c) a brief winner-slice highlight pulse (transform/opacity on an overlay, 400 ms).
- **Optional micro-settle (off by default, only n ≤ 30):** after `t=1` the wheel may do a single backward nudge of at most `0.25 × distanceToNearestWinnerBoundary` and return in ≤ 250 ms. Because of the landing margin (≥ 10% of the slice width each side), the pointer stays strictly inside the winner slice at every instant. If implemented, add a test asserting `indexAtAngle(...) === winner` for every sampled instant after the last boundary crossing. Never allow overshoot beyond the winner slice, never in tiers C/D.

**Final-approach invariant:** because θ is monotonic and ends inside the winner slice, once the pointer enters the winner slice for the last time it never leaves. No frame after landing may display a different slice under the pointer.

## 5. Frame timing

- Use the `DOMHighResTimeStamp` passed to the rAF callback, **not** `Date.now()` and not frame counts.
- `startTime` = timestamp of the first callback after `play()`; the first frame renders `t=0` (θ=θ0).
- Dropped frames just produce a larger step; duration is preserved.
- Large gaps (tab hidden/backgrounded): browsers pause rAF. On resume, if `now − startTime ≥ duration` → jump to final and land (do not replay).
- Don't use `setTimeout` for the end; finish when `t ≥ 1` in the loop, or immediately on `skip()`.

## 6. Tick detection (for sound, pointer flap, live label)

Per frame (O(1), allocation-free):
1. `φ = mod(P − θ, TAU)`.
2. Starting from `prevIndex`, step index while `φ` is outside `[boundaries[i], boundaries[i+1])`: since φ decreases during the spin, step `i−1` (with wrap `0 → n−1` when φ jumps from near 0 to near TAU). Safety: if more than, say, 8 steps are needed (huge n, large jumps after a long frame), fall back to binary search.
3. `crossings = number of boundaries crossed this frame`. If `crossings > 0`:
   - emit a **single** `tick` event with `crossings` and current speed (rad/s) — never one event per crossing (at 150 slices the wheel can cross 2–3 slice boundaries per frame early on).
   - update live label text if the index changed.
   - set pointer deflection impulse (scaled, saturating).
4. Audio side (not in animator): play at most one tick per ≥ 25–30 ms (`lastTickTime`), volume/pitch scaled by speed; drop excess ticks rather than queue them.

Ticks are driven by **geometry (boundary crossings)**, never "every frame".

## 7. Skip, cancel, rapid repeats

- **Skip** (button "Skip", or Esc/Enter while spinning): `animator.skip()` cancels the rAF, sets θ = thetaFinal exactly, runs the landing sequence. Winner unchanged.
- **Cancel / dispose** (route change, component unmount, page reload): cancel rAF, remove listeners, **no commit** (no history, no used-id mark). A new spin draws a new, independent winner.
- **Rapid repeated spin attempts:** `spin()` while `phase === 'spinning'` or while the result dialog is open is ignored (button disabled, `aria-disabled`); keydown with `event.repeat === true` ignored; a debounce flag set synchronously at spin start prevents double clicks within the same frame.
- **Only one rAF loop** may exist. `play()` throws if `rafId !== null`.

## 8. Resize / theme / entry changes during spin

- Entries, weights, settings affecting layout are **locked** (disabled controls). Programmatic attempts (e.g. import via drag-drop) are rejected with a toast "Wait until the spin finishes".
- **Resize:** CSS size changes immediately (bitmap scales); the bitmap is rebuilt after the spin (or debounced while spinning if the change > 25%); θ and the plan are unaffected → same winner, same landing slice.
- **Theme change:** rebuild bitmap deferred until landing (or immediate if cheap, since colours are not part of the plan).
- **Device pixel ratio change:** same as resize.
- **Reduced-motion toggle mid-spin:** ignored until next spin.

## 9. Reduced motion

- Detect with `matchMedia('(prefers-reduced-motion: reduce)')` (live listener) combined with a setting: *Motion: System (default) / Reduce / Full*.
- Effects (affects animation only, **never randomness**; the same `selectWinner` call precedes it):
  - No multi-rotation spin. Plan uses `K = 0` and a short duration (≈ 600–800 ms) with easeOutCubic **or** instantly rotates to the target with a ≤ 200 ms crossfade of the highlight.
  - No pointer flap, no tick-per-crossing sound by default (sound settings still respected for a single winner chime if enabled), no confetti, no shaking/bouncing, no pulse.
  - Result dialog appears with opacity-only transition.
  - Live label disabled during motion; announce result via live region.
- Because the target-angle maths is identical (`K` merely smaller), correctness invariants still hold.

## 10. End-of-spin sequence

1. Frame with `t ≥ 1`: set `theta = thetaFinal`, apply rotation, cancel rAF.
2. Dev assert I4 (winner under pointer).
3. Normalise: `theta = mod(thetaFinal, TAU)`; apply (visually identical; do this in the same frame to avoid a visible jump).
4. Emit `landed(plan)`.
5. Orchestrator (`useSpin`): commit history / used-ids / spin counter → persist (debounced) → open result dialog → sound + confetti (if enabled and not reduced motion).
6. Unlock panels.

## 11. Audio synchronisation
`AudioContext` unlocked/resumed on the SPIN click (user gesture). Spin "whoosh" (optional) starts at play; ticks per §6; winner chime on `landed`. Audio failures never affect animation.

## 12. Acceptance criteria

- [ ] Landing is exact for all n/winner combinations (property test with fake clock).
- [ ] θ is monotone non-decreasing every frame; no overshoot.
- [ ] Duration error < 1 frame; behaves with 30 fps and 144 Hz frame rates and with random frame stalls.
- [ ] Skip, cancel, repeated spin, hidden-tab, resize-during-spin all leave state consistent and winner unchanged.
- [ ] Reduced motion produces no rotation sequence > 1 s and no pointer flap/confetti, same winner distribution.
- [ ] No allocations growth in the loop (heap flat).
