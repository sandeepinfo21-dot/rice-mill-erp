import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useAppStore } from '@/store/appStore';

export function ToastContainer() {
  const { toasts, dismissToast } = useAppStore();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm w-full px-3 sm:px-0 no-print">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`flex items-start gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium bg-card animate-in slide-in-from-bottom-2 ${
            t.type === 'success'
              ? 'border-emerald-200 text-emerald-900'
              : t.type === 'error'
              ? 'border-rose-200 text-rose-900'
              : 'border-sky-200 text-sky-900'
          }`}
        >
          {t.type === 'success' && <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />}
          {t.type === 'error' && <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />}
          {t.type === 'info' && <Info className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />}
          <span className="flex-1 leading-snug">{t.title}</span>
          <button onClick={() => dismissToast(t.id)} className="text-slate-400 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
