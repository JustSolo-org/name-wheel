/**
 * poolStore.ts — Zustand store for round, spin counter, and used entries (no-repeat).
 */

import { create } from 'zustand';
import type { PoolState } from '../types';
import { useEntriesStore } from './entriesStore';

export interface PoolStoreState extends PoolState {
  markUsed: (id: string) => void;
  resetPool: () => void;
  incrementCounter: () => number;
}

export const usePoolStore = create<PoolStoreState>((set, get) => {
  // Subscribe to entry removals to clean up usedIds
  // A bit of a hacky subscription setup inside a Zustand store, but valid for isolation.
  useEntriesStore.subscribe((state, prevState) => {
    if (state.entries.length < prevState.entries.length) {
      const currentIds = new Set(state.entries.map((e) => e.id));
      const poolState = get();
      const newUsed = poolState.usedIds.filter((id) => currentIds.has(id));
      if (newUsed.length !== poolState.usedIds.length) {
        set({ usedIds: newUsed });
      }
    }
  });

  return {
    usedIds: [],
    spinCounter: 0,
    round: 1,

    markUsed: (id) =>
      set((state) => {
        if (state.usedIds.includes(id)) return state;
        return { usedIds: [...state.usedIds, id] };
      }),

    resetPool: () =>
      set((state) => ({
        usedIds: [],
        round: state.round + 1,
      })),

    incrementCounter: () => {
      let next = 0;
      set((state) => {
        next = state.spinCounter + 1;
        return { spinCounter: next };
      });
      return next;
    },
  };
});
