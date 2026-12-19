# DATA_MODEL

Types are shown as **interface sketches** for clarity.

## 1. Constants (single `constants.ts`)

| Constant | Value | Notes |
|---|---|---|
| `MAX_ENTRIES` | 10,000 | Hard cap (import/paste truncates with warning) |
| `RECOMMENDED_MAX_ENTRIES` | 1,000 | Show info note above this |
| `NAME_MAX_LEN` | 100 graphemes | Longer names truncated on input with notice |
| `WEIGHT_MIN` / `WEIGHT_MAX` | 0.01 / 1000 | |
| `WEIGHT_SCALE` | 100 | `unit = round(weight × 100)`; guarantees total ≤ 10⁹ < 2³² |
| `DEFAULT_WEIGHT` | 1 | |
| `HISTORY_MAX` | 500 | FIFO; oldest dropped |
| `PERSIST_DEBOUNCE_MS` | 400 | |
| `DURATION_MS` default/min/max | 6000 / 3000 / 10000 | |
| `CSV_MAX_BYTES` | 1,000,000 | Reject larger files |
| `STORAGE_VERSION` | 1 | Schema version |

## 2. Entities

```
Entry {
  id: string            // unique, stable, opaque (crypto.randomUUID or fallback); never reused
  name: string          // normalised display name (see §3)
  weight: number        // 0.01..1000, 2 decimals; 0 allowed = "excluded"
  enabled: boolean      // default true
}

Settings {
  theme: 'light' | 'dark' | 'system'
  soundEnabled: boolean; volume: number (0..1)
  tickSound: boolean; winnerSound: boolean
  confetti: boolean
  motion: 'system' | 'reduce' | 'full'
  durationMs: number
  sliceMode: 'equal' | 'proportional'     // default: 'proportional' if any weight ≠ 1... see §6
  afterSpin: 'keep' | 'no-repeat' | 'remove'
  labelMode: 'auto' | 'names' | 'initials' | 'none'
  showWeights: boolean
  pointerSide: 'top' | 'right'            // optional; default 'top'
  easing: 'quart' | 'quint' | 'friction'  // debug only
}

HistoryItem {
  id: string
  spinNumber: number        // monotonic, never reused, persists across clears? see §5
  entryId: string           // may no longer exist
  name: string              // snapshot at time of win
  timestamp: number         // epoch ms (UTC); display with Intl.DateTimeFormat
}

PoolState {
  usedIds: string[]         // for no-repeat; ids that already won in the current round
  spinCounter: number       // total spins ever (next spinNumber = counter + 1)
  round: number             // increments on pool reset (display "Round 2")
}

PersistedState {
  version: 1
  entries: Entry[]
  settings: Settings
  history: HistoryItem[]
  pool: PoolState
}
```

Derived (never persisted): `eligiblePool`, `Layout`, `PoolSnapshot`, colours, cache.

## 3. Name normalisation (`normaliseName`)

Applied on add, edit, paste, CSV import:
1. Unicode normalise NFC.
2. Remove control characters (U+0000–U+001F, U+007F–U+009F) and zero-width/bidi override chars (U+200B–U+200F, U+202A–U+202E, U+2060–U+2064, U+FEFF).
3. Replace tabs/newlines with a space; collapse runs of whitespace to a single space; trim.
4. If empty → ignored (not an entry).
5. If longer than `NAME_MAX_LEN` graphemes → truncate and flag a warning.
6. Preserve case and punctuation. Do **not** deduplicate automatically.

Duplicate detection (for badges and "Remove duplicates"): key = normalised name, lower-cased, using `toLocaleLowerCase()`; comparison only for display purposes.

## 4. Entry operations (store actions)

| Action | Rules |
|---|---|
| `addMany(lines)` | Parse text (§4.1), create entries with new ids, append in order, enforce `MAX_ENTRIES`. Return `{added, skippedEmpty, truncated, warnings}` |
| `update(id, patch)` | Validate name/weight; weight 0 allowed; invalid rejected without mutating |
| `remove(id)` | Removes from entries (+ from `usedIds`) |
| `setEnabled(id, bool)` | |
| `move(id, toIndex)` / `moveUp/Down` | Order = wheel order |
| `shuffle()` | Secure Fisher–Yates over **all** entries |
| `sortAZ()` | Locale-aware (`Intl.Collator`) |
| `clear()` | With confirm + single-level undo snapshot (8 s) |
| `removeDuplicates()` | Keeps first occurrence per duplicate key; undoable |
| `resetWeights()` | Set all to 1 |
| `replaceAll/appendFromImport(rows)` | From CSV dialog |
| `undo()` | Restores last snapshot of destructive action |

