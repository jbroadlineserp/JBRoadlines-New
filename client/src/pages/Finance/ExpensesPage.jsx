import { useState, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useExpenses, useCreateExpense, useDeleteExpense, useBulkDeleteExpenses, useUpdateExpense, useVehicles } from '@hooks/useData';
import { useAuth } from '@hooks/useAuth';
import { formatDate, formatDateTime, formatCurrency } from '@utils';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import html2pdf from 'html2pdf.js';
import {
  ArrowLeft, Plus, Receipt, IndianRupee, TrendingUp, Filter, Search, X,
  Fuel, CreditCard, Wrench, Truck, BarChart3, Calendar, RefreshCw, Trash2, AlertTriangle, FileText, Edit2,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, Cell } from 'recharts';
import Pagination from '@components/shared/Pagination';

const EXPENSE_CATEGORIES = [
  { value: '', label: 'All Categories' },
  { value: 'fuel', label: 'Fuel / Diesel' },
  { value: 'toll', label: 'Toll Tax' },
  { value: 'driver_salary', label: 'Driver Salary' },
  { value: 'driver_allowance', label: 'Driver Allowance' },
  { value: 'vehicle_maintenance', label: 'Vehicle Maintenance' },
  { value: 'vehicle_repair', label: 'Vehicle Repair' },
  { value: 'tyre', label: 'Tyre Spares' },
  { value: 'insurance_premium', label: 'Insurance Premium' },
  { value: 'rto_tax', label: 'RTO Tax' },
  { value: 'permit_fees', label: 'Permit Fees' },
  { value: 'loading_charges', label: 'Loading Charges' },
  { value: 'unloading_charges', label: 'Unloading Charges' },
  { value: 'office_rent', label: 'Office Rent' },
  { value: 'office_supplies', label: 'Office Supplies' },
  { value: 'salary', label: 'Staff Salary' },
  { value: 'miscellaneous', label: 'Miscellaneous' },
  { value: 'other', label: 'Other' },
  { value: 'diesel', label: 'Diesel Expense' },
  { value: 'driver_incentive', label: 'Driver Incentive' },
  { value: 'bank_emi', label: 'Bank Installment (EMI)' },
  { value: 'kharchi', label: 'Kharchi / Driver Advances' },
  { value: 'lump_sum', label: 'Lump Sum Expenses' },
  { value: 'cap_short', label: 'Cap Short / Cash Short' },
];

const COLORS = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6', '#EC4899', '#6366F1', '#14B8A6'];

