/**
 * toastStore.ts — Lightweight in-app toast notifications with optional Undo.
 */

import { create } from 'zustand';
import { TOAST_MS, UNDO_TOAST_MS } from '../constants';
import type { Toast, ToastVariant } from '../types';
import { generateId } from '../utils/id';

export interface ToastOptions {
  variant?: ToastVariant;
  onUndo?: () => void;
  durationMs?: number;
}

export interface ToastStoreState {
  toasts: Toast[];
  show: (message: string, options?: ToastOptions) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

const MAX_VISIBLE = 4;

export const useToastStore = create<ToastStoreState>((set, get) => ({
  toasts: [],

  show: (message, options = {}) => {
    const id = generateId();
    const variant: ToastVariant = options.variant ?? 'info';
    const durationMs = options.durationMs ?? (options.onUndo ? UNDO_TOAST_MS : TOAST_MS);

    const toast: Toast = {
      id,
      message,
      variant,
      onUndo: options.onUndo,
      durationMs,
    };

    set((state) => {
      const next = [...state.toasts, toast];
      if (next.length > MAX_VISIBLE) {
        const evicted = next.splice(0, next.length - MAX_VISIBLE);
        for (const old of evicted) {
          const t = timers.get(old.id);
          if (t !== undefined) {
            clearTimeout(t);
            timers.delete(old.id);
          }
        }
      }
      return { toasts: next };
    });

    if (durationMs > 0) {
      const timer = setTimeout(() => {
        timers.delete(id);
        get().dismiss(id);
      }, durationMs);
      timers.set(id, timer);
    }

    return id;
  },

  dismiss: (id) => {
    const timer = timers.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timers.delete(id);
    }
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },

  clear: () => {
    for (const timer of timers.values()) {
      clearTimeout(timer);
    }
    timers.clear();
    set({ toasts: [] });
  },
}));

export const toast = {
  info: (message: string, options?: Omit<ToastOptions, 'variant'>) =>
    useToastStore.getState().show(message, { ...options, variant: 'info' }),
  success: (message: string, options?: Omit<ToastOptions, 'variant'>) =>
    useToastStore.getState().show(message, { ...options, variant: 'success' }),
  warning: (message: string, options?: Omit<ToastOptions, 'variant'>) =>
    useToastStore.getState().show(message, { ...options, variant: 'warning' }),
  error: (message: string, options?: Omit<ToastOptions, 'variant'>) =>
    useToastStore.getState().show(message, { ...options, variant: 'error' }),
};
