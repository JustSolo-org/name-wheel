# ROADMAP

Nine phases. Each phase ends in a runnable, tested increment. Do not start a phase before its dependencies' acceptance criteria are met. After each phase: run `typecheck`, `lint`, `test`, and commit.

---

## Phase 1 — Project foundation
**Objective:** A strict, tested, themeable skeleton with the architecture's boundaries enforced.

**Tasks**
1. Scaffold Vite + React + TypeScript (strict). Add ESLint, Prettier, Vitest, Testing Library, Playwright config.
2. Create folder structure from ARCHITECTURE §3 with placeholder modules and `types/index.ts`, `constants.ts`.
3. ESLint rules: `no-restricted-imports` (layer boundaries), ban `Math.random` in winner-path files, `no-console` in `src/engine`.
4. `tokens.css` with light/dark tokens; theme switching (`data-theme`, system detection before first paint).
5. App shell layout (header, wheel area placeholder, side panel placeholder, footer) responsive per UI_SPEC §9.
6. CI script (typecheck, lint, test, build, bundle-size check).

**Dependencies:** none.
**Acceptance:** `npm run build` passes; CI green; theme toggle works and persists (in-memory fine until Phase 2); layout verified at 320/768/1280; boundary lint rule demonstrably fails on a deliberate violation; bundle < 100 KB gz.

---

## Phase 2 — Entry management
**Objective:** Complete entry CRUD, import/export and persistence — no wheel yet.

**Tasks**
1. Types + `normaliseName`, `id` util, constants (DATA_MODEL).
2. `entriesStore`, `settingsStore`, `historyStore`, `poolStore` with actions and undo snapshot.
3. Bulk textarea input, entry list (virtualised), inline edit, weights, enable/disable, delete, reorder (buttons + drag), search, duplicates badge, sort, clear, remove duplicates. **Do not implement Shuffle yet** and do not use any `Math.random` placeholder; the Shuffle button is added in Phase 4 once `secureInt` exists.
4. CSV parser/serialiser + import dialog (preview, errors, append/replace) + export.
5. Persistence module: debounced writes, load/validate/migrate, corrupt backup, quota handling.
6. Toasts + Undo.
7. Unit + UI tests for all of the above.

