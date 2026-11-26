import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { CheckIcon, CloseIcon, InfoIcon, WarningIcon } from '@/components/icons';

type ToastKind = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

const ToastContext = createContext<{
  toast: (message: string, kind?: ToastKind) => void;
} | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, kind: ToastKind = 'success') => {
      const id = Date.now() + Math.random();
      setItems((current) => [...current.slice(-3), { id, kind, message }]);
      window.setTimeout(() => dismiss(id), 5000);
    },
    [dismiss],
  );

  const icons = useMemo(
    () => ({ success: CheckIcon, error: WarningIcon, info: InfoIcon }),
    [],
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
        aria-live="polite"
        aria-relevant="additions"
      >
        {items.map((item) => {
          const Icon = icons[item.kind];
          return (
            <div
              key={item.id}
              className={`toast pointer-events-auto flex items-start gap-3 rounded-lg border bg-white p-3.5 text-sm shadow-xl dark:bg-[#242430] ${
                item.kind === 'error'
                  ? 'border-[#e37d80] text-[#a4262c] dark:text-[#ff99a4]'
                  : item.kind === 'success'
                    ? 'border-[#9fd6a0] text-[#0e700e] dark:border-[#3f6e3e] dark:text-[#83d977]'
                    : 'border-[#9cc9e8] text-[#005fb8] dark:text-[#60cdff]'
              }`}
              role={item.kind === 'error' ? 'alert' : 'status'}
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1 text-[var(--text)]">{item.message}</span>
              <button
                type="button"
                className="icon-button -mr-1 -mt-1 h-7 w-7"
                onClick={() => dismiss(item.id)}
                aria-label="Fermer la notification"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast doit être utilisé dans <ToastProvider>');
  return context;
}
