import { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useTrip, useUpdateTripStatus, useDeleteTrip } from '@hooks/useTrips';
import { useAuth } from '@hooks/useAuth';
import { formatDate, formatDateTime, formatCurrency, formatStatus, safe } from '@utils';
import AddExpenseModal from './AddExpenseModal';
import toast from 'react-hot-toast';
import {
  ArrowLeft, Truck, User, Building2, MapPin, Calendar, IndianRupee,
  FileText, Printer, AlertTriangle, CheckCircle, Clock, Package,
  Plus, ChevronRight, XCircle, Receipt, TrendingUp, Percent, Download, Trash2, Edit2,
} from 'lucide-react';

// ── Status Flow Definition ────────────────────────────────────────────────────
const STATUS_FLOW_STEPS = [
  { key: 'scheduled',   label: 'Booked',       icon: Calendar },
  { key: 'loading',     label: 'Loading',      icon: Package },
  { key: 'in_transit',  label: 'In Transit',   icon: Truck },
  { key: 'unloading',   label: 'Arrived',      icon: MapPin },
  { key: 'completed',   label: 'Delivered',    icon: CheckCircle },
];

const FLOW_ORDER = ['scheduled', 'loading', 'in_transit', 'unloading', 'completed'];

export default function TripDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const { data: trip, isLoading, isError, refetch } = useTrip(id);
  const updateStatusMutation = useUpdateTripStatus(id);

  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [showStatusDropdown, setShowStatusDropdown] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const deleteTripMutation = useDeleteTrip();

  const isAdminOrManager = ['admin', 'superadmin', 'manager', 'dispatcher'].includes(user?.role);
  const isAccountant = ['admin', 'superadmin', 'accountant', 'manager'].includes(user?.role);

  // ── Loading & Error States ──────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-brand border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-surface-400">Loading trip details...</p>
        </div>
      </div>
    );
  }

  if (isError || !trip) {
    return (
      <div className="card py-16 text-center bg-surface-800 border border-surface-700/60 shadow-lg">
        <AlertTriangle size={48} className="mx-auto text-red-400 mb-4" />
        <h3 className="text-lg font-semibold text-surface-100 mb-1">Trip Not Found</h3>
        <p className="text-sm text-surface-400 mb-4">The requested trip record does not exist or has been removed.</p>
        <button onClick={() => navigate('/trips')} className="btn btn-secondary btn-sm">
          Back to Trips
        </button>
      </div>
    );
  }

  // ── Computed Values ─────────────────────────────────────────────────────────
  const totalExpenses = (trip.expenses || []).reduce((sum, e) => sum + (e.amount || 0), 0);
  const freightAmount = trip.freight?.amount || 0;
  const advancePaid = trip.freight?.advancePaid || 0;
  const balanceDue = freightAmount - advancePaid;
  const netProfit = freightAmount - totalExpenses - (trip.loadingAmount || 0) - (trip.unloadingAmount || 0);
  const profitMargin = freightAmount > 0 ? ((netProfit / freightAmount) * 100).toFixed(1) : '0';

  const isCancelled = trip.status === 'cancelled';
  const isCompleted = trip.status === 'completed';
  const currentFlowIdx = FLOW_ORDER.indexOf(trip.status);

  // ── Status Update Handler ───────────────────────────────────────────────────
  const handleStatusUpdate = async (newStatus) => {
    const payload = { status: newStatus };
    if (newStatus === 'in_transit') payload.actualDeparture = new Date();
    if (newStatus === 'completed') payload.actualArrival = new Date();

    try {
      await updateStatusMutation.mutateAsync(payload);
      refetch();
    } catch { /* toast handled by mutation */ }
    setShowStatusDropdown(false);
  };


  // ── Render Helpers ──────────────────────────────────────────────────────────
  const StatusBadge = ({ status, large }) => {
    const map = {
      scheduled:   'bg-blue-100 text-blue-700',
      loading:     'bg-amber-100 text-amber-700',
      in_transit:  'bg-orange-100 text-orange-700',
      unloading:   'bg-purple-100 text-purple-700',
      completed:   'bg-green-100 text-green-700',
      cancelled:   'bg-red-100 text-red-700',
      delayed:     'bg-red-100 text-red-700',
    };
    return (
      <span className={`inline-flex items-center gap-1 rounded-full font-semibold capitalize ${large ? 'px-3 py-1 text-sm' : 'px-2.5 py-0.5 text-xs'} ${map[status] || 'bg-slate-100 text-slate-600'}`}>
        {formatStatus(status)}
      </span>
    );
  };

  // ── Next available status for dropdown ──────────────────────────────────────
  const nextStatuses = [];
  if (!isCancelled && !isCompleted) {
    if (currentFlowIdx >= 0 && currentFlowIdx < FLOW_ORDER.length - 1) {
      nextStatuses.push({ label: formatStatus(FLOW_ORDER[currentFlowIdx + 1]), value: FLOW_ORDER[currentFlowIdx + 1] });
    }
  }

  const InfoRow = ({ label, value, mono, className = '' }) => (
    <div className={className}>
      <p className="text-[10px] font-semibold text-surface-400 uppercase tracking-wider">{label}</p>
      <p className={`text-sm mt-0.5 ${mono ? 'font-mono text-surface-300' : 'text-surface-100'}`}>{value || '—'}</p>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/trips')} className="p-1.5 rounded-lg hover:bg-surface-700/50 text-surface-400 transition">
            <ArrowLeft size={18} />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-surface-100">
                {safe(trip.origin?.city) || 'Origin'} → {safe(trip.destination?.city) || 'Destination'}
              </h1>
            </div>
            <p className="text-sm text-surface-400 mt-0.5">
              <span className="font-mono font-semibold text-brand">{safe(trip.tripNumber)?.split('-').pop() || safe(trip.tripNumber)}</span>
              <span className="mx-2 text-surface-500">•</span>
              Created {formatDate(trip.createdAt)}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {['admin', 'superadmin', 'manager', 'dispatcher'].includes(user?.role) && (
            <Link
              to={`/trips/${trip._id}/edit`}
              className="btn btn-secondary btn-sm flex items-center gap-1.5 text-amber-500 hover:text-amber-400"
            >
              <Edit2 size={14} /> Edit Trip
            </Link>
          )}

          {isAccountant && !trip.invoice && freightAmount > 0 && (
            <button 
              onClick={() => navigate('/invoices/create', { state: { preselectedTrip: trip } })}
              className="btn btn-secondary btn-sm flex items-center gap-1.5"
            >
              <FileText size={15} />
              Generate Invoice
            </button>
          )}

          {trip.invoice && (
            <Link to={`/invoices/${typeof trip.invoice === 'object' ? trip.invoice._id : trip.invoice}`}
              className="btn btn-secondary btn-sm flex items-center gap-1.5">
              <Receipt size={15} /> View Invoice
            </Link>
          )}

          {['admin', 'superadmin', 'manager'].includes(user?.role) && trip.status !== 'in_transit' && (
            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="btn btn-sm border border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20 flex items-center gap-1.5"
            >
              <Trash2 size={14} /> Delete Trip
            </button>
          )}
        </div>
      </div>

      {/* Status Timeline Stepper Removed */}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left Column - Info Sections */}
        <div className="lg:col-span-2 space-y-5">
          {/* Entity Cards Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Vehicle */}
            <div className="card bg-green-500/5 border border-green-500/20 shadow-md">
              <div className="flex items-center gap-2 mb-2 text-green-500">
                <Truck size={16} />
                <span className="text-xs font-semibold uppercase tracking-wider">Vehicle</span>
              </div>
              <Link to={`/fleet/${trip.vehicle?._id}`} className="text-sm font-mono font-semibold text-surface-100 hover:text-brand transition">
                {safe(trip.vehicle?.registrationNumber) || '—'}
              </Link>
              <p className="text-xs text-surface-400 mt-0.5">{trip.vehicle?.make || ''} {trip.vehicle?.model || ''} • {trip.vehicle?.vehicleType || ''}</p>
            </div>

            {/* Driver */}
            <div className="card bg-amber-500/5 border border-amber-500/20 shadow-md">
              <div className="flex items-center gap-2 mb-2 text-amber-500">
                <User size={16} />
                <span className="text-xs font-semibold uppercase tracking-wider">Driver</span>
              </div>
              <Link to={`/drivers/${trip.driver?._id}`} className="text-sm font-semibold text-surface-100 hover:text-brand transition">
                {safe(trip.driver?.name) || '—'}
              </Link>
              <p className="text-xs text-surface-400 mt-0.5">{trip.driver?.phone || ''} • {trip.driver?.licenseNumber ? `DL: ${trip.driver.licenseNumber}` : ''}</p>
            </div>
          </div>

          {/* Cargo & Route Details */}
          <div className="card bg-surface-800 border border-surface-700/60 shadow-lg">
            <h3 className="text-sm font-semibold text-surface-100 mb-4 flex items-center gap-2">
              <Package size={16} className="text-brand" /> Cargo & Route Details
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <InfoRow label="Cargo Description" value={trip.cargo?.description || 'General Cargo'} />
              <InfoRow label="Weight" value={trip.cargo?.weight ? `${trip.cargo.weight} ${trip.cargo.weightUnit || 'tons'}` : '—'} />
              <InfoRow label="Quantity" value={trip.cargo?.quantity ? `${trip.cargo.quantity} ${trip.cargo.quantityUnit || ''}` : '—'} />
              <InfoRow label="Distance (km)" value={trip.distanceKm || trip.odometerAtStart ? `${trip.distanceKm || trip.odometerAtStart || '—'} km` : '—'} />
            </div>
            {(trip.cargo?.cylinder5kg || trip.cargo?.cylinder10kg || trip.cargo?.cylinder14_2kg || trip.cargo?.cylinder19kg) ? (
              <>
                <hr className="my-4 border-surface-700/60" />
                <div className="bg-surface-900/40 p-3 rounded-lg border border-surface-700/60">
                  <p className="text-[10px] font-semibold text-surface-400 uppercase tracking-wider mb-2">Cylinder Breakdown</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm font-semibold text-surface-100">
                    <div>5Kg: <span className="text-brand">{trip.cargo.cylinder5kg || 0}</span></div>
                    <div>10Kg: <span className="text-brand">{trip.cargo.cylinder10kg || 0}</span></div>
                    <div>14.2Kg: <span className="text-brand">{trip.cargo.cylinder14_2kg || 0}</span></div>
                    <div>19Kg: <span className="text-brand">{trip.cargo.cylinder19kg || 0}</span></div>
                  </div>
                </div>
              </>
            ) : null}
            <hr className="my-4 border-surface-700/60" />
            <div className="grid grid-cols-2 gap-4">
              <div className="p-3 bg-surface-900/40 border border-surface-700/60 rounded-lg">
                <p className="text-[10px] font-semibold text-surface-400 uppercase tracking-wider">From (Origin)</p>
                <p className="text-sm font-semibold text-surface-100">{trip.origin?.city || '—'}, {trip.origin?.state || ''}</p>
                {trip.origin?.address && <p className="text-xs text-surface-400 mt-0.5">{trip.origin.address}</p>}
              </div>
              <div className="p-3 bg-surface-900/40 border border-surface-700/60 rounded-lg">
                <p className="text-[10px] font-semibold text-surface-400 uppercase tracking-wider">To (Destination)</p>
                <p className="text-sm font-semibold text-surface-100">{trip.destination?.city || '—'}, {trip.destination?.state || ''}</p>
                {trip.destination?.address && <p className="text-xs text-surface-400 mt-0.5">{trip.destination.address}</p>}
              </div>
            </div>
            {/* Documents */}
            <div className="grid grid-cols-2 gap-4 mt-4">
              <InfoRow label="LR Number" value={trip.documents?.lrNumber} mono />
              <InfoRow label="E-way Bill" value={trip.documents?.ewayBillNo} mono />
            </div>
          </div>

          {/* Expenses Section */}
          <div className="card bg-surface-800 border border-surface-700/60 shadow-lg">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-surface-100 flex items-center gap-2">
                <TrendingUp size={16} className="text-red-500" /> Trip Expenses
              </h3>
              {isAdminOrManager && (
                <button onClick={() => setShowExpenseModal(true)}
                  className="btn btn-primary btn-xs flex items-center gap-1">
                  <Plus size={13} /> Add Expense
                </button>
              )}
            </div>

            {trip.expenses && trip.expenses.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-surface-700/60">
                      <th className="px-3 py-2 text-left font-semibold text-surface-400 uppercase">Type</th>
                      <th className="px-3 py-2 text-left font-semibold text-surface-400 uppercase">Date</th>
                      <th className="px-3 py-2 text-left font-semibold text-surface-400 uppercase">Description</th>
                      <th className="px-3 py-2 text-right font-semibold text-surface-400 uppercase">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-700/50">
                    {trip.expenses.map((exp, idx) => (
                      <tr key={idx} className="hover:bg-surface-700/30">
                        <td className="px-3 py-2.5">
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize bg-surface-900/40 text-surface-300 border border-surface-700/60">
                            {exp.type?.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-surface-400">{formatDate(exp.paidAt)}</td>
                        <td className="px-3 py-2.5 text-surface-200 max-w-[200px] truncate">{exp.description || '—'}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-red-600">{formatCurrency(exp.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-center py-8">
                <TrendingUp size={32} className="mx-auto text-surface-600 mb-2" />
                <p className="text-xs text-surface-400">No expenses logged for this trip yet.</p>
              </div>
            )}
            {trip.expenses && trip.expenses.length > 0 && (
              <div className="mt-4 pt-3 border-t border-surface-700/60 flex justify-end">
                <p className="text-sm font-semibold text-surface-100">
                  Total Expenses: <span className="text-red-600 font-bold">{formatCurrency(totalExpenses)}</span>
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Right Column - Financial Summary */}
        <div className="space-y-5">
          {/* Financial Summary Card */}
          <div className="card bg-brand/5 border border-brand/10 shadow-lg">
            <h3 className="text-sm font-semibold text-surface-100 mb-4 flex items-center gap-2">
              <IndianRupee size={16} className="text-brand" /> Financial Summary
            </h3>
            <div className="space-y-3">
              <div className="flex justify-between items-center pb-2 border-b border-surface-700/60">
                <span className="text-xs text-surface-400">Gross Freight</span>
                <span className="text-sm font-bold text-surface-100">{formatCurrency(freightAmount)}</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-surface-700/60">
                <span className="text-xs text-surface-400">Advance Paid</span>
                <span className="text-sm font-semibold text-green-600">{formatCurrency(advancePaid)}</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-surface-700/60">
                <span className="text-xs text-surface-400">Balance Due</span>
                <span className={`text-sm font-bold ${balanceDue > 0 ? 'text-brand' : 'text-green-600'}`}>
                  {formatCurrency(balanceDue)}
                </span>
              </div>
              {trip.loadingAmount > 0 && (
                <div className="flex justify-between items-center pb-2 border-b border-surface-700/60">
                  <span className="text-xs text-surface-400">Loading Charges</span>
                  <span className="text-sm font-semibold text-purple-400">{formatCurrency(trip.loadingAmount)}</span>
                </div>
              )}
              {trip.unloadingAmount > 0 && (
                <div className="flex justify-between items-center pb-2 border-b border-surface-700/60">
                  <span className="text-xs text-surface-400">Unloading Charges</span>
                  <span className="text-sm font-semibold text-orange-400">{formatCurrency(trip.unloadingAmount)}</span>
                </div>
              )}
              <div className="flex justify-between items-center pb-2 border-b border-surface-700/60">
                <span className="text-xs text-surface-400">Total Expenses</span>
                <span className="text-sm font-semibold text-red-600">-{formatCurrency(totalExpenses)}</span>
              </div>
              <hr className="border-surface-700/60" />
              <div className="flex justify-between items-center pt-1">
                <span className="text-sm font-semibold text-surface-100">Net Profit</span>
                <div className="text-right">
                  <p className={`text-lg font-extrabold ${netProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {formatCurrency(netProfit)}
                  </p>
                  {freightAmount > 0 && (
                    <p className="text-[10px] text-surface-400 flex items-center justify-end gap-0.5">
                      <Percent size={10} /> {profitMargin}% margin
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Payment Mode & Linked Invoice */}
          <div className="card bg-surface-800 border border-surface-700/60 shadow-lg">
            <div className="space-y-3 text-sm">
              <InfoRow label="Payment Mode" value={trip.freight?.paymentMode && trip.freight.paymentMode.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())} />
              <InfoRow label="Trip Type" value={trip.tripType || '—'} />
              {trip.invoice && (
                <div>
                  <p className="text-[10px] font-semibold text-surface-400 uppercase tracking-wider">Invoice</p>
                  <Link to={`/invoices/${typeof trip.invoice === 'object' ? trip.invoice._id : trip.invoice}`}
                    className="text-xs font-mono text-brand hover:underline flex items-center gap-1 mt-0.5">
                    <FileText size={12} /> {typeof trip.invoice === 'object' ? trip.invoice.invoiceNumber : 'View Invoice'}
                  </Link>
                </div>
              )}
              {trip.notes && <InfoRow label="Notes" value={trip.notes} className="pt-3 border-t border-slate-100" />}
            </div>
          </div>
        </div>
      </div>

      {/* Add Expense Modal */}
      {showExpenseModal && (
        <AddExpenseModal
          tripId={id}
          onClose={() => setShowExpenseModal(false)}
          onSuccess={() => { setShowExpenseModal(false); refetch(); }}
        />
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[300] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowDeleteConfirm(false)} />
          <div className="relative bg-surface-800 border border-surface-700/60 rounded-2xl shadow-2xl w-full max-w-md p-6 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-4 mb-4">
              <div className="p-3 rounded-full bg-red-500/10">
                <Trash2 size={22} className="text-red-500" />
              </div>
              <div>
                <h2 className="text-base font-bold text-surface-100">Delete Trip?</h2>
                <p className="text-xs text-surface-400 mt-0.5">This action cannot be undone.</p>
              </div>
            </div>
            <p className="text-sm text-surface-300 mb-6">
              Are you sure you want to permanently delete trip{' '}
              <span className="font-mono font-bold text-red-400">{trip.tripNumber?.split('-').pop() || trip.tripNumber}</span>?{' '}
              All associated ledger entries will also be removed.
            </p>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setShowDeleteConfirm(false)} className="btn btn-secondary btn-sm">
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteTripMutation.isPending}
                onClick={async () => {
                  try {
                    await deleteTripMutation.mutateAsync(id);
                    navigate('/trips');
                  } catch { setShowDeleteConfirm(false); }
                }}
                className="btn btn-sm bg-red-500 hover:bg-red-600 text-white flex items-center gap-1.5"
              >
                <Trash2 size={14} />
                {deleteTripMutation.isPending ? 'Deleting...' : 'Yes, Delete Trip'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
