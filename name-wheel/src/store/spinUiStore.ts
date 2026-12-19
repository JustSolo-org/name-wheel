/**
 * spinUiStore.ts — Temporary UI state during spins. NOT persisted.
 */

import { create } from 'zustand';
import type { SpinUiPhase, Entry } from '../types';

export interface SpinUiState {
  phase: SpinUiPhase;
  result: { winner: Entry; spinNumber: number } | null;
  setPhase: (phase: SpinUiPhase) => void;
  setResult: (winner: Entry, spinNumber: number) => void;
  clearResult: () => void;
}

export const useSpinUiStore = create<SpinUiState>((set) => ({
  phase: 'idle',
  result: null,

  setPhase: (phase) => set({ phase }),
  
  setResult: (winner, spinNumber) => 
    set({ result: { winner, spinNumber }, phase: 'finished' }),
    
  clearResult: () => set({ result: null, phase: 'idle' }),
}));
