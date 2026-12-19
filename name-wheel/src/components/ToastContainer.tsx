import { X } from 'lucide-react';
import { useToastStore } from '../store/toastStore';

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  if (toasts.length === 0) return null;

  return (
    <div className="toast-stack" role="status" aria-live="polite" aria-relevant="additions">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.variant}`}>
          <span className="toast-message">{t.message}</span>
          {t.onUndo && (
            <button
              type="button"
              className="toast-undo-btn"
              onClick={() => {
                t.onUndo?.();
                dismiss(t.id);
              }}
            >
              Undo
            </button>
          )}
          <button
            type="button"
            className="toast-close-btn"
            onClick={() => dismiss(t.id)}
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
