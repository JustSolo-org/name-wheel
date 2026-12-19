/**
 * entriesStore.ts — Zustand store for entries management.
 * 
 * See DATA_MODEL §4.
 */

import { create } from 'zustand';
import { MAX_ENTRIES, DEFAULT_WEIGHT } from '../constants';
import type { Entry, AddManyResult, CsvRow } from '../types';
import { generateId } from '../utils/id';
import { normaliseName } from '../utils/text';
import { shuffleInPlace } from '../engine/selection';
import { useSpinUiStore } from './spinUiStore';

export interface EntriesState {
  entries: Entry[];
  rawText: string;
  undoSnapshot: Entry[] | null;
  
  addMany: (lines: string[]) => AddManyResult;
  update: (id: string, patch: Partial<Omit<Entry, 'id'>>) => void;
  remove: (id: string) => void;
  setEnabled: (id: string, enabled: boolean) => void;
  move: (id: string, toIndex: number) => void;
  shuffle: () => void;
  sortAZ: () => void;
  clear: () => void;
  removeDuplicates: () => void;
  resetWeights: () => void;
  replaceAllFromImport: (rows: CsvRow[]) => void;
  appendFromImport: (rows: CsvRow[]) => AddManyResult;
  syncRawText: (rawText: string) => void;
  undo: () => void;
}

