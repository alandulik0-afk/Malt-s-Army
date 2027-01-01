import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 right-5 z-[90] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2.5rem)]"
    >
      {toasts.map((toast) => {
        const icon =
          toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#F472B6] shrink-0" />
          ) : toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-[#C084FC] shrink-0" />
          );

        const borderClass =
          toast.type === 'error'
            ? 'border-rose-500/40'
            : toast.type === 'success'
              ? 'border-[#F472B6]/40'
              : 'border-[#A855F7]/40';

        return (
          <div
            key={toast.id}
            className={`animate-fade-in flex items-start gap-3 px-4 py-3 rounded-lg bg-[#181222] border ${borderClass} shadow-xl text-sm text-[#F3EEF9]`}
          >
            <div className="mt-0.5">{icon}</div>
            <p className="flex-1 leading-snug">{toast.text}</p>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="text-[#847798] hover:text-[#F3EEF9] transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
