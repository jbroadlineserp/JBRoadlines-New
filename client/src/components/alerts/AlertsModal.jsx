import { useNavigate } from 'react-router-dom';
import { useExpiryAlerts } from '@hooks/useData';
import { formatDate, daysUntil, isExpired } from '@utils';
import { X, AlertTriangle, Truck, User, ExternalLink } from 'lucide-react';

const DOC_LABEL_MAP = {
  rc: 'RC Book',
  insurance: 'Insurance',
  pollution: 'PUC',
  fitness: 'Fitness Certificate',
  permit: 'Permit',
  nationalPermit: 'National Permit',
  statePermit: 'State Permit',
  roadTax: 'Road Tax',
  lifetimeTax: 'Lifetime Tax',
  cll: 'CLL',
  loanClosing: 'Loan Closing',
  cylinderInsurance: 'VLTD',
  speedGovernor: 'Speed Governor',
  absCertificate: 'ABS Certificate',
};

export default function AlertsModal({ open, onClose }) {
  const navigate = useNavigate();
  const { vehicleAlerts, driverAlerts, isLoading } = useExpiryAlerts(30);

  if (!open) return null;

  const getVehicleDocAlerts = (vehiclesList) => {
    const list = [];
    const docTypes = [
      'rc', 'insurance', 'pollution', 'fitness', 'permit',
      'nationalPermit', 'statePermit', 'roadTax', 'lifetimeTax',
      'cll', 'loanClosing', 'cylinderInsurance', 'speedGovernor', 'absCertificate'
    ];
    
    vehiclesList.forEach((v) => {
      docTypes.forEach((type) => {
        const doc = v.documents?.[type];
        if (doc && doc.expiryDate) {
          const days = daysUntil(doc.expiryDate);
          if (days !== null && days <= 30) {
            list.push({
              _id: `${v._id}-${type}`,
              vehicleId: v._id,
              registrationNumber: v.registrationNumber || 'Unknown',
              docType: type,
              expiryDate: doc.expiryDate,
              days,
              expired: days < 0,
            });
          }
        }
      });
    });
    
    return list.sort((a, b) => a.days - b.days);
  };

  const vehicleDocAlerts = getVehicleDocAlerts(vehicleAlerts);
  const totalAlerts = vehicleDocAlerts.length + driverAlerts.length;

  const renderAlertItem = (item, type, linkPath) => {
    const expired = type === 'vehicle' ? item.expired : isExpired(item.licenseExpiryDate);
    const days = type === 'vehicle' ? item.days : daysUntil(item.licenseExpiryDate);
    const docType = type === 'vehicle'
      ? (DOC_LABEL_MAP[item.docType] || 'Unknown')
      : 'Driving License';

    const name = type === 'vehicle'
      ? item.registrationNumber
      : item.name;

    let severityClass = 'border-l-green-500 bg-green-500/5';
    if (expired) severityClass = 'border-l-red-500 bg-red-500/5';
    else if (days !== null && days <= 7) severityClass = 'border-l-red-500 bg-red-500/5';
    else if (days !== null && days <= 15) severityClass = 'border-l-red-400 bg-red-500/5';
    else if (days !== null && days <= 30) severityClass = 'border-l-red-300 bg-red-500/5';

    const expiryStatusText = expired
      ? `Expired ${Math.abs(days)} day${Math.abs(days) !== 1 ? 's' : ''} ago`
      : days === 0
      ? 'Expires Today'
      : `Expires in ${days} day${days !== 1 ? 's' : ''}`;

    return (
      <div key={`${type}-${item._id}`}
        className={`flex items-center justify-between p-3 rounded-lg border border-surface-700/60 border-l-4 ${severityClass} hover:bg-surface-700/50 transition`}>
        <div className="flex items-center gap-3 min-w-0">
          <div className={`p-2 rounded-lg shrink-0 ${
            type === 'vehicle'
              ? 'bg-blue-500/10 text-blue-400'
              : 'bg-purple-500/10 text-purple-400'
          }`}>
            {type === 'vehicle' ? <Truck size={16} /> : <User size={16} />}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-surface-100 truncate">{name}</p>
            <p className="text-xs text-surface-400">
              {docType} — <span className="text-red-400 font-medium">{expiryStatusText}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded-full ${
            expired ? 'bg-red-500/20 text-red-400' :
            days <= 7 ? 'bg-red-500/20 text-red-400' :
            days <= 15 ? 'bg-red-500/20 text-red-400' :
            'bg-red-500/10 text-red-400'
          }`}>
            {expired ? 'EXPIRED' : days === 0 ? 'TODAY' : `${days}d`}
          </span>
          <button
            onClick={() => { navigate(linkPath); onClose(); }}
            className="p-1.5 rounded-lg text-surface-400 hover:text-brand hover:bg-brand/10 transition"
            title={`Go to ${type}`}
          >
            <ExternalLink size={14} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-start justify-center pt-[10vh] p-4">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-surface-800 border border-surface-700/60 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col animate-in fade-in zoom-in">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-surface-700/60">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-red-500/10 text-red-400">
              <AlertTriangle size={20} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-surface-100">Document Expiry Alerts</h2>
              <p className="text-xs text-surface-400">
                {totalAlerts} document{totalAlerts !== 1 ? 's' : ''} expiring within 30 days
              </p>
            </div>
          </div>
          <button onClick={onClose}
            className="p-1.5 rounded-lg text-surface-400 hover:text-surface-200 hover:bg-surface-700/50 transition">
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <div className="loader-spinner" />
            </div>
          ) : totalAlerts === 0 ? (
            <div className="text-center py-12">
              <div className="p-3 rounded-full bg-emerald-500/10 text-emerald-400 inline-flex mb-3">
                <AlertTriangle size={28} />
              </div>
              <p className="text-surface-400 text-sm">All documents are up to date!</p>
              <p className="text-surface-500 text-xs mt-1">No documents expiring within the next 30 days.</p>
            </div>
          ) : (
            <>
              {/* Vehicle Alerts */}
              {vehicleDocAlerts.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-surface-400 uppercase tracking-wider mb-2 flex items-center gap-2">
                    <Truck size={12} /> Vehicle Documents ({vehicleDocAlerts.length})
                  </h3>
                  <div className="space-y-2">
                    {vehicleDocAlerts.map((v) => renderAlertItem(v, 'vehicle', `/fleet/${v.vehicleId}`))}
                  </div>
                </div>
              )}

              {/* Driver Alerts */}
              {driverAlerts.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-surface-400 uppercase tracking-wider mb-2 flex items-center gap-2">
                    <User size={12} /> Driver Licenses ({driverAlerts.length})
                  </h3>
                  <div className="space-y-2">
                    {driverAlerts.map((d) => renderAlertItem(d, 'driver', `/drivers/${d._id}`))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
