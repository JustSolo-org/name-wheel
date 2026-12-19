/**
 * settingsStore.ts — Zustand store for application settings.
 */

import { create } from 'zustand';
import type { Settings } from '../types';
import { DURATION_MS_DEFAULT } from '../constants';

export interface SettingsState {
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
}

export const defaultSettings: Settings = {
  theme: 'system',
  soundEnabled: true,
  volume: 0.8,
  tickSound: true,
  winnerSound: true,
  confetti: true,
  motion: 'system',
  durationMs: DURATION_MS_DEFAULT,
  sliceMode: 'proportional',
  afterSpin: 'keep',
  labelMode: 'auto',
  showWeights: true,
  pointerSide: 'left',
  easing: 'quart',
};

export const useSettingsStore = create<SettingsState>((set) => ({
  settings: defaultSettings,
  updateSettings: (patch) =>
    set((state) => ({
      settings: { ...state.settings, ...patch },
    })),
}));
