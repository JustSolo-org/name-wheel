# TECH_STACK

Every technology is evaluated, not assumed. Verdicts: **Adopt**, **Adopt (scoped)**, **Optional**, **Reject**.

## 1. Summary table

| Technology | Verdict | One-line reason |
|---|---|---|
| React | Adopt (UI shell only) | Panels, lists, dialogs, forms, a11y ecosystem; wheel itself stays imperative |
| TypeScript (strict) | Adopt | Geometry/random code benefits hugely from types; catches angle/index bugs |
| Vite | Adopt | Fast dev, simple static build, native ESM, Vitest integration |
| HTML5 Canvas 2D | Adopt | Right tool for 150–1000 slices with text; cached bitmap |
| OffscreenCanvas | Adopt (scoped) | Use as the cache surface when available; **no Worker rendering in v1** |
| CSS transform rotation of cached canvas | Adopt (primary), `drawImage` fallback | Cheapest per-frame path; benchmark decides default |
| WebGL / WebGPU | Reject (v1) | Overkill; text rendering is harder; adds complexity |
| SVG | Reject for wheel | 150+ nodes with text; heavier layout/paint; fine for tiny icons only |
| Tailwind | Optional | Not needed; theme tokens via CSS variables suffice. Allowed if the agent prefers; must not alter the token system |
| Zustand | Adopt | ~1 KB, selector subscriptions, no provider boilerplate |
| `@tanstack/react-virtual` | Adopt (scoped) | Windowed entry list for 500–10,000 rows; writing this by hand is error-prone |
| Web Audio API | Adopt | Low-latency ticks; no audio-file dependency required |
| `requestAnimationFrame` | Adopt | Display-synced; time-based animation |
| Web Crypto `getRandomValues` | Adopt | Required for winner selection |
| localStorage | Adopt | Sync, simple; data is small and written debounced |
| IndexedDB | Reject (v1) | Unneeded unless >5 MB or multi-wheel support is added |
| Web Workers | Optional | Only for the fairness simulator at ≥1M spins; not for rendering |
| Vitest + Testing Library + Playwright | Adopt | Unit/UI/E2E; see TESTING.md |
| ESLint + Prettier | Adopt | Includes lint rule banning `Math.random` in winner path |
| Animation libs (GSAP, Framer Motion) | Reject | The loop is ~30 lines; a library adds weight and GC |
| Confetti libs | Reject | Own ~100-line pooled effect |
| Audio libs (Howler) | Reject | Web Audio covers ticks/jingles |
| CSV libs (Papaparse) | Reject (v1) | Required grammar is tiny (quotes, delimiter sniffing); own parser is ~80 lines and testable |
| Date libs (moment/date-fns) | Reject | `Intl.DateTimeFormat` suffices |

## 2. Reasoning for key choices

### React
- **Pro:** large ecosystem for accessible dialogs/lists; component model fits panels; the coding agent knows it well.
- **Con:** reconciliation per frame would be fatal for the wheel.
- **Decision:** React is used for everything *except* the per-frame wheel. Engine is framework-free, so Preact/Svelte could replace the shell without touching the core. Use React 18+ (19 acceptable). Use `useSyncExternalStore`-compatible stores.

### Canvas vs DOM vs SVG vs WebGL (the rendering decision)

| Approach | 150 slices | Text | Resize | Edit cost | Verdict |
|---|---|---|---|---|---|
| 150 DOM elements (clip-path/rotated divs) | 150 nodes + 150 text nodes, style recalc and layout on every edit, big accessibility tree noise | Browser text layout per node | Re-layout all | Re-render 150 children | Inferior |
| SVG (150 `<path>` + `<text>`) | Similar node count; slower paint of text; GC from React diff | OK | OK | Re-render | Inferior |
| **Canvas 2D, cached bitmap** | 1 element; geometry drawn once | `fillText` once per label at build | Rebuild bitmap once | Rebuild bitmap once (~ms) | **Adopt** |
| WebGL | 1 element | Needs texture atlas/SDF | Rebuild | Rebuild | Over-engineered |

