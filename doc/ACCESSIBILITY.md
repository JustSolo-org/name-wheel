# ACCESSIBILITY

Target: **WCAG 2.2 Level AA**. The wheel is a visual toy; every *function* must still be achievable without sight, mouse, or motion.

## 1. Principles
- Randomisation, outcomes and data are identical for every user; accessibility settings change **presentation only**.
- All information on the canvas is available as text elsewhere (entry list, live region, result dialog).
- Never rely on colour alone, motion alone, or sound alone.

## 2. Semantic structure

```
<header>   app title, theme/sound/fullscreen toggles (buttons with accessible names)
<main>
  <section aria-labelledby="wheel-h">   (visually hidden h2 "Wheel")
     canvas wrapper, pointer, hub button, spin/shuffle/skip buttons, live label, status
  <section aria-labelledby="entries-h"> h2 "Entries"  (tabs: Entries / Results / Settings)
<footer>   trust statement, fairness link
```
One `<h1>`; logical heading order; landmarks present; page `lang` set; `<title>` meaningful.

## 3. Keyboard

| Requirement | Detail |
|---|---|
| Tab order | Header controls → Spin/Shuffle → entry textarea → Add → search → list (roving tabindex or per-row controls) → bulk actions → tabs/panels → footer |
| Spin | Spin controls are real `<button>`s: **Enter / Space** activate natively. Ignore auto-repeat (`event.repeat`) |
| Skip | Reachable button visible only while spinning; Shift+Space shortcut documented |
| Dialogs | Native `<dialog>.showModal()` (focus trap, Esc closes); on close, focus returns to the control that opened it, or to the Spin button after "Spin again"/"Remove winner" |
| Lists | Each row: edit, weight, enable, delete, move up/down are real controls with labels including the entry name ("Delete Alice") |
| Tabs | WAI-ARIA tabs pattern: arrow keys switch tabs, Home/End, `aria-selected`, `aria-controls` |
| Shortcuts | Single-key shortcuts only when focus isn't in an editable field; can be turned off (WCAG 2.1.4); `?` opens the list |
| No traps | Nothing steals focus mid-spin; entry controls are `disabled`/`aria-disabled`, still discoverable |
| Focus visible | 2–3 px outline, offset, ≥ 3:1 contrast, never removed (`:focus-visible`) |
| Focus not obscured | Sticky headers/spin bar must not cover the focused element (scroll-margin) |

## 4. ARIA & names

- Wheel canvas: `role="img"` with `aria-label` e.g. "Wheel with 150 names. Use the entry list to review them." (updated on pool change, not per frame). The canvas itself is **not focusable**.
- Hub/Spin button: `aria-label="Spin the wheel"`; `aria-disabled="true"` + `aria-describedby` helper text when unavailable (e.g., "Add at least one name"). Prefer `aria-disabled` over `disabled` for the primary button so it stays focusable and explains itself; while spinning label changes to "Spinning…".
- Status/result live regions (both visually hidden, always in DOM):
  - `role="status"` (`aria-live="polite"`): "Spinning…" at start (once), "Winner: Charlie." at landing, "Added 4 names.", "Charlie removed. Undo available." Never announce per tick/frame.
  - Optional `role="alert"` only for blocking errors (randomness unavailable).
- `aria-busy="true"` on the wheel region during spin.
- Icon-only buttons have text via `aria-label`/visually hidden text; decorative SVG `aria-hidden="true"`.
- Form inputs have visible labels; errors via `aria-invalid` + `aria-describedby`; weight field announces range (`min`, `max`, `step`).
- Virtualised list: set `aria-rowcount`/`aria-rowindex` (or list semantics with `aria-setsize`/`aria-posinset`) so screen readers know the total (e.g., "item 12 of 150"). Keep focused row mounted when scrolling.
- Toasts use the polite live region; Undo toasts keep their action focusable and last ≥ 8 s (or persist until dismissed when the user is navigating by keyboard).
- Counters ("150 names · 148 on wheel") are text, not only visual.

