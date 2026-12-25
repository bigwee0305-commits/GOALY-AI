import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { getTelegramWebApp } from '../session/telegram-runtime.js';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
  dismissToast: () => {},
});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastTone = 'success') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((current) => [...current.slice(-2), { id, message, tone }]);
      const timer = setTimeout(() => {
        timers.current.delete(id);
        setToasts((current) => current.filter((item) => item.id !== id));
      }, 3600);
      timers.current.set(id, timer);
    },
    [],
  );

  useEffect(() => {
    const activeTimers = timers.current;
    return () => {
      for (const timer of activeTimers.values()) clearTimeout(timer);
      activeTimers.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}
      {toasts.length > 0 && (
        <div aria-live="polite" className="goaly-toast-stack">
          {toasts.map((toast) => (
            <div
              className={`goaly-toast goaly-toast-${toast.tone}`}
              key={toast.id}
              role={toast.tone === 'error' ? 'alert' : 'status'}
            >
              <span aria-hidden="true" className="goaly-toast-dot" />
              <span className="goaly-toast-text">{toast.message}</span>
              <button
                aria-label="Xabarni yopish"
                className="goaly-toast-close"
                onClick={() => dismissToast(toast.id)}
                type="button"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

/**
 * Binds Telegram's native BackButton while `active` is true.
 * Gracefully no-ops in browsers outside Telegram Mini App.
 */
export function useTelegramBackButton(active: boolean, onBack: () => void): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    const backButton = getTelegramWebApp()?.BackButton;
    if (!backButton || !active) return;

    const handler = () => onBackRef.current();
    try {
      backButton.onClick?.(handler);
      backButton.show?.();
    } catch {
      // Ignore unsupported SDK implementations
    }

    return () => {
      try {
        backButton.offClick?.(handler);
        backButton.hide?.();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [active]);
}
