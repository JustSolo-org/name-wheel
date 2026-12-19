# Name Wheel

A fast, cryptographically fair random name wheel built for smooth **150+ entry spins at ~60 FPS** on PC, with built-in **YouTube Live Chat auto-entry** for livestreams, giveaways, and OBS/Streamlabs setups.

- **Live Demo:** https://name-wheel-rho.vercel.app
- **Tech Stack:** React 19, TypeScript, Vite, Zustand, TanStack Virtual, Web Crypto API, Web Audio API

---

## Features

- **Smooth 150+ entry spins:** Cached offscreen canvas bitmap, GPU-composited CSS rotation, throttled Web Audio ticks & live label, deferred mid-spin rebuilds, and clamped backing-store size (`MAX_CANVAS_PIXELS`).
- **Cryptographically fair selection:** Winner is chosen *before* animation using `crypto.getRandomValues` with 32-bit rejection sampling (zero modulo bias) and exact integer weight scaling (`weight × 100`). Verified with a dev-time pointer-landing assertion and an in-app **Fairness Test** panel (chi-square p-value, non-blocking chunked simulation up to 100,000 spins).
- **YouTube Live Chat auto-entry:** Poll any public YouTube livestream using your own free YouTube Data API v3 key (stored only in your browser's `localStorage`). Editable trigger word (e.g., `!join`), match modes (`exact` / `startsWith` / `contains`), one entry per viewer (channel ID deduplication), safe mid-spin queuing, and daily quota estimate.
- **Entry management:** Bulk paste textarea + virtualized **List** editor (search, enable/disable checkboxes, custom weights `0.01–1000`, remove duplicates, reset weights, shuffle, sort A–Z, CSV import/export, copy list).
- **Safe editing & history:** In-app toast notifications with **Undo** (no browser `alert()`/`confirm()` popups), **No-Repeat** mode with **Reset Pool**, results history with CSV export, and per-store `localStorage` persistence.
- **Stream & accessibility ready:** Warm light theme + matte dark theme + system detection, fullscreen mode, custom center logo image, **Skip / Cancel / Spin again** controls, reduced motion support, and configurable sound volume/tick/winner chime.

---

## Run Locally (Offline Use)

The core wheel, fairness test, themes, sound effects, CSV import/export, and history work **100% offline** (only the optional YouTube Live Chat tab needs internet access).

### Prerequisites
- [Node.js](https://nodejs.org/) **20+** (includes `npm`)
- A modern browser (Chrome, Edge, Firefox, or Safari)

### 1. Download or clone
```bash
git clone https://github.com/JustSolo-org/name-wheel.git
cd name-wheel
git checkout feat/150-spin-optimization
```
*(Or click **Code → Download ZIP** on GitHub and extract it.)*

### 2. Install dependencies
```bash
cd name-wheel
npm install
```

### 3. Start the app
- **Development mode (hot reload):**
  ```bash
  npm run dev
  ```
  Open the local URL printed in your terminal (usually `http://localhost:5173`).

- **Production build (fastest, best for streams):**
  ```bash
  npm run build
  npm run preview
  ```
  Open the printed local URL (usually `http://localhost:4173`).

> **Note:** Your entries, weights, history, and settings are saved automatically in your browser's `localStorage` for that address/browser profile.

---

## YouTube Live Chat Setup (Optional, Free)

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a project (or pick an existing one).
2. Open **APIs & Services → Library**, search for **YouTube Data API v3**, and click **Enable**.
3. Open **APIs & Services → Credentials → Create Credentials → API key**.
4. *(Recommended)* Restrict the key to **YouTube Data API v3**.
5. In Name Wheel, open the **Live Chat** tab:
   - Paste your **API key** (saved only in *your* browser's `localStorage`, never uploaded or committed).
   - Paste your **YouTube Livestream URL** (or 11-character Video ID).
   - Set your **trigger word** (e.g., `!join`) — you can edit it anytime, even while listening.
   - Click **Start listening**.

### Using with OBS / Streamlabs
- Add Name Wheel as a **Window Capture** (easiest for clicking **SPIN** and editing the trigger word live) or as a **Browser Source** (right-click → **Interact**).
- Click the fullscreen button in the bottom-right corner of the wheel stage for a clean capture.

### Free Quota Guide
YouTube's free tier gives **10,000 units/day** (~5 units per chat poll = ~2,000 polls/day):
- **10s poll:** ~5.5 hours/day
- **15s poll:** ~8.3 hours/day
- **30s poll:** ~16.6 hours/day

---

## Keyboard Shortcuts

| Key | Action |
|---|---|
| `Space` | Spin the wheel (when idle) or skip to the winner (while spinning) |
| `Escape` | Close open modals (winner, settings, fairness) |
| `Ctrl+Z` / `Cmd+Z` | Undo last entry list change (outside text inputs) |

---

## Testing & Verification

Run from inside the `name-wheel/` folder:

```bash
# Run unit tests (randomness, selection, geometry, spinPlan, YouTube chat)
npm test

# Run linter (oxlint)
npm run lint

# Build for production (TypeScript check + Vite bundle)
npm run build

# Run 150-name Playwright FPS benchmark
npx playwright test e2e/perf.spec.ts
```

---

## Project Structure

```text
.
├── name-wheel/                # Web app source (React + TypeScript + Vite)
│   ├── src/
│   │   ├── components/        # WheelStage, EntryPanel, HistoryPanel, LiveChatPanel, Modals, Toasts
│   │   ├── engine/            # Framework-free wheel engine, CSPRNG, selection, geometry, audio, YouTube chat
│   │   │   └── __tests__/     # Vitest unit tests
│   │   ├── hooks/             # useSpin bridge between React and WheelEngine
│   │   ├── store/             # Zustand stores (entries, settings, history, pool, spinUi, toast) + persistence
│   │   └── utils/             # CSV, text normalization, UUID, date formatting
│   └── e2e/                   # Playwright 150-name FPS performance spec
└── doc/                       # Architecture, fairness, performance, and UI specs
```
