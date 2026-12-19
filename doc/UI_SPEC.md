# UI_SPEC

An original, modern interface. Do not replicate any existing wheel site's layout details, colours, copy, icons or assets. Visual direction: calm, high-contrast, slightly playful; the wheel is the hero.

## 1. Design tokens (CSS custom properties in `tokens.css`)

Define for both themes (`:root[data-theme="light"]`, `:root[data-theme="dark"]`); `system` resolves to one of them via JS (`matchMedia`) before first paint (inline tiny script or early module to avoid flash).

| Token group | Examples |
|---|---|
| Surfaces | `--bg`, `--surface`, `--surface-2`, `--border` |
| Text | `--text`, `--text-muted`, `--text-on-accent` |
| Accent | `--accent`, `--accent-hover`, `--accent-contrast`, `--focus-ring` |
| Status | `--danger`, `--success`, `--warning` |
| Shape | `--radius-s/m/l`, `--shadow-1/2` |
| Spacing | 4-px scale (`--space-1..8`) |
| Type | system UI stack; sizes 12/14/16/20/28/40 |

Contrast: all text/background pairs ≥ 4.5:1 (large text ≥ 3:1); focus ring ≥ 3:1 against adjacent colours. Wheel palettes are separate (WHEEL_ENGINE §6) but also contrast-checked.

## 2. Main layout

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Header:  [logo/title]                      [Sound] [Theme] [Fullscreen]  │
├───────────────────────────────────────────────┬──────────────────────────┤
│                                               │ ┌ Tabs: Entries | Results │
│                                               │ │      | Settings       │
│                  WHEEL AREA                   │ ├──────────────────────── │
│        (large, centred, visually dominant)    │ │ Bulk input (textarea)   │
│            pointer at top, hub = SPIN         │ │ [Add]   [Import CSV]    │
│                                               │ │ Search…  count: 150     │
│        [  Spin  ]  [Shuffle]  [Skip*]         │ │ ┌ list (virtualised) ─┐ │
│        live label: "Charlie"                  │ │ │ ⠿ ☑ Alice  [1] ✎ 🗑 │ │
│                                               │ │ │ …                   │ │
│                                               │ │ └─────────────────────┘ │
│                                               │ │ Shuffle · Sort · Clear  │
├───────────────────────────────────────────────┴──────────────────────────┤
│ Footer: "Winner selection uses browser cryptographic randomness." [Fairness]│
└──────────────────────────────────────────────────────────────────────────┘
```
`*` Skip appears only while spinning.

### Wheel area
- Wheel diameter = `min(container width, container height)` clamped 240–960 px, centred, with ≥ 16 px margin.
- **Pointer:** fixed marker at the top (or right per setting), overlapping the rim, with a small flap that deflects on tick crossings (cosmetic). Colour = accent; has a subtle shadow; must not hide a label at landing.
- **Hub:** circular `<button>` at the centre labelled "Spin", min 72 px desktop / 64 px mobile; shows a spinner-less static icon; disabled state when no eligible entries or while spinning (`aria-disabled`, visually dimmed).
- **Primary Spin button** also provided below the wheel (mobile-first, large, full width on phones). Hub and button are two entry points to the same action.
- **Live label** under/near pointer: shows the name currently under the pointer (idle: the name at rest). Hidden for reduced motion mid-spin.
- **Empty state:** dimmed placeholder wheel with text "Add names to get started".
- **One entry:** full circle; helper text "Add at least two names for a real draw." (spin still allowed).
- **Tier notices** (n>150): subtle info chip "Labels hidden at this size — the winner is shown at the pointer and below." with link to Enlarge.

### Controls under the wheel
`Spin` (primary), `Shuffle` (shuffles entry order; disabled while spinning), `Skip` (visible while spinning), optional `Enlarge`.

## 3. Entry panel

### 3.1 Bulk input (multiline)
- `<textarea>` (label "Add names, one per line"); placeholder shows `Alice⏎Bob⏎Charlie`.
- Buttons: **Add** (Ctrl/Cmd+Enter), **Import CSV**, **Clear box**.
- Parsing per DATA_MODEL §4.1; result toast: "Added 4 names" / "Added 98 names · 3 empty lines ignored".
- Paste of 1000+ lines must not freeze: parse synchronously (fast) but append in one store update.

### 3.2 Entry list (virtualised above ~100 rows)
Row anatomy (left→right): drag handle ⠿ (also keyboard "Move up/down" buttons in an overflow/menu), **enabled checkbox**, **name** (click or `✎` to edit inline; Enter saves, Esc cancels), **weight** number input (step 1, min 0.01, max 1000; shown only if "Show weights" setting on or any weight ≠ 1), **delete** button. Badges: "Duplicate", "Already picked", "Weight 0", "Disabled".
- Duplicate names allowed; duplicates get a subtle badge and an optional "Remove duplicates" action.
- Search box filters the *list view only* (does not change the wheel); shows "12 of 150"; highlights matches; clearing restores.
- Hover/focus a row → highlights its slice (overlay) and scrolls the live label; click row's slice icon → "Show on wheel" (brief highlight pulse; reduced-motion: static outline).
- Reordering: pointer drag **and** keyboard (Alt+↑/↓ or menu buttons). Reordering a virtualised list uses move buttons plus drag within the visible window; auto-scroll near edges.
- All inputs disabled (not removed) while a spin is running; `aria-disabled` + tooltip "Locked during spin".
- Row height fixed (e.g. 44 px) for virtualisation.

### 3.3 Bulk actions toolbar
`Shuffle order`, `Sort A–Z`, `Remove duplicates`, `Reset weights`, `Enable all`, `Clear all` (confirm dialog + Undo toast), `Export CSV`, `Reset pool` (visible in no-repeat mode).
Counters: "150 names · 148 on wheel" (excluded = disabled/0-weight/used).

## 4. CSV import dialog
Described in DATA_MODEL §9.4: file picker + drag-drop + paste area; preview table; errors list with line numbers; Append/Replace radios; primary "Import 148 names". Keyboard accessible; focus trapped (native `<dialog>`).

## 5. Winner experience

Sequence after landing (≤ 300 ms after final frame):
1. Wheel stays visible; the winning slice highlighted with an overlay outline (static ring; pulse unless reduced motion).
2. **Result dialog** (native `<dialog>`, non-blocking style: centred card over a light scrim) :

```
        WINNER
       Charlie            ← large, text wraps/truncates with title attr
   Spin #12 · round 2

 [ Remove winner ]  [ Spin again ]        (Close ✕ / Esc)