All actions are disallowed while `spinUi.phase === 'spinning'` (they throw/no-op and surface a toast).

### 4.1 Bulk paste parsing (textarea)
- Split on `\r\n|\n|\r`.
- Each non-empty (after trim) line = one entry.
- Optional weight separated by a **TAB** (spreadsheet copy/paste: `Alice⇥2`). If the part after the tab parses as a valid weight → used; if not → whole line (minus tab) is the name and a warning is added. Commas/semicolons are **not** parsed in the textarea (names may contain commas; use CSV import for that).
- Ignore empty lines; trim.
- `Alice\nBob\nCharlie\nDavid` → four entries.
- Paste of >`MAX_ENTRIES` lines → truncated with message.
- Textarea processing is on explicit "Add" (or Ctrl/Cmd+Enter); no per-keystroke parse.

## 5. History rules

- Entry is created **on reveal** (landed or skipped), never at spin start.
- `spinNumber = pool.spinCounter + 1`; `spinCounter` increments and is persisted. **Clear history** removes items but keeps `spinCounter` unless the user chooses **Reset** (clears history and sets `spinCounter = 0`; two separate actions: "Clear history" and "Reset counter" or one "Clear & reset" confirm).
- Capped at `HISTORY_MAX`.
- Display newest first: `#12 · Charlie · 14:03:22 · Oct 4`. Optional export as CSV (`spin,winner,timestamp_iso`), cells escaped against CSV injection (prefix `'` when starting with `= + - @`).

## 6. Slice mode default
`sliceMode` default `'proportional'`. If all eligible weights are equal the two modes are identical. UI shows a hint when weights differ and `equal` is selected: "Slices are equal in size; weights still change each name's odds."

## 7. No-repeat and remove-winner state

`afterSpin` is a single enum so the modes cannot conflict:

| afterSpin | After reveal |
|---|---|
| `keep` | Nothing changes |
| `no-repeat` | `usedIds.push(winnerId)`; winner leaves the *eligible pool* (and the wheel) but stays in the entries list with an "Already picked" badge |
| `remove` | Winner entry is deleted from `entries` |

Plus the **manual** "Remove winner" button in the result dialog, available in every mode (deletes the entry; if no-repeat, also removes id from `usedIds`).

**Pool definition:** `eligible = entries.filter(e => e.enabled && e.weight > 0 && !usedIds.has(e.id))`.

**Reset:** "Reset pool" clears `usedIds`, increments `round`, wheel returns to full. Auto-reset option (toggle "Start a new round automatically when everyone has been picked"; default off → show dialog "Everyone has been picked. Start a new round?").

**Edge cases:**
- Pool becomes empty after a spin → show result, then prompt as above; Spin disabled until reset/add.
- Last remaining eligible entry: still spinnable (trivial winner) with helper text.
- Entry edited while in `usedIds`: stays used (id-based). Renamed entries keep status.
- Entry deleted: removed from `usedIds`.
- Entry added during a round: immediately eligible.
- Weight changed on a used entry: no effect until reset.
- Disabled entries: never in pool; re-enabling a used entry does not clear used.
- Weighted entries in no-repeat: remaining weights stay as-is (probabilities renormalise among the remaining; heavy entries are likely earlier but not guaranteed).
- Changing `afterSpin` from `no-repeat` to something else: keep `usedIds` stored but ignored while not in `no-repeat`? **Decision:** clear nothing, ignore `usedIds` unless mode is `no-repeat`; show "Pool: n used" only in that mode. Switching back restores the same round.
- History is independent of the pool (history never filters).

## 8. Persistence

### 8.1 Keys (separate keys so large/rare writes don't rewrite everything)
```
namewheel:v1:entries   → Entry[]
namewheel:v1:settings  → Settings
namewheel:v1:history   → HistoryItem[]
namewheel:v1:pool      → PoolState
namewheel:v1:corrupt:* → raw backup of a failed parse (kept once)
```
Prefix includes schema version; migrations read the previous prefix and write the new one.

