import { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Shuffle, SortAsc, Settings, RefreshCw, List, AlignLeft, Trash2, CopyMinus, Scale } from 'lucide-react';
import { useEntriesStore } from '../store/entriesStore';
import { useSpinUiStore } from '../store/spinUiStore';
import { usePoolStore } from '../store/poolStore';
import { useSettingsStore } from '../store/settingsStore';
import { toast } from '../store/toastStore';
import { WEIGHT_MAX, WEIGHT_MIN } from '../constants';

function WeightInput({
  value,
  disabled,
  label,
  onCommit,
}: {
  value: number;
  disabled: boolean;
  label: string;
  onCommit: (next: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const displayValue = draft ?? String(value);

  const commit = () => {
    if (draft === null) return;
    const trimmed = draft.trim();
    setDraft(null);
    if (trimmed === '') return;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > WEIGHT_MAX) return;
    const rounded = Math.round(parsed * 100) / 100;
    const normalized = rounded > 0 && rounded < WEIGHT_MIN ? WEIGHT_MIN : rounded;
    if (normalized !== value) onCommit(normalized);
  };

  return (
    <input
      type="number"
      min={0}
      max={WEIGHT_MAX}
      step="any"
      value={displayValue}
      disabled={disabled}
      aria-label={label}
      onFocus={() => setDraft(String(value))}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(null);
          e.currentTarget.blur();
        }
      }}
      style={{
        width: '58px',
        padding: '2px 5px',
        borderRadius: '4px',
        textAlign: 'right',
        fontSize: '0.84rem',
        fontVariantNumeric: 'tabular-nums',
      }}
    />
  );
}

