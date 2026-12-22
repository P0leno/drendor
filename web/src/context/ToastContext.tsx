import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertCircle, Sparkles, X } from 'lucide-react';

interface ToastItem {
  id: number;
  message: string;
  kind: 'success' | 'error' | 'info';
}

interface ToastContextValue {
  pushToast: (message: string, kind?: ToastItem['kind']) => void;
}

const ToastContext = createContext<ToastContextValue>({
  pushToast: () => {},
});

let nextToastId = 1;

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((message: string, kind: ToastItem['kind'] = 'success') => {
    const id = nextToastId++;
    setToasts((prev) => [...prev.slice(-3), { id, message, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismiss = (id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div
        role="status"
        aria-live="polite"
        style={{
          position: 'fixed',
          right: 20,
          bottom: 'calc(env(safe-area-inset-bottom) + 20px)',
          zIndex: 250,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          maxWidth: 360,
          pointerEvents: 'none',
        }}
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="apple-glass apple-stage-enter"
            style={{
              pointerEvents: 'auto',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '12px 16px',
              borderRadius: 18,
              color: 'var(--label)',
              fontSize: 13.5,
              fontWeight: 600,
            }}
          >
            {t.kind === 'success' && <CheckCircle2 size={17} color="var(--green)" style={{ flexShrink: 0 }} />}
            {t.kind === 'error' && <AlertCircle size={17} color="var(--accent)" style={{ flexShrink: 0 }} />}
            {t.kind === 'info' && <Sparkles size={17} color="var(--accent)" style={{ flexShrink: 0 }} />}
            <span style={{ flex: 1 }}>{t.message}</span>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--label-3)',
                cursor: 'pointer',
                padding: 4,
                display: 'flex',
              }}
              aria-label="Закрыть уведомление"
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
