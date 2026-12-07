import { daysUntil, isExpired } from '@utils';
import { Clock, AlertTriangle, AlertCircle } from 'lucide-react';

/**
 * ExpiryBadge — reusable expiry status indicator.
 * Props: expiryDate (string/Date), showDays (bool)
 */
export default function ExpiryBadge({ expiryDate, showDays = true }) {
  if (!expiryDate) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-700/50 text-slate-400 border border-slate-600/50">
        N/A
      </span>
    );
  }

  const expired = isExpired(expiryDate);
  const days = daysUntil(expiryDate);

  let colorClasses, Icon;
  if (expired) {
    colorClasses = 'bg-red-500/15 text-red-400 border-red-500/30';
    Icon = AlertCircle;
  } else if (days !== null && days <= 30) {
    colorClasses = 'bg-red-500/10 text-red-400 border-red-500/20';
    Icon = AlertTriangle;
  } else {
    colorClasses = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
    Icon = Clock;
  }

  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${colorClasses}`}
      title={expired ? `Expired ${Math.abs(days)} days ago` : days !== null ? `${days} days remaining` : ''}>
      <Icon size={11} />
      {expired ? 'Expired' : showDays && days !== null ? `${days}d` : 'Valid'}
    </span>
  );
}
