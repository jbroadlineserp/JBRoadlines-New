import { AlertTriangle, X } from 'lucide-react';

export default function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title = 'Confirm Action',
  message = 'Are you sure you want to proceed?',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger', // 'danger' | 'warning' | 'info'
  loading = false,
}) {
  if (!open) return null;

  const variantStyles = {
    danger:  { icon: 'text-red-500 bg-red-500/10', btn: 'bg-red-600 hover:bg-red-700 text-white' },
    warning: { icon: 'text-amber-500 bg-amber-500/10', btn: 'bg-amber-600 hover:bg-amber-700 text-white' },
    info:    { icon: 'text-blue-500 bg-blue-500/10', btn: 'bg-blue-600 hover:bg-blue-700 text-white' },
  };

  const vs = variantStyles[variant] || variantStyles.danger;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-surface-800 border border-surface-700/60 rounded-2xl shadow-2xl w-full max-w-md p-6 animate-in fade-in zoom-in">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1 rounded-lg text-surface-400 hover:text-surface-200 hover:bg-surface-700/50 transition"
        >
          <X size={18} />
        </button>

        <div className="flex flex-col items-center text-center">
          <div className={`p-3 rounded-full mb-4 ${vs.icon}`}>
            <AlertTriangle size={28} />
          </div>
          <h3 className="text-lg font-bold text-surface-100 mb-2">{title}</h3>
          <p className="text-sm text-surface-400 mb-6">{message}</p>
        </div>

        <div className="flex gap-3">
          <button
            onClick={onClose}
            disabled={loading}
            className="flex-1 px-4 py-2.5 rounded-xl border border-surface-600 text-surface-200 font-medium text-sm hover:bg-surface-700 transition disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className={`flex-1 px-4 py-2.5 rounded-xl font-medium text-sm transition disabled:opacity-50 flex items-center justify-center gap-2 ${vs.btn}`}
          >
            {loading && (
              <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            )}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
