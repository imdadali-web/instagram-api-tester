import { createContext, useCallback, useContext, useState } from 'react';
import { IconAlert, IconCheckCircle, IconClose } from './Icons.jsx';

const ToastContext = createContext({
  addToast: () => {},
});

let toastCounter = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    ({ title, description = null, variant = 'success', durationMs = 4500 }) => {
      const id = `toast_${++toastCounter}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      if (durationMs > 0) {
        setTimeout(() => removeToast(id), durationMs);
      }
      return id;
    },
    [removeToast]
  );

  return (
    <ToastContext.Provider value={{ addToast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 top-4 z-[60] flex w-full max-w-sm flex-col gap-2.5"
      >
        {toasts.map((toast) => {
          const isError = toast.variant === 'error';
          const isWarning = toast.variant === 'warning';
          const borderAccent = isError
            ? 'border-[#FECACA] bg-white'
            : isWarning
            ? 'border-[#FDE68A] bg-white'
            : 'border-[#E2E8F0] bg-white';
          const iconTone = isError
            ? 'text-[#DC2626] bg-[#FEF2F2]'
            : isWarning
            ? 'text-[#D97706] bg-[#FFFBEB]'
            : 'text-[#16A34A] bg-[#F0FDF4]';

          return (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-[0_8px_24px_rgba(15,23,42,0.08)] transition-all ${borderAccent}`}
            >
              <span className={`mt-0.5 rounded-lg p-1.5 ${iconTone}`}>
                {isError || isWarning ? (
                  <IconAlert className="h-4 w-4" />
                ) : (
                  <IconCheckCircle className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#111827]">{toast.title}</p>
                {toast.description && (
                  <p className="mt-0.5 text-xs text-[#64748B]">{toast.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                aria-label="Dismiss notification"
                className="rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827]"
              >
                <IconClose className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
