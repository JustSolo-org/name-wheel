# ARCHITECTURE

## 1. Goals and constraints

- Winner selection is **pure, secure and independent** of rendering.
- The wheel is an **imperative engine** living outside React; React owns forms, lists, dialogs, settings.
- The animation loop touches **no React state, no DOM layout, no allocation-heavy code**.
- Everything geometric is **derived once per layout change**, never per frame.
- The app is a static, client-only SPA: no backend, no network calls at runtime, no analytics.

## 2. Layers

| Layer | Contents | May import | Must NOT import |
|---|---|---|---|
| **types** | Shared TS types/constants | nothing | everything else |
| **utils** | text normalisation, ids, csv, formatting, time | types | engine, store, components |
| **engine/pure** | `random`, `selection`, `geometry`, `spinPlan`, `palette`, `labelLayout` (maths only), `stats` | types, utils | DOM, React, store |
| **engine/dom** | `renderer` (canvas cache), `animator`, `WheelEngine`, `audio`, `confetti`, `benchmark` | types, utils, engine/pure | React, store |
| **store** | entries, settings, history, pool (no-repeat), persistence | types, utils, engine/pure (for validation helpers) | React components, engine/dom |
| **hooks** | glue: `useWheelEngine`, `useSpin`, `useReducedMotion`, `useResizeObserver`, `useHotkeys` | store, engine, utils | components |
| **components** | presentational + container UI | hooks, store (selectors), types | engine internals (use the hook API) |

Enforce with ESLint `no-restricted-imports` (or `dependency-cruiser`) so `engine/pure` can be unit-tested in Node with zero DOM.

## 3. Folder structure

```
src/
├── main.tsx                    # mounts <App/>, no logic
├── App.tsx                     # layout shell, theme attribute, top-level providers
├── types/
│   └── index.ts                # Entry, Settings, HistoryItem, SpinPlan, Layout, Phase…
├── engine/
│   ├── random.ts               # RandomSource, secure uint32/float/int, buffered source
│   ├── selection.ts            # buildPool, selectWinner (weighted), shuffle
│   ├── geometry.ts             # buildLayout, angle helpers, indexAtAngle (binary search)
│   ├── spinPlan.ts             # planSpin: winner → target θ, rotations, duration
│   ├── palette.ts              # deterministic colours, contrast text colour
│   ├── labelLayout.ts          # density tier, font fitting maths, truncation policy
│   ├── renderer.ts             # offscreen/cached wheel bitmap, DPR, resize rebuild
│   ├── animator.ts             # rAF loop, easing, tick detection, skip/cancel
│   ├── WheelEngine.ts          # facade: composes renderer+animator, emits events
│   ├── audio.ts                # Web Audio: tick, winner, spin sounds
│   ├── confetti.ts             # tiny pooled particle effect
│   ├── stats.ts                # chi-square, p-value, z-scores (pure)
│   └── benchmark.ts            # dev-only perf harness
├── store/
│   ├── entriesStore.ts         # entries CRUD, ordering, import
│   ├── settingsStore.ts        # theme, sound, duration, modes…
│   ├── historyStore.ts         # spin history
│   ├── poolStore.ts            # no-repeat used-ids, spin counter
│   └── persistence.ts          # debounced save, load+validate+migrate
├── hooks/
│   ├── useWheelEngine.ts       # create/dispose engine, expose imperative API
│   ├── useSpin.ts              # orchestrates validate→select→plan→play→commit
│   ├── useReducedMotion.ts
│   ├── useResizeObserver.ts
│   └── useHotkeys.ts
├── components/
│   ├── wheel/                  # WheelStage, Pointer, SpinHub, LivePointerLabel
│   ├── entries/                # EntryPanel, BulkInput, EntryList(+Row), CsvImportDialog
│   ├── result/                 # ResultDialog, ConfettiLayer
│   ├── history/                # HistoryPanel
│   ├── settings/               # SettingsPanel
│   ├── fairness/               # FairnessPanel (+bars)
│   ├── debug/                  # DebugPanel (dev/`?debug=1` only)
│   └── ui/                     # Button, Toggle, Dialog, Toast, Tabs (tiny primitives)
├── utils/
│   ├── text.ts                 # normaliseName, graphemes, initials
│   ├── csv.ts                  # parse/serialise, delimiter sniffing
│   ├── id.ts                   # unique id
│   └── format.ts               # dates, numbers
└── styles/
    ├── tokens.css              # CSS variables for themes
    └── app.css
tests/ (or colocated *.test.ts) · e2e/ · docs/
```