Honesty note: rotating a *single parent element* that contains 150 static children can be cheap on the compositor too. The DOM approach loses on **build/update cost, memory, accessibility-tree size, text layout, and React reconciliation**, plus risks of layer explosion if children are promoted. Canvas wins because the expensive work happens exactly once per layout and the per-frame step is a transform or a single `drawImage`.

### Rotation strategy
- **A (primary):** wheel bitmap is drawn once into the visible `<canvas>`; per frame set `style.transform = rotate(θ rad)` on that canvas (`will-change: transform`, `contain: layout paint`). Main-thread cost ≈ one style write.
- **B (fallback / configurable):** keep a hidden cache bitmap and, per frame, `clearRect` + `setTransform` + `drawImage(cache)` on a visible canvas.
- **Why both:** Some GPUs/browsers handle large rotating textures differently; the benchmark harness (PERFORMANCE.md) must compare them and the default is set by evidence. Hide behind one interface `setRotation(θ)`.
- **Considered and rejected:** Web Animations API with `cubic-bezier` easing (moves work off-thread but ticks/sound need per-frame θ anyway, and exact easing control is lost).

### State management
Zustand over Context+useReducer: selector-based subscriptions avoid cascading renders from large `entries` arrays; no provider nesting. Over Redux: unnecessary ceremony. Persistence is a separate module (not the `persist` middleware) because writes must be debounced, versioned, validated and size-guarded.

### Styling
Plain CSS with custom properties (`tokens.css`) + CSS Modules or a single stylesheet. Theme = `data-theme="light|dark"` on `<html>`, with `system` resolved via `matchMedia('(prefers-color-scheme: dark)')`. Canvas colours come from the palette module (JS), not from CSS.

### Audio
Web Audio gives sample-accurate scheduling and tiny footprint. Pre-synthesise short buffers (ticks) once; never create an `AudioContext` before a user gesture; resume on spin click.

### Persistence
localStorage is adequate: expected payload ≤ ~1.5 MB at 10k entries. Debounced writes, `try/catch`, version field, quota handling. IndexedDB revisited only for multi-wheel / large data.

## 3. Dependency policy

**Runtime dependencies (target ≤ 4):** `react`, `react-dom`, `zustand`, `@tanstack/react-virtual`.
**Dev dependencies:** `typescript`, `vite`, `@vitejs/plugin-react`, `vitest`, `jsdom` (or `happy-dom`), `@testing-library/react`, `@testing-library/user-event`, `@playwright/test`, `eslint` (+ TS/React plugins), `prettier`, optionally `@axe-core/playwright`.

Rules:
- Any new runtime dependency needs a written justification in the PR/commit (size, alternative, why not 50 lines of code).
- Initial JS budget: **≤ 150 KB gzipped** total (React dominates).
- No dependency may be imported by `engine/pure`.

## 4. Browser support

- Evergreen Chrome/Edge, Firefox, Safari (last 2 major versions), iOS Safari, Android Chrome.
- Required: Canvas 2D, `crypto.getRandomValues`, `ResizeObserver`, `matchMedia`, CSS custom properties, `<dialog>`.
- Feature-detect (with graceful degradation): `OffscreenCanvas`, `Intl.Segmenter` (fallback: `Array.from(string)` code points), `AudioContext`, `crypto.randomUUID` (secure-context only → fallback to ids built from `getRandomValues`).
- `crypto.getRandomValues` is available in insecure contexts too, but serve over HTTPS anyway (`randomUUID`, audio autoplay policies, PWA).

## 5. Build & deploy

- `vite build` → static assets; any static host (GitHub Pages, Netlify, Cloudflare Pages).
- Hashed filenames; long cache for assets; `index.html` no-cache.
- Source maps generated for profiling; not required public.
- Set CSP via headers/meta (see ARCHITECTURE §11).

## 6. Fonts

Prefer the **system UI font stack** for both UI and wheel labels: zero download, no layout shift, no cache-invalidations caused by font swap. If a web font is added, the wheel cache must rebuild after `document.fonts.ready`, and the font file must be self-hosted and preloaded.
