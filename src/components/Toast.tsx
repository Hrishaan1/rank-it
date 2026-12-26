import { useCallback, useRef, useState } from 'react';

export type ToastAction = { label: string; run: () => void };
export type ToastState = { id: number; message: string; action?: ToastAction } | null;
export type Notify = (message: string, action?: ToastAction) => void;

export function useToast(): { toast: ToastState; notify: Notify; dismiss: () => void } {
  const [toast, setToast] = useState<ToastState>(null);
  const timer = useRef<number | null>(null);
  const seq = useRef(0);

  const clear = () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const dismiss = useCallback(() => {
    clear();
    setToast(null);
  }, []);

  const notify = useCallback<Notify>((message, action) => {
    clear();
    seq.current += 1;
    const id = seq.current;
    setToast({ id, message, action });
    timer.current = window.setTimeout(
      () => {
        setToast((cur) => (cur && cur.id === id ? null : cur));
      },
      action ? 6500 : 3600,
    );
  }, []);

  return { toast, notify, dismiss };
}

export function Toast({ toast, onDismiss }: { toast: ToastState; onDismiss: () => void }) {
  if (!toast) return null;
  return (
    <div className="toast" role="status" aria-live="polite">
      <span className="toast-msg">{toast.message}</span>
      {toast.action ? (
        <button
          type="button"
          className="toast-action"
          onClick={() => {
            const action = toast.action;
            onDismiss();
            action?.run();
          }}
        >
          {toast.action.label}
        </button>
      ) : (
        <button type="button" className="toast-close" aria-label="Dismiss message" onClick={onDismiss}>
          ×
        </button>
      )}
    </div>
  );
}