export default function ExpensesPage({ isEmbedded = false }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [paymentModeFilter, setPaymentModeFilter] = useState('');
  const [vehicleNumberFilter, setVehicleNumberFilter] = useState('');
  const [expenseModal, setExpenseModal] = useState(false);
  const [editExpense, setEditExpense] = useState(null); // holds expense being edited
  const [selectedIds, setSelectedIds] = useState([]);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [downloadingPDF, setDownloadingPDF] = useState(false);
  const [page, setPage] = useState(1);
  const pdfPrintRef = useRef(null);

  // All expenses (high limit) — used for summary cards and monthly trend chart
  const { data: allExpData, isLoading: allExpLoading, refetch: refetchAll } = useExpenses({
    sort: '-expenseDate',
    limit: 500,
  });

  // Filtered expenses — used for the table only
  const expParams = useMemo(() => {
    const p = { sort: '-expenseDate', limit: 500 };
    if (category) p.category = category;
    if (search) p.search = search;
    if (paymentModeFilter) p.paymentMode = paymentModeFilter;
    return p;
  }, [category, search, paymentModeFilter]);

  const { data: expData, isLoading, refetch } = useExpenses(expParams);

  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await Promise.all([refetch(), refetchAll()]);
    setIsRefreshing(false);
  };

  const { data: vehData } = useVehicles({ limit: 200 });
  const createExpenseMutation = useCreateExpense();
  const updateExpenseMutation = useUpdateExpense();
  const deleteExpenseMutation = useDeleteExpense();
  const bulkDeleteExpensesMutation = useBulkDeleteExpenses();

  const rawExpenses = expData?.data || [];
  const allExpenses = allExpData?.data || [];
  const vehicles = vehData?.data || [];

  // Client-side vehicle number filter (matched against populated registrationNumber or vehicleNumber or description)
  const expenses = vehicleNumberFilter
    ? rawExpenses.filter(e => {
        const regNum = typeof e.linkedVehicle === 'object'
          ? (e.linkedVehicle?.registrationNumber || '')
          : (e.linkedVehicle || e.vehicleNumber || '');
        const desc = e.description || '';
        return regNum.toLowerCase().includes(vehicleNumberFilter.toLowerCase()) ||
               desc.toLowerCase().includes(vehicleNumberFilter.toLowerCase());
      })
    : rawExpenses;
  const totalPages = Math.ceil(expenses.length / 15) || 1;
  const paginatedExpenses = expenses.slice((page - 1) * 15, page * 15);
  const isAccountant = ['admin', 'superadmin', 'accountant', 'manager'].includes(user?.role);

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedIds(expenses.map(ex => ex._id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (id) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const isAllSelected = expenses.length > 0 && selectedIds.length === expenses.length;

  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return;
    try {
      if (deleteConfirm.type === 'single') {
        await deleteExpenseMutation.mutateAsync(deleteConfirm.id);
        setSelectedIds(prev => prev.filter(x => x !== deleteConfirm.id));
      } else if (deleteConfirm.type === 'bulk') {
        await bulkDeleteExpensesMutation.mutateAsync(selectedIds);
        setSelectedIds([]);
      }
      setDeleteConfirm(null);
      await handleRefresh();
    } catch {
      // Error handled by mutation toast
    }
  };

  const filteredTotalAmount = useMemo(
    () => expenses.reduce((s, e) => s + (e.totalAmount || e.amount || e.debitAmt || 0), 0),
    [expenses]
  );

  const handleDownloadPDF = async () => {
    if (!expenses || expenses.length === 0) {
      toast.error('No expense entries available to export.');
      return;
    }

    try {
      setDownloadingPDF(true);
      const element = pdfPrintRef.current;
      if (!element) {
        toast.error('PDF print container not ready');
        return;
      }

      const catLabel = category ? `_${category}` : '';
      const filename = `JB_Roadlines_Expense_Entries${catLabel}_${new Date().toISOString().slice(0, 10)}.pdf`;

      const opt = {
        margin: [6, 6, 6, 6],
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, logging: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' },
        pagebreak: { mode: ['avoid-all', 'css', 'legacy'], avoid: ['tr'] },
      };

      await html2pdf().set(opt).from(element).save();
      toast.success('Expense entries PDF downloaded successfully!');
    } catch (err) {
      console.error('PDF generation error:', err);
      toast.error('Failed to generate PDF: ' + (err.message || 'Unknown error'));
    } finally {
      setDownloadingPDF(false);
    }
  };

  // ── Summary Cards ────────────────────────────────────────────────
  const { totalFuel, totalToll, totalMaintenance, grandTotal } = useMemo(() => {
    let f = 0, t = 0, m = 0, gt = 0;
    allExpenses.forEach(e => {
      const amt = e.totalAmount || e.amount || e.debitAmt || 0;
      gt += amt;
      const cat = (e.category || '').toLowerCase();
      if (cat === 'fuel' || cat === 'diesel') f += amt;
      else if (cat === 'toll') t += amt;
      else if (['vehicle_maintenance', 'vehicle_repair', 'tyre'].includes(cat)) m += amt;
    });
    return { totalFuel: f, totalToll: t, totalMaintenance: m, grandTotal: gt };
  }, [allExpenses]);

  // ── Monthly trend for chart (uses all expenses, not filtered) ──────────────────
  const monthlyTrend = useMemo(() => {
    const months = {};
    allExpenses.forEach(e => {
      const d = e.expenseDate || e.transactionDate || e.createdAt;
      const m = d ? new Date(d).toLocaleString('en-US', { month: 'short', year: '2-digit' }) : 'Unknown';
      months[m] = (months[m] || 0) + (e.totalAmount || e.amount || e.debitAmt || 0);
    });
    return Object.entries(months).map(([month, total]) => ({ month, total })).slice(-12);
  }, [allExpenses]);

  const nowLocal = () => {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  // ── Expense Form ────────────────────────────────────────────────────────
  const { register, handleSubmit, reset, watch, setValue, formState: { errors } } = useForm({
    defaultValues: {
      category: 'fuel',
      amount: '',
      description: '',
      expenseDate: nowLocal(),
      paymentMode: 'cash',
      linkedVehicle: '',
      vendor: '',
      notes: '',
      gstApplicable: false,
      gstRate: 0,
      gstAmount: 0,
      odometer: '',
      fuelLitres: '',
      kmTravelled: '',
    }
  });

  const isGst = watch('gstApplicable');
  const watchCategory = watch('category');
  const isFuelCategory = ['fuel', 'diesel'].includes(watchCategory);
  const watchAmount = watch('amount');

  const toDatetimeLocal = (isoStr) => {
    if (!isoStr) return nowLocal();
    const d = new Date(isoStr);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const openEditModal = (expense) => {
    setEditExpense(expense);
    reset({
      category: expense.category || 'fuel',
      amount: expense.amount || expense.totalAmount || '',
      description: expense.description || '',
      expenseDate: toDatetimeLocal(expense.expenseDate || expense.transactionDate),
      paymentMode: expense.paymentMode || 'cash',
      linkedVehicle: (typeof expense.linkedVehicle === 'object' ? expense.linkedVehicle?._id : expense.linkedVehicle) || '',
      vendor: expense.vendor || '',
      notes: expense.notes || '',
      gstApplicable: expense.gstApplicable || false,
      gstRate: expense.gstRate || 0,
      gstAmount: expense.gstAmount || 0,
      odometer: expense.odometer || expense.endOdometer || '',
      fuelLitres: expense.fuelLitres || '',
      kmTravelled: expense.kmTravelled || '',
    });
    setExpenseModal(true);
  };

  const closeModal = () => {
    setExpenseModal(false);
    setEditExpense(null);
    reset({
      category: 'fuel', amount: '', description: '', expenseDate: nowLocal(),
      paymentMode: 'cash', linkedVehicle: '', vendor: '', notes: '',
      gstApplicable: false, gstRate: 0, gstAmount: 0,
      odometer: '', fuelLitres: '', kmTravelled: '',
    });
  };

  const onExpenseSubmit = async (data) => {
    try {
      const payload = {
        ...data,
        amount: Number(data.amount),
        gstRate: Number(data.gstRate || 0),
        gstAmount: Number(data.gstAmount || 0),
        expenseDate: data.expenseDate ? new Date(data.expenseDate).toISOString() : new Date().toISOString(),
      };
      // Include fuel mileage fields only when fuel/diesel category and values provided
      const isFuel = ['fuel', 'diesel'].includes(String(payload.category || '').toLowerCase());
      if (isFuel && data.odometer && Number(data.odometer) > 0) {
        payload.odometer = Number(data.odometer);
        payload.endOdometer = Number(data.odometer);
      } else {
        delete payload.odometer;
        delete payload.endOdometer;
      }
      if (isFuel && data.fuelLitres && Number(data.fuelLitres) > 0) {
        payload.fuelLitres = Number(data.fuelLitres);
      } else { delete payload.fuelLitres; }
      if (isFuel && data.kmTravelled && Number(data.kmTravelled) > 0) {
        payload.kmTravelled = Number(data.kmTravelled);
      } else { delete payload.kmTravelled; }

      if (data.linkedVehicle) {
        payload.linkedVehicle = data.linkedVehicle;
      } else {
        delete payload.linkedVehicle;
      }
      if (editExpense) {
        await updateExpenseMutation.mutateAsync({ id: editExpense._id, ...payload });
      } else {
        await createExpenseMutation.mutateAsync(payload);
      }
      closeModal();
      refetch();
    } catch { /* handled */ }
  };

  const SummaryCard = ({ label, value, icon: Icon, color }) => (
    <div className="card bg-white border border-slate-200 hover:shadow-md transition-all">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{label}</p>
          <h3 className={`text-xl font-extrabold mt-1 ${color}`}>{formatCurrency(value)}</h3>
        </div>
        <div className={`p-2.5 rounded-xl ${color.replace('text-', 'bg-').replace('600','100').replace('500','100').replace('700','100')}`}>
          <Icon size={20} className={color} />
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      {!isEmbedded ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate('/finance')} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition">
              <ArrowLeft size={18} />
            </button>
            <div>
              <h1 className="text-xl font-bold text-slate-800">Expenses</h1>
              <p className="text-sm text-slate-500 mt-0.5">Track operational costs, fuel, maintenance & admin expenses</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadPDF}
              disabled={downloadingPDF || expenses.length === 0}
              className="btn btn-secondary btn-sm flex items-center gap-1.5"
              title="Download PDF of filtered expense entries with total amount"
            >
              <FileText size={14} className="text-red-500" />
              {downloadingPDF ? 'Exporting PDF...' : 'Download PDF'}
            </button>
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              title="Refresh expenses"
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition disabled:opacity-50"
            >
              <RefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} />
            </button>
            {isAccountant && (
              <button onClick={() => { setEditExpense(null); reset({ category: 'fuel', amount: '', description: '', expenseDate: nowLocal(), paymentMode: 'cash', linkedVehicle: '', vendor: '', notes: '', gstApplicable: false, gstRate: 0, gstAmount: 0 }); setExpenseModal(true); }} className="btn btn-primary btn-sm flex items-center gap-1.5">
                <Plus size={15} /> Record Expense
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-700">Expense Management</h3>
            <p className="text-sm text-slate-500">Track operational costs, fuel, maintenance, and admin expenses</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadPDF}
              disabled={downloadingPDF || expenses.length === 0}
              className="btn btn-secondary btn-sm flex items-center gap-1.5"
              title="Download PDF of filtered expense entries with total amount"
            >
              <FileText size={14} className="text-red-500" />
              {downloadingPDF ? 'Exporting PDF...' : 'Download PDF'}
            </button>
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              title="Refresh expenses"
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition disabled:opacity-50"
            >
              <RefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} />
            </button>
            {isAccountant && (
              <button onClick={() => { setEditExpense(null); reset({ category: 'fuel', amount: '', description: '', expenseDate: nowLocal(), paymentMode: 'cash', linkedVehicle: '', vendor: '', notes: '', gstApplicable: false, gstRate: 0, gstAmount: 0 }); setExpenseModal(true); }} className="btn btn-primary btn-sm flex items-center gap-1.5">
                <Plus size={15} /> Record Expense
              </button>
            )}
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <SummaryCard label="Total Fuel Cost" value={totalFuel} icon={Fuel} color="text-red-500" />
        <SummaryCard label="Total Toll" value={totalToll} icon={CreditCard} color="text-amber-600" />
        <SummaryCard label="Maintenance" value={totalMaintenance} icon={Wrench} color="text-purple-600" />
        <SummaryCard label="Grand Total" value={grandTotal} icon={IndianRupee} color="text-blue-700" />
      </div>

      {/* Monthly Trend Chart */}
      <div className="card">
        <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
          <BarChart3 size={16} className="text-brand" /> Monthly Expense Trend
        </h3>
        {monthlyTrend.length > 0 ? (
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={monthlyTrend}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#94A3B8' }} />
              <YAxis tick={{ fontSize: 10, fill: '#94A3B8' }} />
              <Tooltip formatter={v => formatCurrency(v)} />
              <Bar dataKey="total" fill="#EF4444" radius={[4, 4, 0, 0]} name="Expenses">
                {monthlyTrend.map((_, idx) => <Cell key={idx} fill={COLORS[idx % COLORS.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-48 flex items-center justify-center text-xs text-slate-400">No expense data available</div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <select value={category} onChange={e => setCategory(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none bg-white">
            {EXPENSE_CATEGORIES.map(c => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
          <select value={paymentModeFilter} onChange={e => setPaymentModeFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none bg-white">
            <option value="">All Payment Modes</option>
            <option value="cash">Cash</option>
            <option value="bank_transfer">Bank Transfer</option>
            <option value="upi">UPI</option>
            <option value="cheque">Cheque</option>
            <option value="credit_card">Credit Card</option>
            <option value="ccms">CCMS</option>
          </select>
          <div className="relative min-w-[140px]">
            <Truck size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="text" value={vehicleNumberFilter} onChange={e => setVehicleNumberFilter(e.target.value)}
              placeholder="Vehicle No."
              className="w-full pl-8 pr-2 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none" />
            {vehicleNumberFilter && <button onClick={() => setVehicleNumberFilter('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"><X size={14} /></button>}
          </div>
          <div className="relative max-w-xs flex-1 min-w-[160px]">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search expenses..."
              className="w-full pl-8 pr-2 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none" />
            {search && <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"><X size={14} /></button>}
          </div>
        </div>

        {/* Multi-select Bulk Delete Button */}
        {isAccountant && selectedIds.length > 0 && (
          <button
            onClick={() => setDeleteConfirm({ type: 'bulk', count: selectedIds.length })}
            className="px-3 py-2 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
          >
            <Trash2 size={14} /> Delete Selected ({selectedIds.length})
          </button>
        )}
      </div>

      {/* Expenses Table */}
      <div className="card p-0 overflow-hidden">
        {isLoading ? (
          <div className="p-8 space-y-3">{[...Array(6)].map((_, i) => <div key={i} className="h-8 bg-slate-100 rounded animate-pulse" />)}</div>
        ) : expenses.length > 0 ? (
          <>
            <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="bg-slate-50 border-b border-slate-200">
                {isAccountant && (
                  <th className="px-3 py-2.5 text-center w-10">
                    <input
                      type="checkbox"
                      checked={isAllSelected}
                      onChange={handleSelectAll}
                      className="rounded border-slate-300 text-brand focus:ring-brand/20 cursor-pointer"
                      title="Select all expenses"
                    />
                  </th>
                )}
                <th className="px-3 py-2.5 text-left font-semibold text-slate-500 uppercase">Voucher</th>
                <th className="px-3 py-2.5 text-left font-semibold text-slate-500 uppercase">Date</th>
                <th className="px-3 py-2.5 text-left font-semibold text-slate-500 uppercase">Category</th>
                <th className="px-3 py-2.5 text-left font-semibold text-slate-500 uppercase">Vehicle</th>
                <th className="px-3 py-2.5 text-left font-semibold text-slate-500 uppercase">Vendor</th>
                <th className="px-3 py-2.5 text-right font-semibold text-slate-500 uppercase">Amount</th>
                <th className="px-3 py-2.5 text-left font-semibold text-slate-500 uppercase">Mode</th>
                <th className="px-3 py-2.5 text-left font-semibold text-slate-500 uppercase">Description</th>
                {isAccountant && (
                  <th className="px-3 py-2.5 text-center font-semibold text-slate-500 uppercase w-16">Actions</th>
                )}
              </tr></thead>
              <tbody className="divide-y divide-slate-50">
                {paginatedExpenses.map(e => {
                  const catColor = {
                    fuel: 'bg-red-100 text-red-700', toll: 'bg-amber-100 text-amber-700',
                    vehicle_maintenance: 'bg-purple-100 text-purple-700', vehicle_repair: 'bg-purple-100 text-purple-700',
                    tyre: 'bg-indigo-100 text-indigo-700', driver_salary: 'bg-blue-100 text-blue-700',
                    driver_allowance: 'bg-cyan-100 text-cyan-700', office_rent: 'bg-slate-100 text-slate-600',
                    office_supplies: 'bg-slate-100 text-slate-600', salary: 'bg-green-100 text-green-700',
                    insurance_premium: 'bg-teal-100 text-teal-700', rto_tax: 'bg-orange-100 text-orange-700',
                    diesel: 'bg-red-100 text-red-700', driver_incentive: 'bg-teal-100 text-teal-700',
                    bank_emi: 'bg-amber-100 text-amber-700', loading_charges: 'bg-indigo-100 text-indigo-700',
                    unloading_charges: 'bg-indigo-100 text-indigo-700', kharchi: 'bg-rose-100 text-rose-700',
                    lump_sum: 'bg-purple-100 text-purple-700', cap_short: 'bg-orange-100 text-orange-700',
                  };
                  const isSelected = selectedIds.includes(e._id);
                  return (
                    <tr key={e._id} className={`transition-colors ${isSelected ? 'bg-amber-50/40' : 'hover:bg-slate-50/50'}`}>
                      {isAccountant && (
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleSelectOne(e._id)}
                            className="rounded border-slate-300 text-brand focus:ring-brand/20 cursor-pointer"
                          />
                        </td>
                      )}
                      <td className="px-3 py-2.5 font-mono text-xs font-bold text-brand">{e.expenseNumber || e.entryNumber || '—'}</td>
                      <td className="px-3 py-2.5 text-slate-500">{formatDate(e.expenseDate || e.transactionDate)}</td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${catColor[e.category] || 'bg-slate-100 text-slate-600'}`}>
                          {(e.categoryDisplay || e.category || 'other').replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        {e.linkedVehicle ? (
                          <span className="font-mono text-[10px] font-semibold text-blue-600">
                            {typeof e.linkedVehicle === 'object' ? (e.linkedVehicle?.registrationNumber || '—') : (e.linkedVehicle || e.vehicleNumber || '—')}
                          </span>
                        ) : (e.vehicleNumber ? (
                          <span className="font-mono text-[10px] font-semibold text-blue-600">
                            {e.vehicleNumber}
                          </span>
                        ) : <span className="text-slate-300">—</span>)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 max-w-[100px] truncate">{e.vendor || '—'}</td>
                      <td className="px-3 py-2.5 text-right font-bold text-red-600">
                        {formatCurrency(e.totalAmount || e.amount || e.debitAmt || 0)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-500 capitalize">{(e.paymentMode || e.creditAccount || '').replace(/_/g, ' ')}</td>
                      <td className="px-3 py-2.5 text-slate-600 max-w-[180px] truncate">{e.description || e.narration || '—'}</td>
                      {isAccountant && (
                        <td className="px-3 py-2.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => openEditModal(e)}
                              className="p-1.5 rounded text-slate-400 hover:text-brand hover:bg-brand/10 transition"
                              title="Edit expense"
                            >
                              <Edit2 size={14} />
                            </button>
                            <button
                              onClick={() => setDeleteConfirm({ type: 'single', id: e._id, voucher: e.expenseNumber || e.description || 'Expense' })}
                              className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                              title="Delete entry"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="p-3 border-t border-slate-100 bg-white">
            <Pagination
              currentPage={page}
              totalPages={totalPages}
              totalEntries={expenses.length}
              onPageChange={setPage}
              entityLabel="expense(s)"
            />
          </div>
        </>
      ) : (
          <div className="py-16 text-center">
            <Receipt size={40} className="mx-auto text-slate-200 mb-3" />
            <p className="text-sm text-slate-400">No expenses recorded yet.</p>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center gap-3 text-red-600">
              <div className="p-2.5 rounded-full bg-red-100">
                <AlertTriangle size={22} />
              </div>
              <h3 className="text-base font-bold text-slate-800">Confirm Deletion</h3>
            </div>
            <p className="text-sm text-slate-600">
              {deleteConfirm.type === 'single'
                ? `Are you sure you want to delete expense entry "${deleteConfirm.voucher}"?`
                : `Are you sure you want to delete ${deleteConfirm.count} selected expense entries?`}
            </p>
            <p className="text-xs text-slate-400">
              This action will permanently delete the expense entry and automatically clean up its ledger entry. No other data will be affected.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setDeleteConfirm(null)} className="btn btn-secondary btn-sm">Cancel</button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleteExpenseMutation.isPending || bulkDeleteExpensesMutation.isPending}
                className="px-3 py-1.5 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors flex items-center gap-1.5"
              >
                <Trash2 size={14} />
                {deleteExpenseMutation.isPending || bulkDeleteExpensesMutation.isPending ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Record Expense Modal */}
      {expenseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <form onSubmit={handleSubmit(onExpenseSubmit)} className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 sticky top-0 bg-white rounded-t-xl">
              <h3 className="text-base font-semibold text-slate-800 flex items-center gap-2">
                <Receipt size={18} className="text-brand" />
                {editExpense ? 'Edit Expense' : 'Record Expense'}
              </h3>
              <button type="button" onClick={closeModal} className="p-1 rounded hover:bg-slate-100 text-slate-400"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Date &amp; Time *</label>
                  <input type="datetime-local" {...register('expenseDate', { required: true })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Category *</label>
                  <select {...register('category', { required: true })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20">
                    {EXPENSE_CATEGORIES.filter(c => c.value).map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Amount (₹) *</label>
                  <input type="number" step="0.01" {...register('amount', { required: true, min: 1 })}
                    className={`w-full px-3 py-2 text-sm border rounded-lg outline-none ${errors.amount ? 'border-red-300' : 'border-slate-200 focus:ring-2 focus:ring-brand/20'}`} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Payment Mode</label>
                  <select {...register('paymentMode')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20">
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="upi">UPI</option>
                    <option value="cheque">Cheque</option>
                    <option value="credit_card">Credit Card</option>
                    <option value="ccms">CCMS</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Vehicle (optional)</label>
                <select {...register('linkedVehicle')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20">
                  <option value="">— None —</option>
                  {vehicles.map(v => <option key={v._id} value={v._id}>{v.registrationNumber}</option>)}
                </select>
              </div>
              {/* Fuel Mileage fields — shown only for Fuel / Diesel category */}
              {isFuelCategory && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-amber-800">
                    <span>⛽ Fuel &amp; Odometer Mileage Log</span>
                    <span className="text-[10px] text-amber-600 font-normal">Auto-links to Fleet</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div>
                      <label className="block text-[11px] font-medium text-amber-800 mb-1">Odometer (km)</label>
                      <input type="number" step="1" min="0" placeholder="e.g. 145550"
                        {...register('odometer')}
                        className="w-full px-2.5 py-1.5 text-xs border border-amber-300 rounded-lg outline-none focus:ring-2 focus:ring-amber-400 bg-white font-mono" />
                      <p className="text-[9px] text-amber-600 mt-0.5">Dashboard meter</p>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-amber-800 mb-1">Fuel Litres</label>
                      <input type="number" step="0.1" min="0" placeholder="e.g. 70"
                        {...register('fuelLitres')}
                        className="w-full px-2.5 py-1.5 text-xs border border-amber-300 rounded-lg outline-none focus:ring-2 focus:ring-amber-400 bg-white font-mono" />
                      <p className="text-[9px] text-amber-600 mt-0.5">Diesel filled</p>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-amber-800 mb-1">KM (optional)</label>
                      <input type="number" step="1" min="0" placeholder="e.g. 350"
                        {...register('kmTravelled')}
                        className="w-full px-2.5 py-1.5 text-xs border border-amber-300 rounded-lg outline-none focus:ring-2 focus:ring-amber-400 bg-white font-mono" />
                      <p className="text-[9px] text-amber-600 mt-0.5">Or direct distance</p>
                    </div>
                  </div>
                  <div className="text-[10px] text-amber-700 bg-amber-100/80 rounded px-2 py-1">
                    💡 Enter <strong>Odometer</strong> (or KM) + <strong>Fuel Litres</strong> + select Vehicle to auto-log mileage.
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Vendor</label>
                  <input type="text" placeholder="e.g. HP Petrol Pump" {...register('vendor')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Description</label>
                  <input type="text" placeholder="Brief description" {...register('description')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
                </div>
              </div>
              {/* GST Option */}
              <div className="flex items-center gap-2">
                <input type="checkbox" id="gstExpense" {...register('gstApplicable')} className="w-4 h-4" />
                <label htmlFor="gstExpense" className="text-xs font-medium text-slate-600 cursor-pointer">GST Applicable?</label>
              </div>
              {isGst && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">GST Rate %</label>
                    <select {...register('gstRate')} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none">
                      <option value="18">18%</option><option value="12">12%</option><option value="5">5%</option><option value="28">28%</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">GST Amount</label>
                    <input type="number" disabled {...register('gstAmount')}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 outline-none" />
                  </div>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Notes</label>
                <textarea rows="2" placeholder="Internal notes..." {...register('notes')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20 resize-none" />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
              <button type="button" onClick={closeModal} className="btn btn-secondary btn-sm">Cancel</button>
              <button
                type="submit"
                disabled={createExpenseMutation.isPending || updateExpenseMutation.isPending}
                className="btn btn-primary btn-sm"
              >
                {(createExpenseMutation.isPending || updateExpenseMutation.isPending)
                  ? 'Saving...'
                  : (editExpense ? 'Save Changes' : 'Save Expense')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Hidden Container for Expense Entries PDF Export */}
      <div style={{ position: 'absolute', left: '-9999px', top: '-9999px' }}>
        <div ref={pdfPrintRef} style={{ width: '1080px', padding: '24px', backgroundColor: '#ffffff', color: '#0f172a', fontFamily: 'Arial, sans-serif' }}>
          {/* Header */}
          <div style={{ borderBottom: '2px solid #0284c7', paddingBottom: '12px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 'bold', color: '#0f172a', letterSpacing: '0.5px' }}>J.B. ROADLINES</h1>
              <p style={{ margin: '3px 0 0 0', fontSize: '11px', color: '#64748b' }}>Transport Contractors & Fleet Operations Management</p>
            </div>
            <div style={{ textAlign: 'right' }}>
              <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 'bold', color: '#0284c7' }}>EXPENSE ENTRIES STATEMENT</h2>
              <p style={{ margin: '3px 0 0 0', fontSize: '11px', fontWeight: '600', color: '#334155' }}>
                Category: {category ? category.replace(/_/g, ' ').toUpperCase() : 'All Categories'}
              </p>
              <p style={{ margin: '2px 0 0 0', fontSize: '10px', color: '#94a3b8' }}>
                Generated: {formatDateTime(new Date())}
              </p>
            </div>
          </div>

          {/* Active Filters Strip */}
          <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '10px 14px', marginBottom: '16px' }}>
            <div style={{ fontSize: '10px', fontWeight: 'bold', color: '#475569', textTransform: 'uppercase', marginBottom: '6px' }}>
              Active Filters
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', fontSize: '10px', color: '#334155' }}>
              <div><strong style={{ color: '#64748b' }}>Category:</strong> {category ? category.replace(/_/g, ' ') : 'All Categories'}</div>
              <div><strong style={{ color: '#64748b' }}>Payment Mode:</strong> {paymentModeFilter ? paymentModeFilter.toUpperCase().replace(/_/g, ' ') : 'All Modes'}</div>
              <div><strong style={{ color: '#64748b' }}>Vehicle No:</strong> {vehicleNumberFilter || 'All Vehicles'}</div>
              {search && <div><strong style={{ color: '#64748b' }}>Search:</strong> {search}</div>}
            </div>
          </div>

          {/* Totals & Summary Strip */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px', marginBottom: '16px' }}>
            <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', backgroundColor: '#f8fafc' }}>
              <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#64748b', textTransform: 'uppercase' }}>Filtered Entries</div>
              <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#0f172a', marginTop: '2px' }}>{expenses.length}</div>
            </div>
            <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', backgroundColor: '#eff6ff' }}>
              <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#1e40af', textTransform: 'uppercase' }}>All Expenses YTD</div>
              <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#1d4ed8', marginTop: '2px' }}>{formatCurrency(grandTotal)}</div>
            </div>
            <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', backgroundColor: '#fffbeb' }}>
              <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#92400e', textTransform: 'uppercase' }}>Payment Mode Filter</div>
              <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#b45309', marginTop: '2px' }}>{paymentModeFilter ? paymentModeFilter.toUpperCase() : 'ALL'}</div>
            </div>
            <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', backgroundColor: '#fef2f2' }}>
              <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#991b1b', textTransform: 'uppercase' }}>Filtered Total Amount</div>
              <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#dc2626', marginTop: '2px' }}>{formatCurrency(filteredTotalAmount)}</div>
            </div>
          </div>

          {/* Table */}
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9px', textAlign: 'left' }}>
            <thead>
              <tr style={{ backgroundColor: '#0f172a', color: '#ffffff' }}>
                <th style={{ padding: '6px 6px', textAlign: 'center', border: '1px solid #334155', width: '30px' }}>#</th>
                <th style={{ padding: '6px 8px', border: '1px solid #334155', width: '85px' }}>Voucher</th>
                <th style={{ padding: '6px 8px', border: '1px solid #334155', width: '75px' }}>Date</th>
                <th style={{ padding: '6px 8px', border: '1px solid #334155', width: '90px' }}>Category</th>
                <th style={{ padding: '6px 6px', textAlign: 'center', border: '1px solid #334155', width: '85px' }}>Vehicle No</th>
                <th style={{ padding: '6px 8px', border: '1px solid #334155', width: '110px' }}>Vendor / Paid To</th>
                <th style={{ padding: '6px 6px', textAlign: 'center', border: '1px solid #334155', width: '70px' }}>Mode</th>
                <th style={{ padding: '6px 8px', border: '1px solid #334155' }}>Description</th>
                <th style={{ padding: '6px 8px', textAlign: 'right', border: '1px solid #334155', width: '95px' }}>Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((e, idx) => {
                const veh = typeof e.linkedVehicle === 'object'
                  ? (e.linkedVehicle?.registrationNumber || '')
                  : (e.linkedVehicle || e.vehicleNumber || '');
                const amt = e.totalAmount || e.amount || e.debitAmt || 0;
                return (
                  <tr key={e._id || idx} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '5px 6px', textAlign: 'center', border: '1px solid #e2e8f0', color: '#64748b' }}>{idx + 1}</td>
                    <td style={{ padding: '5px 8px', border: '1px solid #e2e8f0', fontFamily: 'monospace', fontWeight: 'bold', color: '#0284c7' }}>{e.expenseNumber || e.entryNumber || '—'}</td>
                    <td style={{ padding: '5px 8px', border: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>{formatDate(e.expenseDate || e.transactionDate)}</td>
                    <td style={{ padding: '5px 8px', border: '1px solid #e2e8f0', textTransform: 'capitalize' }}>{(e.categoryDisplay || e.category || '').replace(/_/g, ' ')}</td>
                    <td style={{ padding: '5px 6px', textAlign: 'center', border: '1px solid #e2e8f0', fontFamily: 'monospace' }}>{veh || '—'}</td>
                    <td style={{ padding: '5px 8px', border: '1px solid #e2e8f0' }}>{e.vendor || '—'}</td>
                    <td style={{ padding: '5px 6px', textAlign: 'center', border: '1px solid #e2e8f0', textTransform: 'uppercase' }}>{(e.paymentMode || e.creditAccount || '').replace(/_/g, ' ') || '—'}</td>
                    <td style={{ padding: '5px 8px', border: '1px solid #e2e8f0' }}>{e.description || e.narration || '—'}</td>
                    <td style={{ padding: '5px 8px', textAlign: 'right', border: '1px solid #e2e8f0', fontWeight: 'bold', color: '#dc2626' }}>
                      {formatCurrency(amt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={{ backgroundColor: '#f1f5f9', fontWeight: 'bold', borderTop: '2px solid #334155' }}>
                <td colSpan="8" style={{ padding: '7px 8px', textAlign: 'right', border: '1px solid #cbd5e1', fontSize: '10px' }}>
                  TOTAL AMOUNT (FOR {expenses.length} EXPENSE ENTRIES):
                </td>
                <td style={{ padding: '7px 8px', textAlign: 'right', border: '1px solid #cbd5e1', color: '#dc2626', fontSize: '10px' }}>
                  {formatCurrency(filteredTotalAmount)}
                </td>
              </tr>
            </tfoot>
          </table>

          {/* Footer */}
          <div style={{ marginTop: '16px', paddingTop: '8px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', fontSize: '8px', color: '#94a3b8' }}>
            <span>JB Roadlines ERP • Confidential Financial Statement</span>
            <span>Page 1 • Filtered Expenses View</span>
          </div>
        </div>
      </div>
    </div>
  );
}