Do not split further unless a file passes ~300 lines or has two unrelated responsibilities.

## 4. Spin pipeline

```
User presses SPIN  (button / Space / Enter / hub)
   │  guard: phase ∈ {idle, finished} AND not event.repeat
   ▼
1. Validate         pool = buildPool(entries, usedIds); need ≥ 1 eligible entry; weights valid
   ▼
2. Ensure layout    if layoutDirty → rebuild Layout + bitmap cache SYNCHRONOUSLY (budgeted)
   ▼
3. Select winner    idx = selectWinner(pool, secureRandom)          ◀── the ONLY place a winner is chosen
   ▼
4. Plan             plan = planSpin(layout, idx, θ_current, settings, rng)   (pure)
   ▼
5. Lock UI          phase=spinning; entries/weights read-only; focus stays on spin control
   ▼
6. Animate          animator runs rAF: θ(t)=θ0+Δ·ease(t)   (reads plan only)
   ▼
7. Land             final frame sets θ = θ_final EXACTLY; dev assert indexAtAngle(P−θ)==winnerIndex
   ▼
8. Commit           history.push, usedIds (if no-repeat), spinCounter++, persist (debounced)
   ▼
9. Reveal           ResultDialog, optional confetti/sound; phase=finished
```

Steps 1–5 are synchronous, same JS task, so entries cannot change between selecting a winner and starting the animation. Step 8 happens only on **reveal** (including *Skip*). A cancelled/unmounted spin records nothing.

## 5. Engine state machine (summary — details in ANIMATION.md)

```
idle ──spin──▶ spinning ──time≥duration──▶ landed ──commit──▶ finished ──spin──▶ spinning
   ▲              │ skip()                                          │ close dialog
   │              └──────────▶ landed (jump to final)               ▼
   └───────────────── dispose()/cancel() (no commit) ◀──────────── idle
```

`preparing` is a conceptual step (1–4), not an async state.

## 6. State ownership

| Data | Where | Why |
|---|---|---|
| entries, settings, history, usedIds | **Zustand stores** (+persisted) | Drive panels; change on user action only |
| current phase (`idle/spinning/finished`) | store slice (`spinUi`) | Panels must lock/unlock; changes ≤ 3× per spin |
| result to display (winner snapshot) | store slice | Dialog content |
| **rotation θ**, velocity, last tick index, start time | **engine instance fields** (plain numbers / typed arrays) | Changes every frame — must never touch React |
| layout (boundaries Float64Array, colours, labels) | **engine** (derived from pool, rebuilt on change) | Immutable per layout version |
| cached bitmap | **engine/renderer** | Heavy, rebuilt only on layout/size/theme change |
| canvas/DOM nodes, AudioContext | **refs / engine** | Not serialisable, not render data |
| live pointer label text | written via `ref.textContent` | Updates mid-spin without React |
| search text, dialog open flags, input drafts | **local component state** | Local UI concerns |
| localStorage content | **persistence module** | Written debounced, never per frame |

Selectors: components subscribe to the narrowest slice (`useEntriesStore(s => s.entries.length)`) to avoid wide re-renders. The `EntryList` row component is memoised and keyed by entry id.

## 7. Engine public surface (interface sketch, not code to copy)

