import { useState } from 'react';
import { useExpiryAlerts } from '@hooks/useData';
import { AlertTriangle, X, ChevronRight } from 'lucide-react';
import AlertsModal from './AlertsModal';

export default function ExpiryAlertBanner() {
  const [dismissed, setDismissed] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const { totalAlerts, isLoading } = useExpiryAlerts(30);

  if (isLoading || totalAlerts === 0 || dismissed) return null;

  return (
    <>
      <div className="bg-gradient-to-r from-red-500/10 via-red-500/5 to-transparent border border-red-500/20 rounded-xl px-4 py-3 mb-4 flex items-center justify-between gap-3 animate-in fade-in">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-1.5 rounded-lg bg-red-500/20 text-red-400 shrink-0">
            <AlertTriangle size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-red-300">
              {totalAlerts} document{totalAlerts !== 1 ? 's' : ''} expiring soon
            </p>
            <p className="text-xs text-red-400/70 truncate">
              Vehicle or driver documents need renewal within 30 days
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-500/20 text-red-300 text-xs font-semibold hover:bg-red-500/30 transition"
          >
            View All <ChevronRight size={14} />
          </button>
          <button
            onClick={() => setDismissed(true)}
            className="p-1 rounded-lg text-red-500/50 hover:text-red-300 hover:bg-red-500/10 transition"
            title="Dismiss"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <AlertsModal open={showModal} onClose={() => setShowModal(false)} />
    </>
  );
}
