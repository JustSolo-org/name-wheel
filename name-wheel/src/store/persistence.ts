/**
 * persistence.ts — Per-store debounced localStorage persistence with validation.
 *
 * See DATA_MODEL §12 (Storage).
 */

import { STORAGE_PREFIX, PERSIST_DEBOUNCE_MS, WEIGHT_MAX } from '../constants';
import type { Settings, HistoryItem, PoolState, Entry } from '../types';
import { useEntriesStore } from './entriesStore';
import { useSettingsStore } from './settingsStore';
import { useHistoryStore } from './historyStore';
import { usePoolStore } from './poolStore';

function isValidEntry(v: unknown): v is Entry {
  if (!v || typeof v !== 'object') return false;
  const e = v as Record<string, unknown>;
  return (
    typeof e.id === 'string' &&
    typeof e.name === 'string' &&
    typeof e.weight === 'number' &&
    Number.isFinite(e.weight) &&
    e.weight >= 0 &&
    e.weight <= WEIGHT_MAX &&
    typeof e.enabled === 'boolean'
  );
}

function isValidHistoryItem(v: unknown): v is HistoryItem {
  if (!v || typeof v !== 'object') return false;
  const h = v as Record<string, unknown>;
  return (
    typeof h.id === 'string' &&
    typeof h.spinNumber === 'number' &&
    typeof h.entryId === 'string' &&
    typeof h.name === 'string' &&
    typeof h.timestamp === 'number'
  );
}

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
        const parsed = JSON.parse(rawEntries);
        if (Array.isArray(parsed)) {
          const entries = parsed.filter(isValidEntry);
          const rawText = entries.map((e) => e.name).join('\n');
          useEntriesStore.setState({ entries, rawText, undoSnapshot: null });
        }
      } catch (e) {
        console.error('Failed to parse entries from storage', e);
      }
    }

    if (rawSettings) {
      try {
        const parsed = JSON.parse(rawSettings);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          useSettingsStore.setState((s) => ({
            settings: { ...s.settings, ...(parsed as Partial<Settings>) },
          }));
        }
      } catch (e) {
        console.error('Failed to parse settings from storage', e);
      }
    }

    if (rawHistory) {
      try {
        const parsed = JSON.parse(rawHistory);
        if (Array.isArray(parsed)) {
          useHistoryStore.setState({ items: parsed.filter(isValidHistoryItem) });
        }
      } catch (e) {
        console.error('Failed to parse history from storage', e);
      }
    }

    if (rawPool) {
      try {
        const parsed = JSON.parse(rawPool);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const pool = parsed as Partial<PoolState>;
          usePoolStore.setState({
            usedIds: Array.isArray(pool.usedIds)
              ? pool.usedIds.filter((id): id is string => typeof id === 'string')
              : [],
            spinCounter: typeof pool.spinCounter === 'number' && Number.isFinite(pool.spinCounter)
              ? pool.spinCounter
              : 0,
            round: typeof pool.round === 'number' && Number.isFinite(pool.round) && pool.round >= 1
              ? pool.round
              : 1,
          });
        }
      } catch (e) {
        console.error('Failed to parse pool from storage', e);
      }
    }
  } catch (e) {
    console.error('Critical failure accessing localStorage', e);
  }
}

function makeDebouncedWriter(write: () => void) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const trigger = () => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      try {
        write();
      } catch (e) {
        console.error('Failed to save to localStorage. Quota exceeded?', e);
      }
    }, PERSIST_DEBOUNCE_MS);
  };
  const cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };
  return { trigger, cancel };
}

/**
 * Subscribes to each store independently so changing e.g. theme never
 * re-serializes a 10,000-entry array to localStorage.
 */
export function setupPersistence(): () => void {
  const entriesWriter = makeDebouncedWriter(() => {
    const entries = useEntriesStore.getState().entries;
    localStorage.setItem(`${STORAGE_PREFIX}:entries`, JSON.stringify(entries));
  });

  const settingsWriter = makeDebouncedWriter(() => {
    const settings = useSettingsStore.getState().settings;
    localStorage.setItem(`${STORAGE_PREFIX}:settings`, JSON.stringify(settings));
  });

  const historyWriter = makeDebouncedWriter(() => {
    const history = useHistoryStore.getState().items;
    localStorage.setItem(`${STORAGE_PREFIX}:history`, JSON.stringify(history));
  });

  const poolWriter = makeDebouncedWriter(() => {
    const pool = usePoolStore.getState();
    localStorage.setItem(
      `${STORAGE_PREFIX}:pool`,
      JSON.stringify({
        usedIds: pool.usedIds,
        spinCounter: pool.spinCounter,
        round: pool.round,
      })
    );
  });

  const unsubs = [
    useEntriesStore.subscribe(entriesWriter.trigger),
    useSettingsStore.subscribe(settingsWriter.trigger),
    useHistoryStore.subscribe(historyWriter.trigger),
    usePoolStore.subscribe(poolWriter.trigger),
  ];

  return () => {
    unsubs.forEach((unsub) => unsub());
    entriesWriter.cancel();
    settingsWriter.cancel();
    historyWriter.cancel();
    poolWriter.cancel();
  };
}
