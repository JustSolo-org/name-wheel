# Name Wheel — Project Documentation (working title)

An original, modern **random name wheel** web app (in the spirit of wheel-of-names style tools) that stays smooth with **150 names at ~60 FPS** and remains usable with 500–1000+ names.

> **This documentation set is the single source of truth for the project.** It deliberately contains no production source code — only specifications, formulas, pseudocode and interface sketches. Do not copy code, assets, branding or UI from any existing wheel site; everything here describes an original implementation.

---

## 1. Non-negotiable principles (priority order)

1. **Correct randomisation** — winner chosen with `crypto.getRandomValues()`, unbiased (rejection sampling), *before* any animation.
2. **Performance** — 150 names, 5–8 s spin, ~60 FPS, zero React renders per frame.
3. **Smooth animation** — time-based, monotonic, deterministic toward the pre-selected winner.
4. **Correct winner positioning** — the pointer ends inside the winner's slice, mathematically guaranteed and asserted.
5. **Responsive UI**
6. **Accessibility** (WCAG 2.2 AA target, reduced motion respected)
7. **Maintainable architecture** (pure engine core, thin React shell)
8. **Visual polish**

## 2. The core rule

```
Winner is selected BEFORE the animation starts.
The animation only moves the wheel to a pre-computed angle.
Nothing that happens visually can change, bias or re-roll the winner.
```

## 3. Document map

| File | Read it for |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Layers, module boundaries, spin pipeline, state ownership, invariants, folder structure |
| [TECH_STACK.md](TECH_STACK.md) | Evaluation of each technology, dependency policy, browser support |
| [RANDOMIZATION.md](RANDOMIZATION.md) | Secure float/int, modulo bias, rejection sampling, weighted selection, edge cases |
| [WHEEL_ENGINE.md](WHEEL_ENGINE.md) | Coordinate system, geometry, target-angle maths, rendering cache, labels, colours, large-N tiers |
| [PERFORMANCE.md](PERFORMANCE.md) | Budgets, before/during-spin work, anti-patterns, benchmark + DevTools procedure |
| [ANIMATION.md](ANIMATION.md) | State machine, easing, timing, ticks, skip/cancel, reduced motion, resize-during-spin |
| [UI_SPEC.md](UI_SPEC.md) | Layouts, components, entry management, winner experience, history, settings, themes, copy |
| [DATA_MODEL.md](DATA_MODEL.md) | Types, limits, normalisation, persistence schema, CSV, no-repeat state |
| [TESTING.md](TESTING.md) | Unit/geometry/animation/UI/E2E test plan, test hooks, CI |
| [FAIRNESS.md](FAIRNESS.md) | In-app simulation tool, chi-square, interpretation and honest limits |
| [ACCESSIBILITY.md](ACCESSIBILITY.md) | Keyboard, ARIA, focus, reduced motion, contrast, screen readers |
| [ROADMAP.md](ROADMAP.md) | 9 phases with objectives, tasks, dependencies, acceptance criteria |

**Suggested reading order:** README → ARCHITECTURE → DATA_MODEL → RANDOMIZATION → WHEEL_ENGINE → ANIMATION → PERFORMANCE → UI_SPEC → ACCESSIBILITY → TESTING → FAIRNESS → ROADMAP (TECH_STACK any time).

## 4. System at a glance

```
┌───────────────────────────── React shell (UI only) ──────────────────────────────┐
│ EntryPanel  SettingsPanel  HistoryPanel  FairnessPanel  ResultDialog  WheelStage │
└───────┬───────────────────────────────────────────────────────────┬──────────────┘
        │ store actions / selectors                                 │ ref + events
┌───────▼──────────┐                                      ┌─────────▼─────────────┐
│ Stores (Zustand) │  pool snapshot ───────────────────▶  │ WheelEngine (no React)│
│ entries/settings │                                      │ renderer cache        │
│ history/pool     │  ◀── finish event (winner id) ────── │ animator (rAF)        │
└───────┬──────────┘                                      │ tick detector         │
        │                                                 └─────────▲─────────────┘
┌───────▼─────────────────────────────────────────┐                 │ SpinPlan
│ Pure core: random.ts · selection.ts · geometry  │─────────────────┘
│ spinPlan.ts · palette.ts · csv.ts · stats.ts    │  (Node-testable, injectable RNG)
└─────────────────────────────────────────────────┘
```

## 5. Executive summary

1. **Architecture:** React shell for panels/dialogs; framework-free engine for the wheel. Pure functions (random, selection, geometry, spin planning) feed an immutable `SpinPlan`; the animator consumes the plan and mutates a single rotation value outside React.
2. **Implementation order:** foundation → entries/persistence → static cached wheel → random + selection → spin plan + animation → perf pass → advanced features → tests/fairness → polish (see ROADMAP).
3. **Key performance decisions:** pre-rendered wheel bitmap at device-pixel resolution; per-frame work is only "set rotation"; rotation applied via compositor-friendly CSS transform on the cached canvas (with `drawImage` fallback); text measured once; deterministic cached colours; adaptive label tiers; virtualised entry list; React never re-renders per frame.
4. **Key randomness decisions:** `crypto.getRandomValues` only; no `Math.random` in winner path; 32-bit rejection sampling; integer weight units (weight×100) so weighted selection is exact; pure `selectWinner` shared by the app and the fairness tool; injectable RNG for tests; no silent fallback if Web Crypto is missing.
5. **Implementation choices:** exact visual styling within the token system, icon set, drag-and-drop mechanism, micro-copy polish, sound design details, confetti look, whether to ship the optional micro-settle and PWA, final easing constants after profiling.

## 6. Glossary

- **Entry** — a named item the user typed/imported (has id, name, weight, enabled).
- **Pool** — entries that are currently *eligible* to win (enabled, not already used in no-repeat mode, weight > 0).
- **Layout** — immutable geometry derived from the pool (angles per slice) + visual settings.
- **SpinPlan** — immutable description of one spin: winner, target angle, rotations, duration, easing.
- **θ (theta)** — wheel rotation in radians, clockwise-positive.
- **φ (phi)** — a *wheel-local* angle, measured clockwise from 12 o'clock.
- **Pointer angle P** — screen angle of the pointer measured clockwise from 12 o'clock (default `0`).

## 7. Global definition of done

All acceptance criteria in [ROADMAP.md](ROADMAP.md) are satisfied, the test suites in [TESTING.md](TESTING.md) pass, the benchmark in [PERFORMANCE.md](PERFORMANCE.md) meets budgets on a reference machine, and accessibility checks in [ACCESSIBILITY.md](ACCESSIBILITY.md) pass.