```
WheelEngine
  attach(canvasEl, pointerEl?, liveLabelEl?)
  setLayout(layout)                  // marks cache dirty; rebuild is lazy/debounced
  setTheme(themeTokens)
  resize(cssSize, dpr)               // cheap CSS resize now, rebuild debounced
  play(plan): void                   // throws if already playing
  skip(): void                       // jump to plan.θ_final, emit 'landed'
  cancel(): void                     // stop, no events except 'cancelled'
  getRotation(): number
  setRotation(θ): void               // used for idle/reset/tests
  on('phase' | 'tick' | 'pointerIndex' | 'landed' | 'cancelled', handler)
  dispose()
```

Events are the *only* channel from engine to React, and only low-frequency ones (`phase`, `landed`) go through the store. `tick` and `pointerIndex` are consumed by audio and the live label, never by React state.

## 8. Invariants (must hold; assert in dev, test in CI)

- **I1** `selectWinner` is called exactly once per spin, before `play`, and uses only the crypto RNG.
- **I2** `SpinPlan` is immutable; the animator never reads entries/pool/settings after `play` (except reduced-motion media query which is resolved at plan time).
- **I3** `plan.layoutVersion === engine.layoutVersion` at `play` and at `landed`; entries are read-only while spinning, so this holds by construction.
- **I4** At landing, `indexAtAngle(mod(P − θ_final, 2π)) === plan.winnerIndex`.
- **I5** θ is monotonic non-decreasing during a spin (no overshoot, no reversal).
- **I6** No React state update originates from the rAF callback except through low-frequency events.
- **I7** No `Math.random` anywhere under `engine/selection.ts`, `engine/random.ts`, or the winner path. (Lint rule: `no-restricted-properties` for `Math.random` in those files.)
- **I8** Rendering cache key = `(layoutVersion, cssSize, dpr, themeId, tier, fontSettings)`; rotation is *not* part of it.

## 9. Lifecycle & React integration rules

- Engine is created in an effect and disposed in cleanup. Must be **React StrictMode safe**: `attach/dispose` idempotent; double mount in dev must not leave two rAF loops.
- `WheelStage` renders a `<canvas>` once; React never re-renders it due to rotation. Layout/theme/size changes call engine methods from effects.
- `useSpin` is the only place that sequences validate → select → plan → play → commit. UI components call `spin()`; they never touch the RNG or engine internals.
- `visibilitychange`: when hidden mid-spin, rAF pauses; on return the animator computes elapsed from timestamps and finishes if past duration (no catch-up loops).
- `pagehide`/`visibilitychange→hidden`: flush debounced persistence.

## 10. Error handling

| Condition | Behaviour |
|---|---|
| `crypto.getRandomValues` unavailable | Spin disabled; banner: "This browser can't provide cryptographic randomness. Winner selection is disabled." **Never** fall back to `Math.random`. |
| Empty pool | Spin disabled with explanatory tooltip/helper text |
| Invalid persisted JSON | Load defaults; keep raw copy under `…:corrupt` key; toast once |
| localStorage quota/unavailable | In-memory operation; non-blocking notice "Changes won't be saved" |
| Canvas 2D context creation fails | Fallback message + entry list still works |
| Plan assertion fails (I4) | Dev: throw. Prod: log, snap to correct θ_final, show the pre-selected winner (winner is authoritative) |

## 11. Security & privacy

- No `innerHTML`/`dangerouslySetInnerHTML`; all names rendered as text and drawn via `fillText`.
- No network requests; no third-party scripts; strict CSP recommended (`default-src 'self'`; `img-src 'self' data:`; no inline script).
- Persisted data stays in the user's browser. Document this in the UI footer/about.

## 12. Extension points (future, not in v1)

Share-link encoding of entries, PWA/offline, multiple saved wheels, image slices, team sync. Keep `Entry` ids stable and `persistence` versioned to ease this.
