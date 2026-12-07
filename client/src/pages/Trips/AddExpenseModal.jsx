import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useAddTripExpense } from '@hooks/useTrips';
import {
  X, Save, IndianRupee, Calendar, FileText, Upload,
} from 'lucide-react';

const EXPENSE_TYPES = [
  { value: 'diesel',            label: 'Diesel / Fuel' },
  { value: 'bank_emi',          label: 'Bank EMI' },
  { value: 'loading_charges',   label: 'Loading Charges' },
  { value: 'unloading_charges', label: 'Unloading Charges' },
  { value: 'kharchi',           label: 'Kharchi / Driver Advance' },
  { value: 'lump_sum',          label: 'Lump Sum Expenses' },
  { value: 'cap_short',         label: 'Cap Short / Cash Short' },
  { value: 'other',             label: 'Other Expenses' },
];

const schema = yup.object({
  type: yup.string().required('Expense type is required'),
  amount: yup.number().typeError('Must be a number').min(1, 'Amount must be positive').required('Amount is required'),
  description: yup.string(),
  paidAt: yup.string().required('Date is required'),
});

export default function AddExpenseModal({ tripId, onClose, onSuccess }) {
  const addExpenseMutation = useAddTripExpense(tripId);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: yupResolver(schema),
    defaultValues: {
      type: 'diesel',
      amount: '',
      description: '',
      paidAt: new Date().toISOString().split('T')[0],
    },
  });

  const onSubmit = async (data) => {
    const payload = {
      type: data.type,
      amount: Number(data.amount),
      description: data.description || '',
      paidAt: new Date(data.paidAt).toISOString(),
    };

    try {
      await addExpenseMutation.mutateAsync(payload);
      onSuccess?.();
    } catch { /* toast handled by mutation */ }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h3 className="text-base font-semibold text-slate-800 flex items-center gap-2">
            <IndianRupee size={18} className="text-brand" /> Log Trip Expense
          </h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition">
            <X size={18} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit(onSubmit)} className="p-5 space-y-4">
          {/* Expense Type */}
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1.5">Expense Type *</label>
            <select {...register('type')}
              className={`w-full px-3 py-2.5 text-sm border rounded-lg focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition ${errors.type ? 'border-red-300' : 'border-slate-200'}`}>
              {EXPENSE_TYPES.map(et => (
                <option key={et.value} value={et.value}>{et.label}</option>
              ))}
            </select>
            {errors.type && <p className="text-xs text-red-500 mt-1">{errors.type.message}</p>}
          </div>

          {/* Amount */}
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1.5">Amount (₹) *</label>
            <div className="relative">
              <IndianRupee size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input type="number" step="0.01" placeholder="0.00"
                {...register('amount')}
                className={`w-full pl-8 pr-3 py-2.5 text-sm border rounded-lg focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition ${errors.amount ? 'border-red-300' : 'border-slate-200'}`} />
            </div>
            {errors.amount && <p className="text-xs text-red-500 mt-1">{errors.amount.message}</p>}
          </div>

          {/* Date */}
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1.5">Date *</label>
            <div className="relative">
              <Calendar size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input type="date"
                {...register('paidAt')}
                className={`w-full pl-9 pr-3 py-2.5 text-sm border rounded-lg focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition ${errors.paidAt ? 'border-red-300' : 'border-slate-200'}`} />
            </div>
            {errors.paidAt && <p className="text-xs text-red-500 mt-1">{errors.paidAt.message}</p>}
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1.5">Description / Remarks</label>
            <div className="relative">
              <FileText size={15} className="absolute left-3 top-3 text-slate-400" />
              <textarea rows="2" placeholder="e.g. 50 litres diesel at HP petrol pump, NH-48"
                {...register('description')}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition resize-none" />
            </div>
          </div>

          {/* Receipt Upload Placeholder */}
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1.5">Receipt / Bill (optional)</label>
            <div className="border-2 border-dashed border-slate-200 rounded-lg p-4 text-center hover:border-brand/30 transition cursor-pointer">
              <Upload size={20} className="mx-auto text-slate-300 mb-1.5" />
              <p className="text-xs text-slate-400">Click to upload receipt</p>
              <p className="text-[10px] text-slate-300 mt-0.5">PDF, JPG, PNG up to 5MB</p>
              <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" />
            </div>
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose}
              className="btn btn-secondary btn-sm">
              Cancel
            </button>
            <button type="submit"
              disabled={isSubmitting || addExpenseMutation.isPending}
              className="btn btn-primary btn-sm flex items-center gap-1.5">
              <Save size={14} />
              {isSubmitting || addExpenseMutation.isPending ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
