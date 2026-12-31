import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  PlusCircle, TrendingUp, TrendingDown, Truck, User, Calendar,
  IndianRupee, Trash2, Clock, FileText,
} from 'lucide-react';
import { financeAPI } from '@api';
import { useVehicles, useDrivers } from '@hooks/useData';
import { formatCurrency, formatDate } from '@utils';
import ConfirmModal from '@components/shared/ConfirmModal';

export default function AddRevenueTab() {
  const queryClient = useQueryClient();
  const { data: vehiclesRes } = useVehicles({ limit: 500 });
  const { data: driversRes } = useDrivers({ limit: 500 });
  const vehicles = vehiclesRes?.data || [];
  const drivers = driversRes?.data || [];

  const [vehicleId, setVehicleId] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [type, setType] = useState('gain'); // default = Gain
  const [amount, setAmount] = useState('');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [entryToDelete, setEntryToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const { data: logRes, isLoading: logLoading, refetch: refetchLog } = useQuery({
    queryKey: ['manual-revenues'],
    queryFn: () => financeAPI.getManualRevenues().then(r => r.data),
  });
  const entries = logRes?.data || [];

  // Resolve assigned driver when a vehicle is selected
  const selectedVehicle = useMemo(
    () => vehicles.find(v => String(v._id || v.id) === String(vehicleId)) || null,
    [vehicles, vehicleId]
  );

  const assignedDriver = useMemo(() => {
    if (!selectedVehicle) return null;
    const rawDrv = selectedVehicle.currentDriver;
    if (!rawDrv) return null;
    if (typeof rawDrv === 'object' && rawDrv.name) return rawDrv;
    const drvId = String(rawDrv._id || rawDrv.id || rawDrv);
    return drivers.find(d => String(d._id || d.id) === drvId) || null;
  }, [selectedVehicle, drivers]);

  const summary = useMemo(() => {
    let totalGain = 0;
    let totalLoss = 0;
    entries.forEach(e => {
      const amt = Math.abs(Number(e.amount) || 0);
      if (e.type === 'loss') totalLoss += amt;
      else totalGain += amt;
    });
    return {
      totalGain,
      totalLoss,
      netAdjustment: totalGain - totalLoss,
    };
  }, [entries]);

  const invalidateAllFinance = () => {
    queryClient.invalidateQueries({ queryKey: ['manual-revenues'] });
    queryClient.invalidateQueries({ queryKey: ['finance'] });
    queryClient.invalidateQueries({ queryKey: ['vehicle-profitability'] });
    queryClient.invalidateQueries({ queryKey: ['revenue-reports'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!vehicleId) {
      toast.error('Please select a vehicle.');
      return;
    }
    const numAmount = Number(amount);
    if (!numAmount || isNaN(numAmount) || numAmount <= 0) {
      toast.error('Please enter a valid positive amount.');
      return;
    }

    setSubmitting(true);
    try {
      await financeAPI.createManualRevenue({
        vehicle: vehicleId,
        driver: assignedDriver?._id || assignedDriver?.id || undefined,
        date,
        type,
        amount: numAmount,
        remarks: remarks.trim(),
      });
      toast.success(
        type === 'gain'
          ? `Gain of ${formatCurrency(numAmount)} added to revenue.`
          : `Loss of ${formatCurrency(numAmount)} deducted from revenue.`
      );
      setAmount('');
      setRemarks('');
      setType('gain');
      invalidateAllFinance();
      refetchLog();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save manual revenue entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!entryToDelete) return;
    setDeleting(true);
    try {
      await financeAPI.deleteManualRevenue(entryToDelete._id);
      toast.success('Manual revenue entry deleted.');
      setEntryToDelete(null);
      invalidateAllFinance();
      refetchLog();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to delete entry.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card p-4 border border-slate-200 bg-white flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Manual Gain (+)</p>
            <p className="text-lg font-extrabold text-green-600 mt-1">+{formatCurrency(summary.totalGain)}</p>
          </div>
          <div className="p-2.5 rounded-xl bg-green-50">
            <TrendingUp size={20} className="text-green-600" />
          </div>
        </div>

        <div className="card p-4 border border-slate-200 bg-white flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Manual Loss (-)</p>
            <p className="text-lg font-extrabold text-red-600 mt-1">-{formatCurrency(summary.totalLoss)}</p>
          </div>
          <div className="p-2.5 rounded-xl bg-red-50">
            <TrendingDown size={20} className="text-red-600" />
          </div>
        </div>

        <div className="card p-4 border border-slate-200 bg-white flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Net Revenue Adjustment</p>
            <p className={`text-lg font-extrabold mt-1 ${summary.netAdjustment >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {summary.netAdjustment >= 0 ? '+' : ''}{formatCurrency(summary.netAdjustment)}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-blue-50">
            <IndianRupee size={20} className="text-brand" />
          </div>
        </div>
      </div>

      {/* Add Manual Revenue Form */}
      <div className="card border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <PlusCircle size={16} className="text-brand" /> Add Manual Revenue Entry
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Record unexpected revenue gains (+) or deductions/losses (-) for a vehicle. Automatically updates P&amp;L, Revenue Analysis, and Finance Summary.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* Vehicle Select */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5">
              <Truck size={13} /> Vehicle <span className="text-red-500">*</span>
            </label>
            <select
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-800 outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand"
            >
              <option value="">-- Select Vehicle --</option>
              {vehicles.map((v) => (
                <option key={v._id || v.id} value={v._id || v.id}>
                  {v.registrationNumber} {v.vehicleType ? `(${v.vehicleType})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Assigned Driver (Auto-shown on vehicle select) */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5">
              <User size={13} /> Assigned Driver
            </label>
            <div className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-700 min-h-[38px] flex items-center justify-between">
              {!selectedVehicle ? (
                <span className="text-slate-400 italic text-xs">Select a vehicle to view driver</span>
              ) : assignedDriver ? (
                <span className="font-semibold text-slate-800">
                  {assignedDriver.name}
                  {assignedDriver.phone ? <span className="text-xs text-slate-400 font-normal ml-1.5">({assignedDriver.phone})</span> : null}
                </span>
              ) : (
                <span className="text-slate-400 italic text-xs">No driver currently assigned</span>
              )}
            </div>
          </div>

          {/* Date Picker */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5">
              <Calendar size={13} /> Date <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-800 outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand"
            />
          </div>

          {/* Gain / Loss Toggle (Default = Gain) */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Entry Type (Gain / Loss) <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setType('gain')}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-bold transition-all ${
                  type === 'gain'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <TrendingUp size={14} /> Gain (+)
              </button>
              <button
                type="button"
                onClick={() => setType('loss')}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-bold transition-all ${
                  type === 'loss'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <TrendingDown size={14} /> Loss (-)
              </button>
            </div>
          </div>

          {/* Amount */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5">
              <IndianRupee size={13} /> Amount (₹) <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              min="1"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Enter amount (e.g. 5000)"
              required
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-800 outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand font-semibold"
            />
          </div>

          {/* Remarks / Reason */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5">
              <FileText size={13} /> Reason / Remarks
            </label>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="e.g. Extra detention bonus / Short delivery deduction"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-800 outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand"
            />
          </div>

          {/* Submit */}
          <div className="md:col-span-2 lg:col-span-3 flex justify-end pt-2">
            <button
              type="submit"
              disabled={submitting}
              className={`btn btn-sm px-5 py-2 font-bold text-white flex items-center gap-2 rounded-lg shadow-sm transition ${
                type === 'gain'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-red-600 hover:bg-red-700'
              }`}
            >
              {type === 'gain' ? <TrendingUp size={15} /> : <TrendingDown size={15} />}
              {submitting ? 'Saving...' : type === 'gain' ? 'Add Gain Entry (+)' : 'Add Loss Entry (-)'}
            </button>
          </div>
        </form>
      </div>

      {/* Manual Revenue Log Table */}
      <div className="card p-0 border border-slate-200 overflow-hidden bg-white">
        <div className="px-5 py-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Clock size={15} className="text-brand" /> Manual Revenue Entry Log
            </h4>
            <p className="text-xs text-slate-400 mt-0.5">Complete audit history of all manual revenue gains &amp; losses.</p>
          </div>
          <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-bold bg-brand/10 text-brand">
            {entries.length} Entry(s)
          </span>
        </div>

        {logLoading ? (
          <div className="p-6 space-y-2">
            {[...Array(4)].map((_, i) => <div key={i} className="h-9 bg-slate-100 rounded animate-pulse" />)}
          </div>
        ) : entries.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left whitespace-nowrap">
              <thead className="bg-slate-100 border-b border-slate-100 text-slate-600 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Entry #</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Vehicle</th>
                  <th className="px-4 py-3">Driver</th>
                  <th className="px-4 py-3 text-center">Type</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Remarks / Reason</th>
                  <th className="px-4 py-3">Entered By &amp; Time</th>
                  <th className="px-4 py-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700 font-medium">
                {entries.map((entry) => {
                  const isLoss = entry.type === 'loss';
                  return (
                    <tr key={entry._id} className="hover:bg-slate-50/50 transition">
                      <td className="px-4 py-3 font-mono text-slate-500">{entry.entryNumber || '—'}</td>
                      <td className="px-4 py-3 font-semibold">{formatDate(entry.date)}</td>
                      <td className="px-4 py-3 font-mono font-bold text-brand">{entry.vehicleRegNo || '—'}</td>
                      <td className="px-4 py-3">{entry.driverName || 'Unassigned'}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          isLoss ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'
                        }`}>
                          {isLoss ? <TrendingDown size={11} /> : <TrendingUp size={11} />}
                          {isLoss ? 'Loss (-)' : 'Gain (+)'}
                        </span>
                      </td>
                      <td className={`px-4 py-3 text-right font-extrabold ${isLoss ? 'text-red-600' : 'text-green-600'}`}>
                        {isLoss ? '-' : '+'}{formatCurrency(Math.abs(Number(entry.amount) || 0))}
                      </td>
                      <td className="px-4 py-3 max-w-[260px] truncate" title={entry.remarks || ''}>
                        {entry.remarks || <span className="text-slate-400 italic">—</span>}
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        <div className="font-semibold text-slate-700">{entry.createdByName || 'Admin'}</div>
                        <div className="text-[10px] text-slate-400">
                          {entry.createdAt ? new Date(entry.createdAt).toLocaleString('en-IN') : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => setEntryToDelete(entry)}
                          className="p-1.5 rounded-md hover:bg-red-50 text-slate-400 hover:text-red-600 transition"
                          title="Delete manual revenue entry"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-10 text-center text-xs text-slate-400">
            No manual revenue entries recorded yet. Use the form above to add a Gain or Loss entry.
          </div>
        )}
      </div>

      <ConfirmModal
        open={!!entryToDelete}
        onClose={() => setEntryToDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Manual Revenue Entry"
        message={`Are you sure you want to delete ${entryToDelete?.entryNumber || 'this entry'} (${entryToDelete?.type === 'loss' ? '-' : '+'}${formatCurrency(entryToDelete?.amount || 0)} for ${entryToDelete?.vehicleRegNo || ''})? This will immediately recalculate all revenue reports.`}
        confirmLabel="Delete Entry"
        loading={deleting}
      />
    </div>
  );
}
