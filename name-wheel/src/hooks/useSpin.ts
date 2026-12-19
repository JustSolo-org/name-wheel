import { useEffect, useRef, useState } from 'react';
import type { Layout, PoolSnapshot, SpinPlan } from '../types';
import { WheelEngine } from '../engine/WheelEngine';
import { useSettingsStore } from '../store/settingsStore';
import { buildPool, selectWinner } from '../engine/selection';
import { planSpin } from '../engine/spinPlan';
import { buildLayout } from '../engine/geometry';
import { useEntriesStore } from '../store/entriesStore';
import { usePoolStore } from '../store/poolStore';
import { useHistoryStore } from '../store/historyStore';
import { useSpinUiStore } from '../store/spinUiStore';
import { getSharedSource, isCryptoAvailable } from '../engine/random';
import { audioEngine } from '../engine/audio';
import { toast } from '../store/toastStore';

function getPointerAngle(side: string): number {
  switch (side) {
    case 'top': return 0;
    case 'right': return Math.PI / 2;
    case 'bottom': return Math.PI;
    case 'left':
    default: return (3 * Math.PI) / 2;
  }
}

export interface UseSpinResult {
  engine: WheelEngine | null;
  cryptoAvailable: boolean;
  spin: () => void;
  skip: () => void;
  cancel: () => void;
}

/**
 * Main hook connecting React to the WheelEngine and managing the spin pipeline.
 */
