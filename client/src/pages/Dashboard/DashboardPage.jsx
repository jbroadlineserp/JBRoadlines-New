import { Link } from 'react-router-dom';
import { useDashboard, useExpiryAlerts } from '@hooks/useData';
import { formatCurrency, formatDate, formatCompactCurrency, getStatusBadgeClass, formatStatus } from '@utils';
import {
  ResponsiveContainer,
  PieChart, Pie, Cell,
  Tooltip,
} from 'recharts';
import {
  FaTruck, FaRoute, FaFileInvoiceDollar, FaMoneyBillWave,
  FaExclamationTriangle, FaArrowRight, FaPlus, FaReceipt,
  FaRupeeSign, FaChartBar, FaUserFriends, FaBuilding, FaWarehouse,
} from 'react-icons/fa';

// ── Colour palette ──────────────────────────────────────────────────────────
const COLORS = {
  navy:   '#3D6AAB',
  amber:  '#F59E0B',
  green:  '#22C55E',
  red:    '#EF4444',
  blue:   '#3B82F6',
  purple: '#8B5CF6',
  teal:   '#14B8A6',
  pink:   '#EC4899',
  gray:   '#64748B',
};

const PIE_COLORS = ['#22C55E', '#3B82F6', '#F59E0B', '#EF4444', '#8B5CF6'];

const tooltipStyle = {
  background: '#121826',
  border: '1px solid #2A3852',
  borderRadius: '8px',
  color: '#F8FAFC',
  fontSize: '0.8rem',
};

function FleetPieTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  return (
    <div
      className="rounded-lg border border-slate-700 px-3 py-2 shadow-lg"
      style={{ ...tooltipStyle, minWidth: '130px' }}
    >
      <div className="flex items-center gap-2">
        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: item.color }} />
        <span className="text-sm font-semibold text-slate-100 whitespace-nowrap">{item.name}</span>
      </div>
      <p className="mt-1.5 text-xs text-slate-400 whitespace-nowrap">
        Vehicles: <span className="font-bold text-slate-100">{item.value}</span>
      </p>
    </div>
  );
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div
      className="rounded-lg border border-slate-700 px-3 py-2 shadow-lg"
      style={{ ...tooltipStyle, minWidth: '150px' }}
    >
      <p className="text-xs font-bold text-slate-100 mb-1.5">{label}</p>
      <div className="space-y-1">
        {payload.map((entry, index) => (
          <div key={index} className="flex items-center justify-between gap-4 text-xs">
            <span className="text-slate-400 capitalize">{entry.name === 'revenue' ? 'Revenue' : entry.name}:</span>
            <span className="font-semibold" style={{ color: entry.color || '#F8FAFC' }}>
              {formatCurrency(entry.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Skeleton Loader ─────────────────────────────────────────────────────────
function Skeleton({ className = '', style }) {
  return (
    <div
      className={`animate-pulse bg-surface-700/50 rounded-lg ${className}`}
      style={style}
    />
  );
}

function KpiSkeleton() {
  return (
    <div className="bg-surface-800 border border-surface-700/50 rounded-xl p-5 space-y-3">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-8 w-32" />
      <Skeleton className="h-3 w-20" />
    </div>
  );
}

// ── Months helper ───────────────────────────────────────────────────────────
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function DashboardPage() {
  const { data: dashboard, isLoading: dashLoading } = useDashboard();
  const { vehicleAlerts, isLoading: alertsLoading } = useExpiryAlerts(30);

  const loading = dashLoading || alertsLoading;

  // ── KPI Data ────────────────────────────────────────────────────────────
  const revenue     = dashboard?.finance?.revenueThisMonth ?? 0;
  const expenses    = dashboard?.finance?.expensesThisMonth ?? 0;
  const profit      = dashboard?.finance?.netProfitThisMonth ?? 0;
  const outstanding = dashboard?.finance?.outstandingAmount ?? 0;
  const outCount    = dashboard?.finance?.outstandingCount ?? 0;
  const tripsMonth  = dashboard?.trips?.thisMonth ?? 0;
  const tripsActive = dashboard?.trips?.inTransit ?? 0;
  const fleetTotal     = dashboard?.fleet?.total ?? 0;
  const fleetActive    = dashboard?.fleet?.active ?? 0;
  const fleetMaint     = dashboard?.fleet?.maintenance ?? 0;
  const alertsDocs     = dashboard?.alerts?.expiringDocuments ?? 0;
  const recentTrips    = dashboard?.recentTrips ?? [];
  const plantWiseFleet = dashboard?.plantWiseFleet ?? [];

  // ── Build vehicle expiring documents list ──────────────────────────────────
  const expiringDocs = [];
  (vehicleAlerts || []).forEach((v) => {
    const docTypes = ['insurance', 'fitness', 'pollution', 'permit', 'rc', 'roadTax', 'cylinderInsurance'];
    docTypes.forEach((type) => {
      const doc = v.documents?.[type];
      if (doc && doc.expiryDate) {
        const expiry = new Date(doc.expiryDate);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const expDate = new Date(expiry);
        expDate.setHours(0, 0, 0, 0);
        
        const diffTime = expDate - today;
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        
        // If expiring in <= 30 days
        if (diffDays <= 30) {
          expiringDocs.push({
            id: `${v._id}-${type}`,
            vehicleId: v._id,
            registrationNumber: v.registrationNumber,
            vehicleName: `${v.make} ${v.model}`,
            documentName: type === 'cylinderInsurance' ? 'VLTD' : type.toUpperCase(),
            expiryDate: doc.expiryDate,
            daysLeft: diffDays,
          });
        }
      }
    });
  });
  // Sort by days left ascending (most urgent first)
  expiringDocs.sort((a, b) => a.daysLeft - b.daysLeft);

  // ── Build vehicle status pie data from statusBreakdown ───────────────────
  const statusBreakdown = dashboard?.fleet?.statusBreakdown || [];
  const getStatusCount = (statuses) =>
    statusBreakdown
      .filter((s) => statuses.includes(s._id))
      .reduce((sum, s) => sum + s.count, 0);

  const availableCount = getStatusCount(['idle', 'active', 'available']);
  const inTransitCount = getStatusCount(['in_transit', 'on-trip']);
  const maintenanceCount = getStatusCount(['maintenance']);

  const fleetPie = [
    { name: 'Available', value: availableCount, color: COLORS.green },
    { name: 'On Trip', value: inTransitCount, color: COLORS.blue },
    { name: 'Maintenance', value: maintenanceCount, color: COLORS.amber },
  ].filter((d) => d.value > 0);

  // ── Tooltip formatter ────────────────────────────────────────────────────
  const currencyFormatter = (value) => formatCurrency(value);

  return (
    <div className="space-y-6">
      {/* ── Page Header ─────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-heading font-extrabold text-surface-100">
            ERP Dashboard
          </h1>
          <p className="text-surface-400 text-sm mt-0.5">
            Real-time fleet analytics &amp; operations command center
          </p>
        </div>

        {/* Quick Actions */}
        <div className="flex flex-wrap gap-2">
          <Link
            to="/trips/add"
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-500 text-white hover:text-white text-sm font-semibold rounded-lg transition-all duration-200 hover:-translate-y-0.5 shadow-glow"
          >
            <FaPlus size={12} /> New Trip
          </Link>
          <Link
            to="/invoices/create"
            className="inline-flex items-center gap-2 px-4 py-2 bg-accent-500 hover:bg-accent-600 text-white hover:text-white text-sm font-semibold rounded-lg transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-accent-500/25"
          >
            <FaFileInvoiceDollar size={12} /> New Invoice
          </Link>
          <Link
            to="/finance/expenses"
            className="inline-flex items-center gap-2 px-4 py-2 border border-surface-600 text-surface-300 hover:text-surface-100 hover:bg-surface-700/50 text-sm font-semibold rounded-lg transition-all duration-200 hover:-translate-y-0.5"
          >
            <FaMoneyBillWave size={12} /> Record Expense
          </Link>
        </div>
      </div>

      {/* ── KPI Cards Row ────────────────────────────────────────────────── */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => <KpiSkeleton key={i} />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Total Revenue */}
          <div className="bg-surface-800 border border-surface-700/50 rounded-xl p-5 relative overflow-hidden transition-all duration-300 ease-out hover:-translate-y-1 hover:shadow-xl hover:shadow-primary-900/20 hover:border-primary-500/30 group/card">
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary-600 to-primary-400" />
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-surface-400 uppercase tracking-wider mb-1">Revenue (Month)</p>
                <h3 className="text-2xl font-heading font-extrabold text-surface-100">{formatCurrency(revenue)}</h3>
                <p className="text-xs text-surface-500 mt-1 flex items-center gap-1">
                  <FaChartBar className="text-green-400" size={10} />
                  Net profit: {formatCurrency(profit)}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-primary-600/10 text-primary-400 transition-transform duration-300 group-hover/card:scale-110">
                <FaRupeeSign size={20} />
              </div>
            </div>
          </div>

          {/* Total Trips */}
          <div className="bg-surface-800 border border-surface-700/50 rounded-xl p-5 relative overflow-hidden transition-all duration-300 ease-out hover:-translate-y-1 hover:shadow-xl hover:shadow-primary-900/20 hover:border-primary-500/30 group/card">
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-500 to-cyan-400" />
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-surface-400 uppercase tracking-wider mb-1">Trips (Month)</p>
                <h3 className="text-2xl font-heading font-extrabold text-surface-100">{tripsMonth}</h3>
                <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 text-xs font-semibold">
                  <FaRoute size={10} /> {tripsActive} Active Now
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-blue-500/10 text-blue-400 transition-transform duration-300 group-hover/card:scale-110">
                <FaRoute size={20} />
              </div>
            </div>
          </div>

          {/* Outstanding Payments */}
          <div className="bg-surface-800 border border-surface-700/50 rounded-xl p-5 relative overflow-hidden transition-all duration-300 ease-out hover:-translate-y-1 hover:shadow-xl hover:shadow-primary-900/20 hover:border-primary-500/30 group/card">
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-red-500 to-red-400" />
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-surface-400 uppercase tracking-wider mb-1">Outstanding</p>
                <h3 className="text-2xl font-heading font-extrabold text-red-400">{formatCurrency(outstanding)}</h3>
                <span className="inline-flex items-center gap-1 mt-1 text-xs text-red-400/80">
                  <FaExclamationTriangle size={10} /> {outCount} unpaid invoices
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-red-500/10 text-red-400 transition-transform duration-300 group-hover/card:scale-110">
                <FaReceipt size={20} />
              </div>
            </div>
          </div>

          {/* Total Vehicles */}
          <div className="bg-surface-800 border border-surface-700/50 rounded-xl p-5 relative overflow-hidden transition-all duration-300 ease-out hover:-translate-y-1 hover:shadow-xl hover:shadow-primary-900/20 hover:border-primary-500/30 group/card">
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-green-500 to-emerald-400" />
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-surface-400 uppercase tracking-wider mb-1">Vehicles</p>
                <h3 className="text-2xl font-heading font-extrabold text-surface-100">{fleetTotal}</h3>
                <p className="text-xs text-surface-500 mt-1 flex items-center gap-2">
                  <span className="text-green-400">{fleetActive} active</span>
                  <span className="text-surface-600">•</span>
                  <span className="text-amber-400">{fleetMaint} maint</span>
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-green-500/10 text-green-400 transition-transform duration-300 group-hover/card:scale-110">
                <FaTruck size={20} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Document Expiry Alerts ────────────────────────────────────────── */}
      {alertsDocs > 0 && (
        <div className="flex items-center gap-4 p-4 bg-red-500/8 border border-red-500/30 rounded-xl">
          <FaExclamationTriangle className="text-red-400 text-xl flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-surface-100 text-sm font-semibold">
              {alertsDocs} vehicle{alertsDocs > 1 ? 's have' : ' has'} documents expiring within 30 days!
            </p>
            <p className="text-surface-400 text-xs mt-0.5">
              Renew insurance, fitness, or permit certificates to avoid RTO penalties.
            </p>
          </div>
          <Link
            to="/fleet"
            className="flex-shrink-0 px-3 py-1.5 text-xs font-semibold rounded-lg border border-red-500/40 text-red-400 hover:bg-red-500/10 transition-colors"
          >
            Resolve
          </Link>
        </div>
      )}

      {/* ── Recent Trips Row ──────────────────────────────────────────────── */}
      <div className="bg-surface-800 border border-surface-700/50 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-heading font-semibold text-surface-100 flex items-center gap-2">
            <FaRoute className="text-blue-400" />
            Recent Trips
          </h3>
          <Link
            to="/trips"
            className="flex items-center gap-1 text-xs text-primary-400 hover:text-primary-300 transition-colors"
          >
            View All <FaArrowRight size={10} />
          </Link>
        </div>

        {dashLoading ? (
          <div className="space-y-3">
            {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        ) : recentTrips.length > 0 ? (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-surface-500 uppercase tracking-wider">
                  <th className="pb-3 pr-3 font-medium">Trip #</th>
                  <th className="pb-3 pr-3 font-medium hidden sm:table-cell">Vehicle</th>
                  <th className="pb-3 pr-3 font-medium">Route</th>
                  <th className="pb-3 pr-3 font-medium hidden md:table-cell">Agency</th>
                  <th className="pb-3 pr-3 font-medium hidden md:table-cell">Date</th>
                  <th className="pb-3 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-700/50">
                {recentTrips.map((t) => (
                  <tr key={t._id} className="hover:bg-surface-700/30 transition-colors">
                    <td className="py-2.5 pr-3">
                      <Link to={`/trips/${t._id}`} className="text-primary-400 hover:text-primary-300 font-mono text-xs font-semibold">
                        {t.tripNumber?.split('-').pop() || t.tripNumber || '—'}
                      </Link>
                    </td>
                    <td className="py-2.5 pr-3 text-surface-300 hidden sm:table-cell">
                      <span className="flex items-center gap-1.5">
                        <FaTruck size={10} className="text-surface-500" />
                        {t.vehicle?.registrationNumber || '—'}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-surface-300 text-xs">
                      {t.origin?.city || '—'} <span className="text-surface-600">→</span> {t.destination?.city || '—'}
                    </td>
                    <td className="py-2.5 pr-3 text-surface-400 hidden md:table-cell text-xs max-w-[120px] truncate">
                      {t.customer?.companyName || '—'}
                    </td>
                    <td className="py-2.5 pr-3 text-surface-500 hidden md:table-cell text-xs">
                      {formatDate(t.scheduledDeparture)}
                    </td>
                    <td className="py-2.5 text-right">
                      <span className={`badge ${getStatusBadgeClass(t.status)} text-xs`}>
                        {formatStatus(t.status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-8 text-center text-surface-500 text-sm">
            No trips dispatched yet.
          </div>
        )}
      </div>

      {/* ── Expiry Alerts & Fleet Status Row ───────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Vehicle Expiry Alerts Table */}
        <div className="lg:col-span-2 bg-surface-800 border border-surface-700/50 rounded-xl p-5 flex flex-col">
          <h3 className="font-heading font-semibold text-surface-100 mb-4 flex items-center gap-2">
            <FaExclamationTriangle className="text-red-500" />
            Vehicle Document Expiry Status
          </h3>
          
          {alertsLoading ? (
            <div className="space-y-3 flex-1">
              {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
            </div>
          ) : expiringDocs.length > 0 ? (
            <div className="overflow-x-auto -mx-1 flex-1">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-surface-500 uppercase tracking-wider">
                    <th className="pb-3 pr-3 font-medium">Registration No.</th>
                    <th className="pb-3 pr-3 font-medium">Document</th>
                    <th className="pb-3 pr-3 font-medium">Expiry Date</th>
                    <th className="pb-3 pr-3 font-medium text-right">Days Left</th>
                    <th className="pb-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-700/50">
                  {expiringDocs.map((doc) => (
                    <tr key={doc.id} className="hover:bg-surface-700/30 transition-colors">
                      <td className="py-2.5 pr-3 text-surface-300 font-mono text-xs">
                        {doc.registrationNumber}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-red-500/10 text-red-400">
                          {doc.documentName}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-surface-400 text-xs">
                        {formatDate(doc.expiryDate)}
                      </td>
                      <td className="py-2.5 pr-3 text-right">
                        <span className={`text-xs font-bold ${doc.daysLeft <= 7 ? 'text-red-400 animate-pulse' : 'text-red-400'}`}>
                          {doc.daysLeft === 0 ? 'Expires Today' : `${doc.daysLeft} days`}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        <Link
                          to={`/fleet/${doc.vehicleId}?tab=documents`}
                          className="inline-flex items-center px-2.5 py-1 text-xs font-semibold rounded-lg border border-primary-500/40 text-primary-400 hover:bg-primary-500/10 transition-colors"
                        >
                          Resolve
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <div className="w-12 h-12 rounded-full bg-green-500/10 text-green-400 flex items-center justify-center mb-3">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h4 className="text-sm font-semibold text-surface-200 mb-1">All Documents Valid</h4>
              <p className="text-xs text-surface-500 max-w-xs">
                There are no vehicle compliance documents expiring within the next 30 days.
              </p>
            </div>
          )}
        </div>

        {/* Fleet Status Donut Chart */}
        <div className="bg-surface-800 border border-surface-700/50 rounded-xl p-5 flex flex-col" style={{ overflow: 'visible' }}>
          <h3 className="font-heading font-semibold text-surface-100 mb-4 flex items-center gap-2">
            <FaTruck className="text-green-400" />
            Fleet Status
          </h3>
          {dashLoading ? (
            <Skeleton className="flex-1 w-full" />
          ) : fleetPie.length > 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center">
              <div className="w-full" style={{ minHeight: 180, position: 'relative', overflow: 'visible' }}>
                <ResponsiveContainer width="100%" height={180}>
                  <PieChart margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
                    <Pie
                      data={fleetPie}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={75}
                      paddingAngle={4}
                      dataKey="value"
                      nameKey="name"
                      cursor="pointer"
                    >
                      {fleetPie.map((entry, i) => (
                        <Cell key={i} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={<FleetPieTooltip />}
                      wrapperStyle={{ zIndex: 9999, outline: 'none', pointerEvents: 'none' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 mt-3 w-full">
                {fleetPie.map((d) => (
                  <div key={d.name} className="flex items-center gap-1.5 text-xs whitespace-nowrap">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: d.color }} />
                    <span className="text-surface-400">{d.name}:</span>
                    <span className="font-semibold text-surface-200">{d.value}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-surface-500 text-sm">No fleet data</div>
          )}
        </div>
      </div>

      {/* ── Plant Wise Fleet & Loading Amount ─────────────────────────────── */}
      <div className="bg-surface-800 border border-surface-700/50 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-heading font-semibold text-surface-100 flex items-center gap-2">
            <FaWarehouse className="text-purple-400" />
            Plant Wise Fleet &amp; Loading Amount
          </h3>
          <Link
            to="/trips"
            className="flex items-center gap-1 text-xs text-primary-400 hover:text-primary-300 transition-colors"
          >
            View Trips <FaArrowRight size={10} />
          </Link>
        </div>

        {dashLoading ? (
          <div className="space-y-3">
            {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        ) : plantWiseFleet.length > 0 ? (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-surface-500 uppercase tracking-wider">
                  <th className="pb-3 pr-3 font-medium">Plant</th>
                  <th className="pb-3 pr-3 font-medium text-center">Vehicles</th>
                  <th className="pb-3 pr-3 font-medium text-center">Active Trips</th>
                  <th className="pb-3 font-medium text-right">Loading Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-700/50">
                {plantWiseFleet.map((row, idx) => (
                  <tr key={idx} className="hover:bg-surface-700/30 transition-colors">
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="p-1.5 rounded-md bg-purple-500/10 text-purple-400">
                          <FaBuilding size={11} />
                        </span>
                        <span className="text-surface-200 font-semibold text-xs">{row.plant}</span>
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-center">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 text-xs font-semibold">
                        <FaTruck size={9} /> {row.vehicleCount}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-center">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 text-xs font-semibold">
                        <FaRoute size={9} /> {row.tripCount}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <span className="text-sm font-bold text-green-400">{formatCurrency(row.loadingAmount)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-surface-600">
                  <td className="pt-3 pr-3 text-xs font-bold text-surface-400 uppercase">Total</td>
                  <td className="pt-3 pr-3 text-center">
                    <span className="text-xs font-bold text-blue-400">
                      {plantWiseFleet.reduce((s, r) => s + r.vehicleCount, 0)}
                    </span>
                  </td>
                  <td className="pt-3 pr-3 text-center">
                    <span className="text-xs font-bold text-amber-400">
                      {plantWiseFleet.reduce((s, r) => s + r.tripCount, 0)}
                    </span>
                  </td>
                  <td className="pt-3 text-right">
                    <span className="text-sm font-bold text-green-300">
                      {formatCurrency(plantWiseFleet.reduce((s, r) => s + r.loadingAmount, 0))}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="py-8 text-center text-surface-500 text-sm">
            <FaWarehouse size={28} className="mx-auto mb-2 text-surface-600" />
            No active plant-wise trips found.
          </div>
        )}
      </div>
    </div>
  );
}
