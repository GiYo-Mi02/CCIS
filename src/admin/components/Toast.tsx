import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useAdmin } from '../AdminContext';

const TOASTS = {
  success: { icon: CheckCircle2, tone: 'text-leaf' },
  error: { icon: XCircle, tone: 'text-admin-danger' },
  warning: { icon: AlertTriangle, tone: 'text-admin-warning' },
  info: { icon: Info, tone: 'text-forest' },
};

export default function ToastContainer() {
  const { toasts, dismissToast } = useAdmin();
  return (
    <div id="admin-toast-container" role="status" aria-live="polite" className="pointer-events-none fixed inset-x-3 top-18 z-60 space-y-2 sm:inset-x-auto sm:right-4 sm:w-96">
      {toasts.map(toast => {
        const { icon: Icon, tone } = TOASTS[toast.type];
        return (
          <div key={toast.id} className="animate-toast-in pointer-events-auto flex items-center gap-3 rounded-xl border border-forest/20 bg-card py-1 pr-1 pl-4 text-ink shadow-lift motion-reduce:animate-none">
            <Icon size={20} aria-hidden="true" className={`shrink-0 ${tone}`} />
            <p className="flex-1 py-2 text-sm font-medium">{toast.message}</p>
            <button type="button" onClick={() => dismissToast(toast.id)} aria-label="Dismiss" className="grid size-11 shrink-0 place-items-center rounded-lg text-ink-soft hover:bg-forest/8 focus-visible:outline-2 focus-visible:outline-forest">
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
