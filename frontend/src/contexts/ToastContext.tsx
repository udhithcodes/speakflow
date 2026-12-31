import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, Info, X } from 'lucide-react';

interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success';
}

interface ToastContextValue {
  pushToast: (message: string, tone?: 'info' | 'success') => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((message: string, tone: 'info' | 'success' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismiss = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed top-16 left-3 right-3 sm:left-auto sm:right-4 z-50 flex flex-col gap-2 lg:top-auto lg:bottom-6 sm:max-w-sm"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`animate-fade-in flex items-start gap-3 rounded-xl border px-4 py-3 shadow-soft ${toast.tone === 'success'
              ? 'bg-espresso border-sky-blue text-ice-white'
              : 'bg-steel-blue border-sky-blue/70 text-ice-white'
              }`}
          >
            {toast.tone === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-blue" />
            ) : (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-blue" />
            )}
            <p className="text-sm font-medium leading-snug">{toast.message}</p>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
              className="ml-auto text-ice-white/80 hover:text-sky-blue cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