export const useEntriesStore = create<EntriesState>((set, get) => {
  // Helper to prevent mutations during spin
  const isSpinning = () => useSpinUiStore.getState().phase === 'spinning';

  const setWithText = (fn: (state: EntriesState) => Partial<EntriesState>) => {
    set((state) => {
      const next = fn(state);
      if (next.entries && next.rawText === undefined) {
         next.rawText = next.entries.map(e => e.name).join('\n');
      }
      return next;
    });
  };

  return {
    entries: [],
    rawText: '',
    undoSnapshot: null,

    addMany: (lines: string[]) => {
      if (isSpinning()) return { added: 0, skippedEmpty: 0, truncated: 0, warnings: [] };
      
      const state = get();
      const currentCount = state.entries.length;
      let added = 0;
      let skippedEmpty = 0;
      let truncated = 0;
      const warnings: string[] = [];
      const newEntries: Entry[] = [];
      
      for (const line of lines) {
        if (currentCount + added >= MAX_ENTRIES) {
          truncated = lines.length - added - skippedEmpty;
          warnings.push(`Truncated to maximum of ${MAX_ENTRIES} entries.`);
          break;
        }
        
        const { name, truncated: nameTrunc } = normaliseName(line);
        if (!name) {
          skippedEmpty++;
          continue;
        }
        
        if (nameTrunc && warnings.length < 5) {
          warnings.push(`Name "${name}" was truncated.`);
        }
        
        newEntries.push({
          id: generateId(),
          name,
          weight: DEFAULT_WEIGHT,
          enabled: true
        });
        added++;
      }
      
      if (added > 0) {
        setWithText((s) => ({
          undoSnapshot: s.entries,
          entries: [...s.entries, ...newEntries]
        }));
      }
      
      return { added, skippedEmpty, truncated, warnings };
    },

    syncRawText: (rawText: string) => {
      if (isSpinning()) return;
      
      setWithText((s) => {
        const lines = rawText.split('\n');
        const currentEntries = s.entries;
        const newEntries: Entry[] = [];

        // Build a queue of existing entries keyed by normalised name so deleting/inserting
        // lines preserves IDs (keeping no-repeat usedIds and history aligned).
        const byName = new Map<string, Entry[]>();
        for (const entry of currentEntries) {
          const list = byName.get(entry.name);
          if (list) list.push(entry);
          else byName.set(entry.name, [entry]);
        }

        let changed = false;
        
        for (let i = 0; i < lines.length; i++) {
          if (newEntries.length >= MAX_ENTRIES) break;
          const { name } = normaliseName(lines[i] || '');
          if (!name) continue;
          
          const queue = byName.get(name);
          if (queue && queue.length > 0) {
            newEntries.push(queue.shift()!);
          } else {
            changed = true;
            newEntries.push({
              id: generateId(),
              name,
              weight: DEFAULT_WEIGHT,
              enabled: true
            });
          }
        }
        
        if (newEntries.length !== currentEntries.length) {
          changed = true;
        }
        
        if (!changed && rawText === s.rawText) return s;
        
        // Return rawText explicitly to prevent setWithText from computing it without blank lines!
        return { entries: newEntries, rawText };
      });
    },

    update: (id, patch) => {
      if (isSpinning()) return;
      setWithText((s) => ({
        undoSnapshot: s.entries,
        entries: s.entries.map((e) => {
          if (e.id === id) {
            const updated = { ...e, ...patch };
            if (patch.name !== undefined) {
              updated.name = normaliseName(patch.name).name || 'Unnamed';
            }
            return updated;
          }
          return e;
        })
      }));
    },

    remove: (id) => {
      if (isSpinning()) return;
      setWithText((s) => ({
        undoSnapshot: s.entries,
        entries: s.entries.filter((e) => e.id !== id)
      }));
    },

    setEnabled: (id, enabled) => {
      if (isSpinning()) return;
      setWithText((s) => ({
        entries: s.entries.map((e) => (e.id === id ? { ...e, enabled } : e))
      }));
    },

    move: (id, toIndex) => {
      if (isSpinning()) return;
      setWithText((s) => {
        const idx = s.entries.findIndex((e) => e.id === id);
        if (idx === -1 || idx === toIndex) return {};
        const newEntries = [...s.entries];
        const [moved] = newEntries.splice(idx, 1);
        if (moved) newEntries.splice(toIndex, 0, moved);
        return { undoSnapshot: s.entries, entries: newEntries };
      });
    },

    shuffle: () => {
      if (isSpinning()) return;
      setWithText((s) => {
        const newEntries = [...s.entries];
        shuffleInPlace(newEntries);
        return { undoSnapshot: s.entries, entries: newEntries };
      });
    },

    sortAZ: () => {
      if (isSpinning()) return;
      setWithText((s) => {
        const newEntries = [...s.entries].sort((a, b) => 
          a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
        );
        return { undoSnapshot: s.entries, entries: newEntries };
      });
    },

    clear: () => {
      if (isSpinning()) return;
      setWithText((s) => ({ undoSnapshot: s.entries, entries: [] }));
    },

    removeDuplicates: () => {
      if (isSpinning()) return;
      setWithText((s) => {
        const seen = new Set<string>();
        const newEntries = s.entries.filter((e) => {
          const key = e.name.toLowerCase();
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        if (newEntries.length === s.entries.length) return {};
        return { undoSnapshot: s.entries, entries: newEntries };
      });
    },

    resetWeights: () => {
      if (isSpinning()) return;
      setWithText((s) => ({
        undoSnapshot: s.entries,
        entries: s.entries.map((e) => ({ ...e, weight: DEFAULT_WEIGHT }))
      }));
    },

    replaceAllFromImport: (rows: CsvRow[]) => {
      if (isSpinning()) return;
      
      const newEntries: Entry[] = [];
      const limit = Math.min(rows.length, MAX_ENTRIES);
      
      for (let i = 0; i < limit; i++) {
        const row = rows[i]!;
        newEntries.push({
          id: generateId(),
          name: normaliseName(row.name).name,
          weight: row.weight,
          enabled: true
        });
      }
      
      setWithText((s) => ({ undoSnapshot: s.entries, entries: newEntries }));
    },

    appendFromImport: (rows: CsvRow[]) => {
      if (isSpinning()) return { added: 0, skippedEmpty: 0, truncated: 0, warnings: [] };
      
      const state = get();
      const currentCount = state.entries.length;
      let added = 0;
      let truncated = 0;
      const warnings: string[] = [];
      const newEntries: Entry[] = [];
      
      for (const row of rows) {
        if (currentCount + added >= MAX_ENTRIES) {
          truncated = rows.length - added;
          warnings.push(`Truncated to maximum of ${MAX_ENTRIES} entries.`);
          break;
        }
        
        newEntries.push({
          id: generateId(),
          name: normaliseName(row.name).name,
          weight: row.weight,
          enabled: true
        });
        added++;
      }
      
      if (added > 0) {
        setWithText((s) => ({
          undoSnapshot: s.entries,
          entries: [...s.entries, ...newEntries]
        }));
      }
      
      return { added, skippedEmpty: 0, truncated, warnings };
    },

    undo: () => {
      if (isSpinning()) return;
      setWithText((s) => {
        if (!s.undoSnapshot) return {};
        return { entries: s.undoSnapshot, undoSnapshot: null };
      });
    }
  };
});
