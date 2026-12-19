/**
 * persistence.ts — localStorage persistence for Zustand stores.
 * 
 * See DATA_MODEL §12 (Storage).
 */

import { STORAGE_PREFIX, PERSIST_DEBOUNCE_MS } from '../constants';
import type { Settings, HistoryItem, PoolState, Entry } from '../types';
import { useEntriesStore } from './entriesStore';
import { useSettingsStore } from './settingsStore';
import { useHistoryStore } from './historyStore';
import { usePoolStore } from './poolStore';

let persistTimeout: ReturnType<typeof setTimeout> | null = null;

/**
 * Loads the state from localStorage and populates the stores.
 * Handles missing or corrupt data gracefully.
 */
export function loadState(): void {
  try {
    const rawEntries = localStorage.getItem(`${STORAGE_PREFIX}:entries`);
    const rawSettings = localStorage.getItem(`${STORAGE_PREFIX}:settings`);
    const rawHistory = localStorage.getItem(`${STORAGE_PREFIX}:history`);
    const rawPool = localStorage.getItem(`${STORAGE_PREFIX}:pool`);

    if (rawEntries) {
      try {
        const entries = JSON.parse(rawEntries) as Entry[];
        const rawText = entries.map(e => e.name).join('\n');
        useEntriesStore.setState({ entries, rawText, undoSnapshot: null });
      } catch (e) {
        console.error('Failed to parse entries from storage', e);
      }
    }

    if (rawSettings) {
      try {
        const settings = JSON.parse(rawSettings) as Settings;
        // Merge with defaults to ensure new fields are present
        useSettingsStore.setState((s) => ({ settings: { ...s.settings, ...settings } }));
      } catch (e) {
        console.error('Failed to parse settings from storage', e);
      }
    }

    if (rawHistory) {
      try {
        const history = JSON.parse(rawHistory) as HistoryItem[];
        useHistoryStore.setState({ items: history });
      } catch (e) {
        console.error('Failed to parse history from storage', e);
      }
    }

    if (rawPool) {
      try {
        const pool = JSON.parse(rawPool) as PoolState;
        // Use defaults for missing fields
        usePoolStore.setState({ 
          usedIds: pool.usedIds || [], 
          spinCounter: pool.spinCounter || 0, 
          round: pool.round || 1 
        });
      } catch (e) {
        console.error('Failed to parse pool from storage', e);
      }
    }
  } catch (e) {
    console.error('Critical failure accessing localStorage', e);
  }
}

/**
 * Saves all state to localStorage synchronously.
 */
function saveState(): void {
  try {
    const entries = useEntriesStore.getState().entries;
    const settings = useSettingsStore.getState().settings;
    const history = useHistoryStore.getState().items;
    const pool = usePoolStore.getState();

    // Store separately as per spec to avoid quota issues on single massive strings
    localStorage.setItem(`${STORAGE_PREFIX}:entries`, JSON.stringify(entries));
    localStorage.setItem(`${STORAGE_PREFIX}:settings`, JSON.stringify(settings));
    localStorage.setItem(`${STORAGE_PREFIX}:history`, JSON.stringify(history));
    localStorage.setItem(`${STORAGE_PREFIX}:pool`, JSON.stringify({
      usedIds: pool.usedIds,
      spinCounter: pool.spinCounter,
      round: pool.round
    }));
  } catch (e) {
    console.error('Failed to save to localStorage. Quota exceeded?', e);
  }
}

/**
 * Subscribes to store changes and debounces writes to localStorage.
 */
export function setupPersistence(): () => void {
  const triggerSave = () => {
    if (persistTimeout) clearTimeout(persistTimeout);
    persistTimeout = setTimeout(saveState, PERSIST_DEBOUNCE_MS);
  };

  const unsubs = [
    useEntriesStore.subscribe(triggerSave),
    useSettingsStore.subscribe(triggerSave),
    useHistoryStore.subscribe(triggerSave),
    usePoolStore.subscribe(triggerSave),
  ];

  return () => unsubs.forEach((unsub) => unsub());
}