export function useSpin(
  canvasRef: React.RefObject<HTMLCanvasElement>,
  pointerRef: React.RefObject<HTMLElement>,
  liveLabelRef: React.RefObject<HTMLElement>
): UseSpinResult {
  const [engine, setEngine] = useState<WheelEngine | null>(null);
  const [cryptoAvailable] = useState(isCryptoAvailable);

  const entries = useEntriesStore((s) => s.entries);
  const usedIds = usePoolStore((s) => s.usedIds);
  const sliceMode = useSettingsStore((s) => s.settings.sliceMode);
  const labelMode = useSettingsStore((s) => s.settings.labelMode);
  const afterSpin = useSettingsStore((s) => s.settings.afterSpin);
  const pointerSide = useSettingsStore((s) => s.settings.pointerSide);
  const theme = useSettingsStore((s) => s.settings.theme);
  const soundEnabled = useSettingsStore((s) => s.settings.soundEnabled);
  const volume = useSettingsStore((s) => s.settings.volume);
  const tickSound = useSettingsStore((s) => s.settings.tickSound);
  const winnerSound = useSettingsStore((s) => s.settings.winnerSound);
  const setPhase = useSpinUiStore((s) => s.setPhase);
  const setResult = useSpinUiStore((s) => s.setResult);

  // Cache the latest pool & layout so spin() doesn't invalidate the bitmap cache
  const cachedPoolRef = useRef<PoolSnapshot | null>(null);
  const cachedLayoutRef = useRef<Layout | null>(null);

  // Keep audio engine config synced with settings
  useEffect(() => {
    audioEngine.setConfig(soundEnabled, volume, tickSound, winnerSound);
  }, [soundEnabled, volume, tickSound, winnerSound]);

  // Push label mode to engine
  useEffect(() => {
    if (engine) engine.setLabelMode(labelMode);
  }, [engine, labelMode]);

  // Track layout deps to push layout to engine
  useEffect(() => {
    if (!engine) return;

    const pool = buildPool(entries, { usedIds }, { afterSpin });
    const layout = buildLayout(pool, sliceMode, getPointerAngle(pointerSide));
    const usedSet = afterSpin === 'no-repeat' ? new Set(usedIds) : null;
    const names = entries
      .filter((e) => e.enabled && e.weight > 0 && (!usedSet || !usedSet.has(e.id)))
      .map((e) => e.name);

    cachedPoolRef.current = pool;
    cachedLayoutRef.current = layout;
    engine.setLayout(layout, names);
  }, [engine, entries, sliceMode, afterSpin, pointerSide, usedIds]);

  // Track theme (including system dark-mode listener)
  useEffect(() => {
    if (!engine) return;

    const applyTheme = () => {
      if (theme === 'system') {
        const isDark =
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches;
        engine.setTheme(isDark ? 'dark' : 'light');
      } else {
        engine.setTheme(theme);
      }
    };

    applyTheme();

    if (theme === 'system' && typeof window !== 'undefined') {
      const matcher = window.matchMedia('(prefers-color-scheme: dark)');
      matcher.addEventListener('change', applyTheme);
      return () => matcher.removeEventListener('change', applyTheme);
    }
  }, [engine, theme]);

  useEffect(() => {
    if (!canvasRef.current) return;
    const newEngine = new WheelEngine();
    newEngine.attach(
      canvasRef.current,
      pointerRef.current || undefined,
      liveLabelRef.current || undefined
    );

    newEngine.on('phase', (phase) => {
      if (phase === 'spinning') setPhase('spinning');
    });

    newEngine.on('cancelled', () => {
      setPhase('idle');
    });

    newEngine.on('landed', (plan: SpinPlan) => {
      const winnerId = plan.winnerEntryId;
      const winnerEntry = useEntriesStore.getState().entries.find((e) => e.id === winnerId);
      if (winnerEntry) {
        const spinNumber = usePoolStore.getState().incrementCounter();
        useHistoryStore.getState().addItem(winnerEntry, spinNumber);

        const currentAfterSpin = useSettingsStore.getState().settings.afterSpin;
        if (currentAfterSpin === 'no-repeat') {
          usePoolStore.getState().markUsed(winnerId);
        } else if (currentAfterSpin === 'remove') {
          useEntriesStore.getState().remove(winnerId);
        }

        setResult(winnerEntry, spinNumber);
      } else {
        setPhase('idle');
      }
    });

    setEngine(newEngine);

    return () => {
      newEngine.dispose();
      setEngine(null);
      cachedPoolRef.current = null;
      cachedLayoutRef.current = null;
    };
  }, [canvasRef, pointerRef, liveLabelRef, setPhase, setResult]);

  const spin = () => {
    if (!engine) return;
    if (!isCryptoAvailable()) {
      toast.error('Web Crypto API is unavailable. Spinning is disabled for fairness.');
      return;
    }

    try {
      const currentSettings = useSettingsStore.getState().settings;
      let pool = cachedPoolRef.current;
      let layout = cachedLayoutRef.current;

      // Only rebuild pool/layout if the cache is missing or out of sync with the engine
      if (!pool || !layout || engine.getLayout()?.version !== layout.version) {
        const currentEntries = useEntriesStore.getState().entries;
        const currentPoolState = usePoolStore.getState();

        pool = buildPool(currentEntries, currentPoolState, currentSettings);
        layout = buildLayout(pool, currentSettings.sliceMode, getPointerAngle(currentSettings.pointerSide));

        const usedSet = currentSettings.afterSpin === 'no-repeat' ? new Set(currentPoolState.usedIds) : null;
        const names = currentEntries
          .filter((e) => e.enabled && e.weight > 0 && (!usedSet || !usedSet.has(e.id)))
          .map((e) => e.name);

        cachedPoolRef.current = pool;
        cachedLayoutRef.current = layout;
        engine.setLayout(layout, names);
      }

      if (pool.entryIds.length === 0) {
        toast.warning('No eligible entries to spin. Add names or reset the pool.');
        return;
      }

      // Select Winner (INVARIANT I1: only here, before play, crypto only)
      const rng = getSharedSource();
      const winnerIndex = selectWinner(pool, rng);

      // Plan Spin
      const reducedMotion =
        currentSettings.motion === 'reduce' ||
        (currentSettings.motion === 'system' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches);

      const plan = planSpin(
        layout,
        winnerIndex,
        engine.getRotation(),
        currentSettings,
        reducedMotion,
        rng
      );

      // Pre-warm AudioContext inside the user gesture so frame 1 never stalls
      audioEngine.unlock();

      // Play using the already-cached bitmap
      engine.play(plan);
    } catch (e) {
      console.error(e);
      toast.error('Failed to start spin: ' + String(e));
    }
  };

  const skip = () => engine?.skip();
  const cancel = () => engine?.cancel();

  return { engine, cryptoAvailable, spin, skip, cancel };
}