export function EntryPanel({ onOpenSettings }: { onOpenSettings: () => void }) {
  const entries = useEntriesStore((s) => s.entries);
  const rawText = useEntriesStore((s) => s.rawText);
  const clear = useEntriesStore((s) => s.clear);
  const shuffle = useEntriesStore((s) => s.shuffle);
  const sortAZ = useEntriesStore((s) => s.sortAZ);
  const syncRawText = useEntriesStore((s) => s.syncRawText);
  const undo = useEntriesStore((s) => s.undo);
  const setEnabled = useEntriesStore((s) => s.setEnabled);
  const update = useEntriesStore((s) => s.update);
  const remove = useEntriesStore((s) => s.remove);
  const removeDuplicates = useEntriesStore((s) => s.removeDuplicates);
  const resetWeights = useEntriesStore((s) => s.resetWeights);

  const isSpinning = useSpinUiStore((s) => s.phase === 'spinning');
  const afterSpin = useSettingsStore((s) => s.settings.afterSpin);
  const usedIds = usePoolStore((s) => s.usedIds);

  const [mode, setMode] = useState<'text' | 'list'>('text');
  const [search, setSearch] = useState('');
  const listParentRef = useRef<HTMLDivElement>(null);

  const usedSet = useMemo(
    () => (afterSpin === 'no-repeat' ? new Set(usedIds) : null),
    [afterSpin, usedIds]
  );

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.name.toLowerCase().includes(q));
  }, [entries, search]);

  const activeCount = useMemo(
    () =>
      entries.filter((e) => e.enabled && e.weight > 0 && (!usedSet || !usedSet.has(e.id))).length,
    [entries, usedSet]
  );

  const virtualizer = useVirtualizer({
    count: filteredEntries.length,
    getScrollElement: () => listParentRef.current,
    estimateSize: () => 44,
    overscan: 10,
  });

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    syncRawText(e.target.value);
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) {
        return; // Preserve native undo inside text inputs
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [undo]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: 'var(--color-surface)' }}>
      {/* Toolbar */}
      <div className="toolbar" style={{ flexWrap: 'wrap' }}>
        <button className="toolbar-btn" onClick={shuffle} disabled={isSpinning || entries.length < 2}>
          <Shuffle size={18} />
          Shuffle
        </button>
        <button className="toolbar-btn" onClick={sortAZ} disabled={isSpinning || entries.length < 2}>
          <SortAsc size={18} />
          Sort
        </button>
        <button
          className="toolbar-btn"
          onClick={() => {
            const before = entries.length;
            removeDuplicates();
            const after = useEntriesStore.getState().entries.length;
            const removed = before - after;
            if (removed > 0) {
              toast.info(`Removed ${removed} duplicate${removed === 1 ? '' : 's'}.`, { onUndo: undo });
            } else {
              toast.info('No duplicates found.');
            }
          }}
          disabled={isSpinning || entries.length < 2}
          title="Remove duplicate names"
        >
          <CopyMinus size={18} />
          Dedupe
        </button>
        {mode === 'list' && (
          <button
            className="toolbar-btn"
            onClick={() => {
              resetWeights();
              toast.info('All weights reset to 1.', { onUndo: undo });
            }}
            disabled={isSpinning || entries.length === 0}
            title="Reset all weights to 1"
          >
            <Scale size={18} />
            Weights
          </button>
        )}
        <button
          className="toolbar-btn"
          onClick={() => setMode((m) => (m === 'text' ? 'list' : 'text'))}
          title={mode === 'text' ? 'Switch to weighted list editor' : 'Switch to bulk text editor'}
        >
          {mode === 'text' ? <List size={18} /> : <AlignLeft size={18} />}
          {mode === 'text' ? 'List' : 'Text'}
        </button>
        <button
          className="toolbar-btn"
          disabled={isSpinning || entries.length === 0}
          onClick={() => {
            const count = entries.length;
            clear();
            toast.info(`Cleared ${count} ${count === 1 ? 'entry' : 'entries'}.`, { onUndo: undo });
          }}
        >
          <RefreshCw size={18} />
          Clear
        </button>
        <button className="toolbar-btn" onClick={onOpenSettings} style={{ marginLeft: 'auto' }}>
          <Settings size={18} />
          Settings
        </button>
      </div>

      {/* Main Editor */}
      <div style={{ flex: 1, padding: '1rem', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        {mode === 'text' ? (
          <textarea
            className="editor-textarea"
            value={rawText}
            onChange={handleTextChange}
            disabled={isSpinning}
            placeholder="Paste names here... (one per line)"
          />
        ) : (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, gap: '0.5rem' }}>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${entries.length} entries...`}
              style={{
                padding: '6px 10px',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--color-border)',
                fontSize: '0.9rem',
              }}
            />
            <div
              ref={listParentRef}
              style={{
                flex: 1,
                overflowY: 'auto',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              {filteredEntries.length === 0 ? (
                <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--color-text-dim)', fontSize: '0.9rem' }}>
                  No matching entries.
                </div>
              ) : (
                <div style={{ height: `${virtualizer.getTotalSize()}px`, width: '100%', position: 'relative' }}>
                  {virtualizer.getVirtualItems().map((virtualRow) => {
                    const entry = filteredEntries[virtualRow.index];
                    if (!entry) return null;
                    const isUsed = usedSet ? usedSet.has(entry.id) : false;

                    return (
                      <div
                        key={entry.id}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          height: `${virtualRow.size}px`,
                          transform: `translateY(${virtualRow.start}px)`,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '0 8px',
                          borderBottom: '1px solid var(--color-border)',
                          opacity: entry.enabled && !isUsed ? 1 : 0.55,
                          fontSize: '0.9rem',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={entry.enabled}
                          disabled={isSpinning}
                          onChange={(e) => setEnabled(entry.id, e.target.checked)}
                          aria-label={`Enable ${entry.name}`}
                        />
                        <span
                          title={entry.name}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            textDecoration: isUsed ? 'line-through' : 'none',
                          }}
                        >
                          {entry.name}
                        </span>
                        <WeightInput
                          value={entry.weight}
                          disabled={isSpinning}
                          label={`Weight for ${entry.name}`}
                          onCommit={(next) => update(entry.id, { weight: next })}
                        />
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={isSpinning}
                          onClick={() => {
                            const removedName = entry.name;
                            remove(entry.id);
                            toast.info(`Removed "${removedName}".`, { onUndo: undo });
                          }}
                          aria-label={`Remove ${entry.name}`}
                          style={{ padding: '4px', color: 'var(--color-text-dim)' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        <div style={{ marginTop: '0.65rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--color-text-dim)', fontSize: '0.84rem' }}>
          <span className="tabular">{entries.length} {entries.length === 1 ? 'entry' : 'entries'}</span>
          {entries.length > 0 && (
            <span className="count-pill">
              {activeCount} active
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
