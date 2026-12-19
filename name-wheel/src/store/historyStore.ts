/**
 * historyStore.ts — Zustand store for history of spins.
 */

import { create } from 'zustand';
import type { HistoryItem, Entry } from '../types';
import { HISTORY_MAX } from '../constants';
import { generateId } from '../utils/id';

export interface HistoryState {
  items: HistoryItem[];
  addItem: (entry: Entry, spinNumber: number) => void;
  clearHistory: () => void;
  resetCounter: () => void;
}

export const useHistoryStore = create<HistoryState>((set) => ({
  items: [],
  
  addItem: (entry, spinNumber) =>
    set((state) => {
      const newItem: HistoryItem = {
        id: generateId(),
        spinNumber,
        entryId: entry.id,
        name: entry.name,
        timestamp: Date.now(),
      };
      const newItems = [newItem, ...state.items];
      if (newItems.length > HISTORY_MAX) {
        newItems.length = HISTORY_MAX;
      }
      return { items: newItems };
    }),
    
  clearHistory: () => set({ items: [] }),
  
  resetCounter: () => set({ items: [] }), // UI might want to clear history when counter resets
}));