```
- `Spin again` = close dialog + start new spin (focus management: dialog closes, new spin starts from the hub/spin button; focus moves to Spin button).
- `Remove winner` = delete entry (undoable via toast), then focus returns to Spin button.
- Autofocus the primary action ("Spin again") — or the dialog heading; choose heading focus for screen readers and make buttons first in tab order after it.
- **Celebration (subtle, optional):** confetti ≤ 80 particles ≤ 1.5 s (disabled for reduced motion or user setting); winner chime (Web Audio, optional).
- Announce to screen readers via `aria-live="polite"`: "Winner: Charlie."
- Dialog respects `afterSpin`: in `no-repeat` mode text "Charlie won't be picked again until the pool resets"; in `remove` mode "Charlie was removed" (with Undo).
- If the pool is now empty: add inline message + "Start new round" button.

## 6. Results/History tab
List: `#12 · Charlie · 14:03:22 · 4 Oct` (locale formatted). Actions: **Clear history**, **Reset counter**, **Export CSV**. Empty state: "No spins yet." Virtualise beyond 200 items. Newest first. Max 500.

## 7. Settings tab

| Group | Controls |
|---|---|
| Appearance | Theme (Light / Dark / System), Label mode (Auto / Names / Initials / None) |
| Wheel | Slice size (Equal / Proportional to weight) with explanation, Pointer side (Top / Right) |
| Spin | Spin time slider 3–10 s, Motion (System / Reduce / Full) |
| After a spin | Keep / No repeat / Remove winner (radio group) + "auto-start new round" |
| Sound | Master on/off, Volume, Tick sound, Winner sound |
| Effects | Confetti |
| Data | Export entries CSV, Reset all data (confirm) |
| About / Trust | Randomness statement and link to Fairness Test |