**Dependencies:** Phase 1. (Shuffle depends on Phase 4's `secureInt`; implement the shuffle button in Phase 4 or build `random.ts` first.)
**Acceptance:** pasting `Alice⏎Bob⏎Charlie⏎David` creates 4 entries; CSV with/without weights imports with correct errors; 1000 entries scroll smoothly; reload restores everything; corrupt storage falls back safely; all UI tests in TESTING §5 (entries/CSV/persistence portions) pass.

---

## Phase 3 — Wheel renderer
**Objective:** A static, cached, crisp wheel for any pool size with correct labels and colours.

**Tasks**
1. `geometry.ts` (equal + proportional boundaries, `indexAtAngle`, `mod`) with tests (TESTING §3).
2. `palette.ts` (deterministic colours, contrast text colour, wrap guard) + tests.
3. `labelLayout.ts` (tiers, font fitting, compact/initials/none, truncation policy) + text-measure cache.
4. `renderer.ts` (cache surface, DPR, size cap, build procedure, seam avoidance, rebuild-on-key-change counter).
5. `WheelStage` component: canvas, ResizeObserver, debounced rebuild, pointer, hub, live label placeholder, empty/one-entry states, tier notice.
6. Rotation interface `setRotation(θ)` with both strategies (A: CSS transform, B: drawImage), switchable in debug.
7. Hit-test + hover tooltip + list↔slice highlight overlay.

**Dependencies:** Phase 1 (layout), Phase 2 (pool source).
**Acceptance:** wheel renders for n = 1, 2, 3, 30, 31, 80, 81, 150, 500, 1000 with correct tiers and no console errors; edits in the list update the wheel after debounce; DPR 1/2/3 crisp; first/last colours distinct; rebuild occurs only on key changes; 150-name build ≤ 50 ms, 1000 ≤ 300 ms (reference machine).

---

## Phase 4 — Random engine
**Objective:** Provably unbiased, secure, testable selection.

**Tasks**
1. `random.ts`: `RandomSource`, buffered secure source, `secureFloat`, `secureInt` (rejection sampling), error types, missing-crypto handling.
2. `selection.ts`: `buildPool`, weight validation + unit conversion, cumulative arrays, `selectWinner`, `shuffle`.
3. Wire Shuffle button; wire "Spin disabled when randomness unavailable" banner.
4. Lint + test enforcing no `Math.random` in winner path.
5. All randomisation tests (TESTING §2).

**Dependencies:** Phase 1 (can proceed in parallel with Phase 3 after Phase 2 types).
**Acceptance:** every test in TESTING §2 passes; chi-square sanity on n=6 and n=150 passes with p > 1e-6; weights 1,1,3,1 produce ~1/6,1/6,1/2,1/6; scripted-RNG boundary tests pass; no fallback exists for missing crypto.

---

## Phase 5 — Animation engine
**Objective:** Spin that lands exactly on the pre-selected winner, smoothly, with ticks.

**Tasks**
1. `spinPlan.ts` (target angle math, jitter margins, rotations rule, duration) + tests (TESTING §3 property tests).
2. `animator.ts` (rAF, time-based easing, exact final assignment, skip, cancel, one-loop guarantee, tick detection, hidden-tab handling).
3. `WheelEngine.ts` facade + `useWheelEngine` + `useSpin` orchestrator (validate → select → plan → play → commit-on-reveal).
4. Locking of UI during spin; Spin/Skip controls; rapid-repeat protection; live label updates.
5. Result dialog (Remove winner / Spin again), `afterSpin` modes (keep / no-repeat / remove), pool reset flows, history commit.
6. Reduced-motion plan variant.
7. Animation tests (TESTING §4) with fake clock; E2E visual landing test with test hook.

**Dependencies:** Phases 2, 3, 4.
**Acceptance:** for all tested n and winner indices the pointer is inside the winner slice at landing; θ monotonic; skip/cancel/repeat/resize-mid-spin behave per ANIMATION §7–8; React commits during spin ≤ 2; history numbering correct; no-repeat and remove-winner edge cases pass.

---

## Phase 6 — Performance optimisation
**Objective:** Meet budgets at 150 names (and degrade gracefully to 1000+).

**Tasks**
1. Build the benchmark harness (PERFORMANCE §7) and debug panel.
2. Compare rotation strategies A vs B across DPR and n; pick default; document results in `docs/PERFORMANCE.md` appendix.
3. Eliminate per-frame allocations; verify flat heap.
4. Tune debounce, tier thresholds, size/DPR caps, label measurement cache.
5. Verify zero React commits during spin; audit anti-patterns list.
6. DevTools trace review on desktop + mid-range mobile; fix findings.

**Dependencies:** Phase 5.
**Acceptance:** PERFORMANCE §8 budgets met on the reference machine; trace shows no layout/style recalcs per frame; p95 frame ≤ 18 ms at 150 names; docs updated with measured numbers and chosen defaults.

---

## Phase 7 — Advanced features
**Objective:** Sound, effects, themes polish, fairness tool, extras.

**Tasks**
1. `audio.ts`: unlock on gesture, pre-rendered tick buffer, rate limiting, winner chime, volume, toggles.
2. Pointer flap deflection, winner-slice highlight, confetti (pooled, ≤ 80 particles).
3. Fairness panel + `stats.ts` (chi-square, p-value, z-scores, extra checks, export) (FAIRNESS.md).
4. Settings panel completion (spin time, label mode, slice mode, pointer side).
5. History panel features (clear, reset counter, export).
6. Optional: fullscreen/enlarge, shortcuts dialog, micro-settle (n ≤ 30), PWA/offline.

**Dependencies:** Phases 5, 6.
**Acceptance:** ticks follow boundary crossings and are rate-limited; sound optional/persisted; confetti off in reduced motion; fairness 100k run non-blocking, p-value matches reference; biased demo generators flagged.

---

## Phase 8 — Testing
**Objective:** Close coverage gaps and make CI trustworthy.

**Tasks**
1. Complete suites in TESTING §2–§7; coverage thresholds in CI.
2. Playwright E2E across browsers/viewports; offline (no network) assertion.
3. axe automation + manual a11y pass (ACCESSIBILITY §12).
4. Nightly large-statistics job; production-bundle guard (no test hooks).
5. Manual QA checklist (TESTING §9).

**Dependencies:** Phases 1–7.
**Acceptance:** CI green with coverage goals; zero serious/critical axe issues; manual checklist signed off; no flaky tests across 20 consecutive CI runs.

---

## Phase 9 — Final polish
**Objective:** Production-ready look, copy and robustness.

**Tasks**
1. Visual design pass within the token system (spacing, typography, icons, empty states, illustrations).
2. Microcopy review (trust language, errors, helper text).
3. Edge-case review: corrupt storage, quota, private mode, tab hidden mid-spin, 10k entries paste, long/emoji names, RTL names.
4. Cross-device QA (iOS Safari audio unlock, Android low-end, 120/144 Hz).
5. SEO/meta, favicon, manifest, CSP headers, production build verification, deployment docs.
6. Final performance and accessibility re-run; update docs with final decisions.

**Dependencies:** Phase 8.
**Acceptance:** all global acceptance criteria below satisfied; README quick-start accurate; release checklist complete.

---

## Global acceptance criteria (final)

**Functionality:** users can enter names; spin; a winner is selected fairly; the wheel lands on the selected winner; winners can be removed; weighted entries work; history works; persistence works.
**Performance:** 150 names smooth; ~60 FPS; React doesn't re-render every frame; geometry cached; expensive rendering outside the animation loop.
**Randomness:** Web Crypto used; winner selected before animation; weighted probabilities correct; fairness test detects obvious problems.
**UX:** responsive, modern, accessible, mobile-friendly, dark/light themes.

## Milestone summary

| Milestone | After phase | Demo |
|---|---|---|
| M1 "Editor" | 2 | Manage names, import/export, persistence |
| M2 "Static wheel" | 3 | Wheel for any n |
| M3 "Working spin" | 5 | Correct, animated, fair spin |
| M4 "Fast" | 6 | Benchmarked 150+ names |
| M5 "Complete" | 7 | Sound, fairness tool, effects |
| M6 "Release" | 9 | Tested, polished |