## 5. Screen-reader experience (flow)
1. User tabs to entries, pastes names → hears "Added 4 names".
2. Activates "Spin the wheel" → hears "Spinning." (and optionally ticks if sound is on).
3. On landing → hears "Winner: Charlie. Spin number 12." Dialog opens with heading focused; actions available.
4. Reads wheel contents by browsing the entry list (the wheel image says where to look).
Spin duration can be shortened by the Spin-time setting or **Skip**; Reduced Motion shortens it automatically.

## 6. Reduced motion (and vestibular safety)

- Honour `prefers-reduced-motion: reduce` (live listener) and the in-app *Motion* override.
- Under reduced motion: no multi-rotation spin (≤ 0.8 s gentle rotate or instant jump + highlight), no pointer flap, no confetti, no pulses/bounces, no parallax, opacity-only dialog transitions, tick sounds off by default (winner announcement remains).
- It affects animation only. **Winner selection is untouched.**
- No flashing content > 3 flashes/second anywhere (confetti and strobing "wagon-wheel" effect considered: easing keeps peak speed moderate; reduced-motion removes it entirely).

## 7. Colour & contrast
- UI text ≥ 4.5:1; large text/UI components/focus indicators ≥ 3:1 (WCAG 1.4.3, 1.4.11).
- Wheel label colour chosen by computed luminance to maximise contrast against its slice; compact initials ≥ 3:1 minimum.
- Adjacent slices distinguished by hue **and** lightness step (helps colour-blind users); plus thin dividers in tier A/B.
- Status never colour-only (badges include text/icons).
- Support `forced-colors: active`: borders on buttons, visible focus, ensure pointer/hub are visible with system colours; canvas content unchanged (information is also in the list).
- Support `prefers-contrast: more` where practical (stronger borders/ring).
- Dark/light themes tested with a contrast checker; both persisted.

## 8. Targets, zoom, reflow
- Interactive targets ≥ 44×44 CSS px (≥ 24×24 is the WCAG 2.2 minimum; use 44 for touch).
- Reflow at 320 CSS px width and 400% zoom without two-dimensional scrolling (except the wheel itself shrinking).
- Text resizing to 200% works; layout uses rem/clamp, no fixed heights for text containers.
- Text spacing overrides don't clip content.

## 9. Sound
- Decision: sound defaults to **on**, but audio only ever starts as a result of the user pressing Spin (a user gesture); there is always a visible header toggle; the preference persists; nothing autoplays. Ticks and chime are non-essential: all information is also visual/textual.
- Provide independent toggles for ticks and winner sound and a volume control.

## 10. Touch & pointer
- Drag-and-drop has non-drag alternatives (move up/down buttons) (WCAG 2.5.7).
- No path-based gestures; single-pointer operation; pointer cancellation honoured (activate on `click`, not `pointerdown`).
- Hover-only information (slice tooltips) also available on focus/tap or in the list.

## 11. Timing
- Spin has no time limit on the user; results remain until dismissed; Undo toasts persistent for keyboard users.
- Users can skip the animation at any time.

## 12. Testing plan
- Automated: axe in Playwright for each state (empty, 150 entries, spinning, result dialog, import dialog, settings, fairness).
- Manual: keyboard-only walkthrough; NVDA+Firefox/Chrome, JAWS if available, VoiceOver (macOS Safari, iOS Safari), TalkBack (Android Chrome).
- Zoom 200%/400%, forced colours (Windows High Contrast), reduced motion (OS setting and in-app override), dark mode.
- Colour-blindness simulation on wheel palettes at n = 8, 30, 150.

## 13. Acceptance criteria
- [ ] Entire app operable with keyboard only, with visible focus.
- [ ] Spin/Skip/dialog actions announced; no announcements per frame.
- [ ] Reduced motion produces no sustained rotation and no confetti; same randomness path.
- [ ] axe: zero serious/critical violations in all states.
- [ ] Contrast checks pass in both themes; forced-colors usable.
- [ ] 320 px reflow and 200% text resize pass.