Changes apply immediately and persist (debounced). Controls disabled during spin.

## 8. Fairness panel (overlay/dialog or tab)
See FAIRNESS.md. Entry point: footer link "Run a fairness test".

## 9. Responsive layouts

| Breakpoint | Layout |
|---|---|
| **Desktop ≥ 1100 px** | Two columns: wheel area flexible (fills remaining), side panel fixed 380–440 px; header + footer |
| **Tablet 700–1099 px** | If landscape/wide enough (≥ 900 px) wheel left + panel right (panel 340 px); otherwise wheel on top (height ≤ ~60 vh), panel below as full-width tabs |
| **Mobile < 700 px** | Single column: Wheel → large Spin button → Entry editor (textarea + list) → tabs for Results/Settings. Sticky Spin button optional (bottom) when wheel is scrolled out of view |

Rules: no horizontal scroll at 320 px width (reflow); 44×44 px minimum touch targets; wheel resizes via ResizeObserver with debounce; resizing never changes the selected winner (WHEEL_ENGINE §4.4). Safe-area insets respected on iOS. Orientation change handled like resize.

## 10. Microcopy & trust language

Allowed:
- "Winner selection uses browser cryptographic randomness."
- "The animation is for show — the winner is chosen before the wheel starts moving."
- Fairness page: "Statistical tests can reveal obvious problems but can't prove perfect randomness."
Not allowed: "perfectly random", "guaranteed fair", "unhackable", "100% unbiased".
Footer may include: "Everything runs in your browser. Your names are stored only on this device."

## 11. States & feedback
- **Toasts** (polite live region, 4–6 s; Undo toasts 8 s): added, imported, removed, cleared (with Undo), save failed.
- **Loading:** none required (static app); cache rebuild > 150 ms shows a subtle "Updating wheel…" indicator on the wheel edge.
- **Errors:** inline field errors for invalid weight/name; CSV errors in dialog; "Randomness unavailable" blocking banner.
- **Disabled spin reasons** shown as helper text beneath the button, not only via tooltip.

## 12. Keyboard shortcuts
| Key | Action |
|---|---|
| Enter / Space on focused Spin control | Spin |
| `S` (when focus not in a text field) | Spin (optional, documented in help) |
| Esc | Closes dialogs only (never skips a spin) |
| Skip button / Shift+Space (while spinning) | Skip to result (winner unchanged) |
| Ctrl/Cmd+Enter in textarea | Add names |
| `/` | Focus entry search (not while typing) |
| Alt+↑/↓ on a row | Reorder |
| `?` | Show shortcuts dialog |
Shortcuts never fire while typing in inputs, with modifier combos, or `event.repeat`.

## 13. Motion & visual polish guidelines
- UI transitions: 120–200 ms ease-out on opacity/transform only; none for reduced motion except opacity.
- Wheel rim: subtle gradient or ring in tier A only; no heavy shadows over the rotating layer (shadows belong on a static wrapper element, not inside the rotating bitmap).
- Pointer and hub are static layers above the wheel; never inside the rotating layer.
- Iconography: simple inline SVGs (own, original); no icon font.

## 14. Acceptance criteria
- [ ] All controls reachable and operable by keyboard.
- [ ] Layout verified at 320, 375, 768, 1024, 1440, 1920 px widths.
- [ ] Adding 4 pasted lines creates 4 entries; blank lines ignored.
- [ ] CSV with and without weights imports with preview and error reporting.
- [ ] Winner dialog actions work in all `afterSpin` modes.
- [ ] Theme switching does not disturb a running spin's outcome.