### 8.2 Write policy
- Subscribe to store slices; on change mark slice dirty; **debounce 400 ms** per slice; coalesce.
- Flush immediately on `visibilitychange → hidden` and `pagehide`.
- **Never** write during animation frames; `landed` commit triggers a debounced write after the spin.
- Wrap in `try/catch`; on `QuotaExceededError` show non-blocking notice and continue in memory.
- Size guard: refuse to persist > ~4 MB; warn user.
- Storage unavailable (private mode quirks) → in-memory only + notice.

### 8.3 Load/validate/migrate
1. Read each key; `JSON.parse` in try/catch.
2. Validate with hand-written type guards (no schema library): coerce/repair or drop invalid entries (bad weight → 1 with warning count; empty name → drop; duplicate ids → regenerate id; unknown settings → defaults).
3. Enforce limits (`MAX_ENTRIES`, `HISTORY_MAX`).
4. On total failure: defaults + save corrupt raw once + toast "Saved data couldn't be read; started fresh."
5. First run: seed with a small sample list (e.g., 6 sample names) so the wheel isn't empty; marked "Sample entries" and clearable.
6. `storage` event (other tab): optional — last-write-wins; reload slices when `document.visibilityState` becomes visible.

### 8.4 What is persisted
Entries (incl. weights, enabled), settings (theme, sound, motion, duration, modes), history, pool (usedIds, spinCounter, round). Not persisted: current phase, dialogs, search text, rotation θ (rest angle may reset to 0 on load), caches.

## 9. CSV import / export

### 9.1 Accepted formats
```
Name
Alice
Bob
Charlie
```
```
Name,Weight
Alice,1
Bob,2
Charlie,1
```
Also accepted: no header (single column of names, or two columns name,weight), delimiters `,` `;` `\t` (auto-detected from the first non-empty line, preferring the delimiter producing consistent column counts), UTF-8 with or without BOM, CRLF/LF/CR, RFC-4180 quoting (`"Smith, Jane"`, `""` escaped quote), blank lines ignored.

### 9.2 Header detection
First row is a header if its first cell equals (case-insensitive, trimmed) `name`/`names`/`entry`/`entries` **or** its second cell equals `weight`/`weights`/`odds`. Otherwise treated as data. Column order: if header found, map by header; else col 0 = name, col 1 = weight (if present).

### 9.3 Validation & errors
Result type: `{ rows: {name, weight, line}[], errors: {line, message}[], warnings: {line, message}[] }`.

| Case | Handling |
|---|---|
| File > `CSV_MAX_BYTES` | Reject whole file: "File is too large (max 1 MB)" |
| Not text / binary | Reject |
| Empty name | Skip, count in "skipped blank rows" |
| Weight missing | Use 1 |
| Weight non-numeric, negative, NaN, Infinity | **Row error**, row skipped (strict) — shown in preview |
| Weight < 0.01 (>0) or > 1000 | Row error: out of range |
| Weight 0 | Accepted (excluded from wheel), warning badge |
| >2 decimals | Rounded with warning |
| Name > 100 graphemes | Truncated with warning |
| Unterminated quote | Row/file error with line number |
| Inconsistent column counts | Warning; extra columns ignored |
| More than `MAX_ENTRIES` | Truncate with warning |
| Formula-like names (`=SUM()`) | Imported as plain text (no evaluation anywhere) |

### 9.4 Import UX
Choose file or paste CSV → **preview dialog**: counts (valid/skipped/errors/warnings), first 10 rows, per-error list with line numbers, radio **Append** / **Replace all**, Import button disabled if zero valid rows. Import is undoable.

### 9.5 Export
`Name,Weight[,Enabled]` with proper quoting; neutralise CSV-injection by prefixing `'` to cells starting with `= + - @ \t \r`. Download via Blob + `<a download>`.

## 10. Limits & performance notes
- Entry list virtualised above ~100 rows.
- Store updates for bulk operations are a single `set` (one render), not per-entry loops.
- Persisting 10,000 entries (~1 MB JSON) happens at most once per 400 ms burst.
