import { useState, useMemo, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Pagination from '@components/shared/Pagination';
import {
  useCCLedger,
  useCreateCCLedgerEntry,
  useUpdateCCLedgerEntry,
  useDeleteCCLedgerEntry,
  useBulkDeleteCCLedgerEntries,
} from '@hooks/useData';
import { useAuth } from '@hooks/useAuth';
import { formatDate, formatDateTime, formatCurrency } from '@utils';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import * as XLSX from 'xlsx';
import html2pdf from 'html2pdf.js';
import {
  ArrowLeft, CreditCard, Plus, Search, Download, FileText,
  Calendar, ChevronDown, IndianRupee, X, Trash2, AlertTriangle,
  Pencil, ArrowUpRight, ArrowDownLeft, CheckCircle2, RefreshCw,
} from 'lucide-react';

export default function CCLedgerPage({ isEmbedded = false }) {
  const navigate = useNavigate();
  const { user } = useAuth();

  // Filters state
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [entryTypeFilter, setEntryTypeFilter] = useState('');
  const [paymentModeFilter, setPaymentModeFilter] = useState('');

  // Modals & UI state
  const [entryModal, setEntryModal] = useState(false);
  const [editEntry, setEditEntry] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [downloadingPDF, setDownloadingPDF] = useState(false);
  const pdfPrintRef = useRef(null);
  const [page, setPage] = useState(1);

  const isAccountant = ['admin', 'superadmin', 'accountant', 'manager'].includes(user?.role);

  // Query params
  const params = useMemo(() => {
    const p = { limit: 9999 };
    if (search) p.search = search;
    if (entryTypeFilter) p.entryType = entryTypeFilter;
    if (paymentModeFilter) p.paymentMode = paymentModeFilter;
    if (dateFrom) p.dateFrom = dateFrom;
    if (dateTo) p.dateTo = dateTo;
    return p;
  }, [search, entryTypeFilter, paymentModeFilter, dateFrom, dateTo]);

  const { data: ledgerData, isLoading, refetch } = useCCLedger(params);
  const createEntryMutation = useCreateCCLedgerEntry();
  const updateEntryMutation = useUpdateCCLedgerEntry();
  const deleteEntryMutation = useDeleteCCLedgerEntry();
  const bulkDeleteEntriesMutation = useBulkDeleteCCLedgerEntries();

  const rawEntries = ledgerData?.data || [];

  // Helper to format local date for input
  const nowLocal = () => {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const toDatetimeLocal = (date) => {
    if (!date) return nowLocal();
    const d = new Date(date);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  // ── Form for New Entry ───────────────────────────────────────────────────
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    defaultValues: {
      transactionDate: nowLocal(),
      entryType: 'debit',
      debitAmount: '',
      creditAmount: '',
      description: '',
      paymentMode: 'bank_transfer',
      reference: '',
      narration: '',
    },
  });

  const selectedTxType = watch('entryType');

  const onNewEntrySubmit = async (data) => {
    const dAmt = Number(data.debitAmount) || 0;
    const cAmt = Number(data.creditAmount) || 0;

    if (dAmt <= 0 && cAmt <= 0) {
      toast.error('Please enter a valid Credit or Debit amount greater than 0.');
      return;
    }

    try {
      await createEntryMutation.mutateAsync({
        transactionDate: new Date(data.transactionDate),
        description: data.description.trim(),
        entryType: data.entryType || (cAmt > 0 && dAmt === 0 ? 'credit' : 'debit'),
        debitAmount: dAmt,
        creditAmount: cAmt,
        paymentMode: data.paymentMode || 'bank_transfer',
        reference: data.reference ? data.reference.trim() : '',
        narration: data.narration ? data.narration.trim() : '',
      });

      setEntryModal(false);
      reset({
        transactionDate: nowLocal(),
        entryType: 'debit',
        debitAmount: '',
        creditAmount: '',
        description: '',
        paymentMode: 'bank_transfer',
        reference: '',
        narration: '',
      });
      refetch();
    } catch {
      // Handled by toast in hook
    }
  };

  // ── Edit Submission ──────────────────────────────────────────────────────
  const onEditSubmit = async (e) => {
    e.preventDefault();
    if (!editEntry) return;

    const form = e.target;
    const dAmt = Number(form.debitAmount.value) || 0;
    const cAmt = Number(form.creditAmount.value) || 0;
    const desc = form.description.value?.trim();

    if (!desc) {
      toast.error('Description/Particulars is required.');
      return;
    }

    if (dAmt <= 0 && cAmt <= 0) {
      toast.error('Please enter a valid Credit or Debit amount greater than 0.');
      return;
    }

    const type = form.entryType?.value || (cAmt > 0 && dAmt === 0 ? 'credit' : 'debit');

    try {
      await updateEntryMutation.mutateAsync({
        id: editEntry._id || editEntry.id,
        data: {
          transactionDate: new Date(form.transactionDate.value),
          description: desc,
          entryType: type,
          debitAmount: dAmt,
          creditAmount: cAmt,
          paymentMode: form.paymentMode.value,
          reference: form.reference.value?.trim(),
          narration: form.narration.value?.trim(),
        },
      });

      setEditEntry(null);
      refetch();
    } catch {
      // Handled by toast in hook
    }
  };

  // ── Delete Confirmation ──────────────────────────────────────────────────
  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return;
    try {
      if (deleteConfirm.type === 'single') {
        await deleteEntryMutation.mutateAsync(deleteConfirm.id);
        setSelectedIds((prev) => prev.filter((x) => x !== deleteConfirm.id));
      } else if (deleteConfirm.type === 'bulk') {
        await bulkDeleteEntriesMutation.mutateAsync(selectedIds);
        setSelectedIds([]);
      }
      setDeleteConfirm(null);
      refetch();
    } catch {
      // Handled by toast
    }
  };

  // ── Running Balance & Sequential Calculation ─────────────────────────────
  // 1. Sort ascending (oldest first) so balance accumulates chronologically.
  // 2. Reverse so that newly added / latest entries appear at the top.
  const { totalCredit, totalDebit, closingBalance, entriesWithBalance } = useMemo(() => {
    const ascending = [...rawEntries].sort(
      (a, b) => new Date(a.transactionDate) - new Date(b.transactionDate)
    );

    let running = 0;
    let sumCredit = 0;
    let sumDebit = 0;

    const withBal = ascending.map((e) => {
      const dAmt = Number(e.debitAmount !== undefined ? e.debitAmount : (e.entryType === 'debit' ? e.amount : 0)) || 0;
      const cAmt = Number(e.creditAmount !== undefined ? e.creditAmount : (e.entryType === 'credit' ? e.amount : 0)) || 0;

      sumCredit += cAmt;
      sumDebit += dAmt;

      // In a CC (Cash Credit) account or standard ledger:
      // Credits increase the balance (deposits/repayments into CC account)
      // Debits reduce the balance (withdrawals/charges)
      running = running + cAmt - dAmt;

      return {
        ...e,
        debitAmt: dAmt,
        creditAmt: cAmt,
        closingBalance: running,
      };
    });

    // Reverse for latest/newest entry at the top first
    const newestFirst = [...withBal].reverse();

    return {
      totalCredit: sumCredit,
      totalDebit: sumDebit,
      closingBalance: running,
      entriesWithBalance: newestFirst,
    };
  }, [rawEntries]);

  const PER_PAGE = 15;
  const totalPages = Math.ceil(entriesWithBalance.length / PER_PAGE) || 1;
  const paginatedCCLedger = useMemo(() => {
    return entriesWithBalance.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  }, [entriesWithBalance, page]);

  useEffect(() => {
    setPage(1);
  }, [search, entryTypeFilter, paymentModeFilter, dateFrom, dateTo]);

  // ── Checkbox Selection ───────────────────────────────────────────────────
  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedIds(entriesWithBalance.map((ex) => ex._id || ex.id).filter(Boolean));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (id) => {
    if (!id) return;
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const isAllSelected =
    entriesWithBalance.length > 0 && selectedIds.length === entriesWithBalance.length;

  // ── Excel Export ─────────────────────────────────────────────────────────
  const handleExportExcel = () => {
    if (entriesWithBalance.length === 0) {
      toast.error('No CC ledger entries to export.');
      return;
    }

    const data = entriesWithBalance.map((e) => ({
      'Entry No': e.entryNumber || '—',
      'Date & Time': formatDateTime(e.transactionDate),
      'Description / Particulars': e.description || '—',
      'Transaction Type': (e.entryType || (e.creditAmt > 0 ? 'credit' : 'debit')).toUpperCase(),
      'Payment Mode': (e.paymentMode || '—').replace(/_/g, ' ').toUpperCase(),
      'Reference / Remarks': e.reference || '—',
      'Debit (₹)': e.debitAmt || 0,
      'Credit (₹)': e.creditAmt || 0,
      'Running Balance (₹)': e.closingBalance ?? 0,
      'Notes': e.narration || '',
    }));

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'CC_Ledger');
    XLSX.writeFile(wb, `JB_Roadlines_CC_Ledger_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success('CC Ledger exported to Excel successfully!');
  };

  // ── PDF Export ───────────────────────────────────────────────────────────
  const handleDownloadPDF = async () => {
    if (!entriesWithBalance || entriesWithBalance.length === 0) {
      toast.error('No CC ledger entries available to export.');
      return;
    }

    try {
      setDownloadingPDF(true);
      const element = pdfPrintRef.current;
      if (!element) {
        toast.error('PDF container not ready.');
        return;
      }

      const filename = `JB_Roadlines_CC_Ledger_${new Date().toISOString().slice(0, 10)}.pdf`;

      const opt = {
        margin: [6, 6, 6, 6],
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, logging: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' },
        pagebreak: { mode: ['avoid-all', 'css', 'legacy'], avoid: ['tr'] },
      };

      await html2pdf().set(opt).from(element).save();
      toast.success('CC Ledger PDF downloaded successfully!');
    } catch (err) {
      console.error('PDF generation error:', err);
      toast.error('Failed to generate PDF: ' + (err.message || 'Unknown error'));
    } finally {
      setDownloadingPDF(false);
    }
  };

  const PaymentBadge = ({ mode }) => {
    const formatted = (mode || 'bank_transfer').replace(/_/g, ' ');
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 capitalize">
        {formatted}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {!isEmbedded && (
            <button
              onClick={() => navigate('/finance')}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition"
              title="Back to Finance Hub"
            >
              <ArrowLeft size={18} />
            </button>
          )}
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-800">CC Ledger</h1>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                Cash Credit Facility
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              Independent Cash Credit account ledger, credit/debit transactions &amp; running balance
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => refetch()}
            className="btn btn-secondary btn-sm flex items-center gap-1.5"
            title="Refresh entries"
          >
            <RefreshCw size={13} />
          </button>
          <button
            onClick={handleExportExcel}
            disabled={entriesWithBalance.length === 0}
            className="btn btn-secondary btn-sm flex items-center gap-1.5"
          >
            <Download size={14} /> Export Excel
          </button>
          <button
            onClick={handleDownloadPDF}
            disabled={downloadingPDF || entriesWithBalance.length === 0}
            className="btn btn-secondary btn-sm flex items-center gap-1.5"
            title="Download PDF statement"
          >
            <FileText size={14} className="text-red-500" />
            {downloadingPDF ? 'Exporting PDF...' : 'Download PDF'}
          </button>

          {isAccountant && (
            <button
              onClick={() => {
                reset({
                  transactionDate: nowLocal(),
                  entryType: 'debit',
                  debitAmount: '',
                  creditAmount: '',
                  description: '',
                  paymentMode: 'bank_transfer',
                  reference: '',
                  narration: '',
                });
                setEntryModal(true);
              }}
              className="btn btn-primary btn-sm flex items-center gap-1.5 shadow-sm"
            >
              <Plus size={15} /> New Entry
            </button>
          )}
        </div>
      </div>

      {/* Balance Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Total Credit */}
        <div className="card bg-gradient-to-br from-green-50 to-white border-green-100 p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold text-green-600 uppercase tracking-wider">Total Credit (Deposits/Receipts)</p>
            <div className="p-1.5 rounded-lg bg-green-100/70 text-green-700">
              <ArrowDownLeft size={16} />
            </div>
          </div>
          <h3 className="text-xl font-extrabold text-green-700 mt-1">
            {formatCurrency(totalCredit)}
          </h3>
          <p className="text-[11px] text-green-600/80 mt-1">Total inflows into CC facility</p>
        </div>

        {/* Total Debit */}
        <div className="card bg-gradient-to-br from-red-50 to-white border-red-100 p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold text-red-600 uppercase tracking-wider">Total Debit (Withdrawals/Charges)</p>
            <div className="p-1.5 rounded-lg bg-red-100/70 text-red-700">
              <ArrowUpRight size={16} />
            </div>
          </div>
          <h3 className="text-xl font-extrabold text-red-700 mt-1">
            {formatCurrency(totalDebit)}
          </h3>
          <p className="text-[11px] text-red-600/80 mt-1">Total CC utilization &amp; payments</p>
        </div>

        {/* Current / Closing Balance */}
        <div className="card bg-gradient-to-br from-blue-50 to-white border-blue-100 p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold text-blue-600 uppercase tracking-wider">Current / Closing Balance</p>
            <div className="p-1.5 rounded-lg bg-blue-100/70 text-blue-700">
              <CreditCard size={16} />
            </div>
          </div>
          <h3
            className={`text-xl font-extrabold mt-1 ${
              closingBalance >= 0 ? 'text-green-700' : 'text-red-700'
            }`}
          >
            {formatCurrency(closingBalance)}
          </h3>
          <p className="text-[11px] text-slate-500 mt-1">
            {closingBalance >= 0 ? 'Surplus / In Credit' : 'Overdrawn / Utilized Balance'}
          </p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-xl border border-slate-200">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[280px]">
          {/* Date Filter */}
          <div className="flex items-center gap-1.5">
            <Calendar size={14} className="text-slate-400" />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand/20 outline-none"
              title="From date"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand/20 outline-none"
              title="To date"
            />
            {(dateFrom || dateTo) && (
              <button
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
                className="text-xs text-red-500 hover:underline px-1"
              >
                Clear
              </button>
            )}
          </div>

          {/* Search Box */}
          <div className="relative flex-1 min-w-[160px] max-w-sm">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search description, ref, mode..."
              className="w-full pl-8 pr-7 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Type Filter */}
          <select
            value={entryTypeFilter}
            onChange={(e) => setEntryTypeFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand/20 outline-none bg-white text-slate-700"
          >
            <option value="">All Transactions</option>
            <option value="credit">Credit Only (Deposits)</option>
            <option value="debit">Debit Only (Withdrawals)</option>
          </select>

          {/* Payment Mode Filter */}
          <select
            value={paymentModeFilter}
            onChange={(e) => setPaymentModeFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand/20 outline-none bg-white text-slate-700"
          >
            <option value="">All Payment Modes</option>
            <option value="bank_transfer">Bank Transfer (NEFT/RTGS)</option>
            <option value="cheque">Cheque</option>
            <option value="net_banking">Net Banking</option>
            <option value="upi">UPI</option>
            <option value="cash">Cash</option>
            <option value="credit_card">Credit Card</option>
            <option value="other">Other</option>
          </select>
        </div>

        {/* Multi-select Bulk Delete */}
        {isAccountant && selectedIds.length > 0 && (
          <button
            onClick={() => setDeleteConfirm({ type: 'bulk', count: selectedIds.length })}
            className="px-3 py-1.5 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
          >
            <Trash2 size={13} /> Delete Selected ({selectedIds.length})
          </button>
        )}
      </div>

      {/* CC Ledger Table */}
      <div className="card p-0 overflow-hidden border border-slate-200 bg-white shadow-sm">
        {isLoading ? (
          <div className="p-8 space-y-3">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-9 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : entriesWithBalance.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  {isAccountant && (
                    <th className="px-3 py-3 text-center w-10">
                      <input
                        type="checkbox"
                        checked={isAllSelected}
                        onChange={handleSelectAll}
                        className="rounded border-slate-300 text-brand focus:ring-brand/20 cursor-pointer"
                        title="Select all"
                      />
                    </th>
                  )}
                  <th className="px-3 py-3 font-semibold uppercase tracking-wider text-[10px] text-slate-500">
                    Date &amp; Time
                  </th>
                  <th className="px-3 py-3 font-semibold uppercase tracking-wider text-[10px] text-slate-500">
                    Entry No.
                  </th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px] text-slate-500">
                    Particulars / Description
                  </th>
                  <th className="px-3 py-3 font-semibold uppercase tracking-wider text-[10px] text-slate-500">
                    Remarks / Ref
                  </th>
                  <th className="px-3 py-3 font-semibold uppercase tracking-wider text-[10px] text-slate-500">
                    Mode
                  </th>
                  <th className="px-3 py-3 text-right font-semibold uppercase tracking-wider text-[10px] text-red-500">
                    Debit (₹)
                  </th>
                  <th className="px-3 py-3 text-right font-semibold uppercase tracking-wider text-[10px] text-green-600">
                    Credit (₹)
                  </th>
                  <th className="px-3 py-3 text-right font-bold uppercase tracking-wider text-[10px] text-slate-700 bg-slate-100/70">
                    Running Balance (₹)
                  </th>
                  {isAccountant && (
                    <th className="px-3 py-3 text-center font-semibold uppercase tracking-wider text-[10px] text-slate-500 w-20">
                      Actions
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {paginatedCCLedger.map((e, idx) => {
                  const id = e._id || e.id;
                  const isSelected = id ? selectedIds.includes(id) : false;
                  const isCredit = e.creditAmt > 0 && e.debitAmt === 0;

                  return (
                    <tr
                      key={id || idx}
                      className={`transition-colors ${
                        isSelected ? 'bg-amber-50/50' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      {isAccountant && (
                        <td className="px-3 py-2.5 text-center">
                          {id ? (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleSelectOne(id)}
                              className="rounded border-slate-300 text-brand focus:ring-brand/20 cursor-pointer"
                            />
                          ) : null}
                        </td>
                      )}
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-500 font-mono text-[11px]">
                        {formatDateTime(e.transactionDate)}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px] font-semibold text-brand">
                        {e.entryNumber || `CC-${String(idx + 1).padStart(4, '0')}`}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-800">{e.description}</div>
                        {e.narration && (
                          <div className="text-[10px] text-slate-400 mt-0.5">{e.narration}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-600 text-[11px]">
                        {e.reference || '—'}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <PaymentBadge mode={e.paymentMode} />
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap font-bold text-red-600">
                        {e.debitAmt > 0 ? formatCurrency(e.debitAmt) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap font-bold text-green-600">
                        {e.creditAmt > 0 ? formatCurrency(e.creditAmt) : '—'}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right whitespace-nowrap font-extrabold bg-slate-50/50 ${
                          e.closingBalance >= 0 ? 'text-green-700' : 'text-red-700'
                        }`}
                      >
                        {formatCurrency(e.closingBalance)}
                      </td>
                      {isAccountant && (
                        <td className="px-3 py-2.5 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => setEditEntry(e)}
                              className="p-1 rounded text-slate-400 hover:text-brand hover:bg-slate-100 transition"
                              title="Edit CC entry"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              onClick={() => setDeleteConfirm({ type: 'single', id })}
                              className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                              title="Delete CC entry"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-slate-100 font-bold text-slate-800 border-t-2 border-slate-300">
                <tr>
                  {isAccountant && <td />}
                  <td colSpan={4} className="px-4 py-2.5 text-right uppercase tracking-wider text-[11px]">
                    Total Summary:
                  </td>
                  <td className="px-3 py-2.5 text-xs text-slate-500 font-normal">
                    {entriesWithBalance.length} entries
                  </td>
                  <td className="px-3 py-2.5 text-right font-extrabold text-red-600">
                    {formatCurrency(totalDebit)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-extrabold text-green-600">
                    {formatCurrency(totalCredit)}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-extrabold ${
                      closingBalance >= 0 ? 'text-green-700' : 'text-red-700'
                    }`}
                  >
                    {formatCurrency(closingBalance)}
                  </td>
                  {isAccountant && <td />}
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center text-slate-400">
            <CreditCard size={36} className="mx-auto mb-2 text-slate-300" />
            <p className="text-sm font-semibold text-slate-600">No CC Ledger Entries Found</p>
            <p className="text-xs text-slate-400 mt-1">
              Click &quot;New Entry&quot; above to record your first Cash Credit transaction.
            </p>
          </div>
        )}
      </div>

      {entriesWithBalance.length > 0 && (
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalEntries={entriesWithBalance.length}
          onPageChange={setPage}
          entityLabel="CC ledger entry/entries"
        />
      )}

      {/* ── MODAL: New CC Ledger Entry ────────────────────────────────────── */}
      {entryModal && (
        <div className="modal-backdrop">
          <div className="modal-content max-w-lg w-full bg-white rounded-2xl shadow-2xl p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-brand/10 text-brand">
                  <CreditCard size={18} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800">New CC Ledger Entry</h3>
                  <p className="text-xs text-slate-400">Post a transaction into Cash Credit facility</p>
                </div>
              </div>
              <button
                onClick={() => setEntryModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit(onNewEntrySubmit)} className="space-y-4">
              {/* Date & Time */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Transaction Date &amp; Time *
                </label>
                <input
                  type="datetime-local"
                  {...register('transactionDate', { required: true })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none"
                />
              </div>

              {/* Transaction Type Radio Selector */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Transaction Type *
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label
                    className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border cursor-pointer text-xs font-bold transition ${
                      selectedTxType === 'debit'
                        ? 'border-red-500 bg-red-50/50 text-red-700 shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    <input
                      type="radio"
                      value="debit"
                      {...register('entryType')}
                      className="sr-only"
                      onChange={() => {
                        setValue('entryType', 'debit');
                        setValue('creditAmount', '');
                      }}
                    />
                    <ArrowUpRight size={14} className="text-red-500" />
                    <span>Debit (Withdrawal / Charge)</span>
                  </label>

                  <label
                    className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border cursor-pointer text-xs font-bold transition ${
                      selectedTxType === 'credit'
                        ? 'border-green-500 bg-green-50/50 text-green-700 shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    <input
                      type="radio"
                      value="credit"
                      {...register('entryType')}
                      className="sr-only"
                      onChange={() => {
                        setValue('entryType', 'credit');
                        setValue('debitAmount', '');
                      }}
                    />
                    <ArrowDownLeft size={14} className="text-green-600" />
                    <span>Credit (Deposit / Receipt)</span>
                  </label>
                </div>
              </div>

              {/* Amounts Grid */}
              <div className="grid grid-cols-2 gap-3">
                {selectedTxType === 'debit' ? (
                  <div className="col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Debit Amount (₹) *
                    </label>
                    <div className="relative">
                      <IndianRupee size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        {...register('debitAmount', { required: selectedTxType === 'debit' })}
                        className="w-full pl-8 pr-3 py-2 text-xs border border-red-200 rounded-lg focus:ring-2 focus:ring-red-400/20 outline-none font-bold text-red-600 bg-red-50/20"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Credit Amount (₹) *
                    </label>
                    <div className="relative">
                      <IndianRupee size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        {...register('creditAmount', { required: selectedTxType === 'credit' })}
                        className="w-full pl-8 pr-3 py-2 text-xs border border-green-200 rounded-lg focus:ring-2 focus:ring-green-400/20 outline-none font-bold text-green-600 bg-green-50/20"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Description / Particulars */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Description / Particulars *
                </label>
                <input
                  type="text"
                  placeholder="e.g. CC interest charge, Supplier payout, Bank deposit"
                  {...register('description', { required: 'Description is required' })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none"
                />
                {errors.description && (
                  <p className="text-red-500 text-[10px] mt-1">{errors.description.message}</p>
                )}
              </div>

              {/* Payment Mode & Reference */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Payment Mode
                  </label>
                  <select
                    {...register('paymentMode')}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none bg-white text-slate-700"
                  >
                    <option value="bank_transfer">Bank Transfer (NEFT/RTGS)</option>
                    <option value="cheque">Cheque</option>
                    <option value="net_banking">Net Banking</option>
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="credit_card">Credit Card</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Remarks / Reference
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Chq #002341, UTR 93821"
                    {...register('reference')}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none"
                  />
                </div>
              </div>

              {/* Narration */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Internal Notes / Narration (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Additional audit or ledger details..."
                  {...register('narration')}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none resize-none"
                />
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEntryModal(false)}
                  className="btn btn-secondary btn-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createEntryMutation.isPending}
                  className="btn btn-primary btn-sm flex items-center gap-1.5 shadow-sm"
                >
                  <CheckCircle2 size={14} />
                  {createEntryMutation.isPending ? 'Saving...' : 'Save CC Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: Edit CC Entry ──────────────────────────────────────────── */}
      {editEntry && (
        <div className="modal-backdrop">
          <div className="modal-content max-w-lg w-full bg-white rounded-2xl shadow-2xl p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-brand/10 text-brand">
                  <Pencil size={18} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800">Edit CC Ledger Entry</h3>
                  <p className="text-xs text-slate-400">
                    {editEntry.entryNumber || 'Update CC transaction'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setEditEntry(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={onEditSubmit} className="space-y-4">
              {/* Date */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Transaction Date &amp; Time *
                </label>
                <input
                  type="datetime-local"
                  name="transactionDate"
                  defaultValue={toDatetimeLocal(editEntry.transactionDate)}
                  required
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none"
                />
              </div>

              {/* Type */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Transaction Nature
                </label>
                <select
                  name="entryType"
                  defaultValue={editEntry.entryType || (editEntry.creditAmt > 0 ? 'credit' : 'debit')}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none bg-white text-slate-700 font-semibold"
                >
                  <option value="debit">Debit (Withdrawal / Charge)</option>
                  <option value="credit">Credit (Deposit / Inflow)</option>
                </select>
              </div>

              {/* Amounts Grid */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Debit Amount (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    name="debitAmount"
                    defaultValue={editEntry.debitAmt || (editEntry.entryType === 'debit' ? editEntry.amount : '')}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none font-bold text-red-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Credit Amount (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    name="creditAmount"
                    defaultValue={editEntry.creditAmt || (editEntry.entryType === 'credit' ? editEntry.amount : '')}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none font-bold text-green-600"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Description / Particulars *
                </label>
                <input
                  type="text"
                  name="description"
                  defaultValue={editEntry.description || ''}
                  required
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none"
                />
              </div>

              {/* Payment Mode & Reference */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Payment Mode
                  </label>
                  <select
                    name="paymentMode"
                    defaultValue={editEntry.paymentMode || 'bank_transfer'}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none bg-white text-slate-700"
                  >
                    <option value="bank_transfer">Bank Transfer (NEFT/RTGS)</option>
                    <option value="cheque">Cheque</option>
                    <option value="net_banking">Net Banking</option>
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="credit_card">Credit Card</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Remarks / Reference
                  </label>
                  <input
                    type="text"
                    name="reference"
                    defaultValue={editEntry.reference || ''}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none"
                  />
                </div>
              </div>

              {/* Narration */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Narration / Notes
                </label>
                <textarea
                  name="narration"
                  rows={2}
                  defaultValue={editEntry.narration || ''}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none resize-none"
                />
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditEntry(null)}
                  className="btn btn-secondary btn-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updateEntryMutation.isPending}
                  className="btn btn-primary btn-sm flex items-center gap-1.5 shadow-sm"
                >
                  <CheckCircle2 size={14} />
                  {updateEntryMutation.isPending ? 'Updating...' : 'Update CC Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: Delete Confirmation ────────────────────────────────────── */}
      {deleteConfirm && (
        <div className="modal-backdrop">
          <div className="modal-content max-w-sm w-full bg-white rounded-2xl shadow-2xl p-6 text-center">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-3">
              <AlertTriangle size={24} />
            </div>
            <h3 className="text-base font-bold text-slate-800">Confirm Deletion</h3>
            <p className="text-xs text-slate-500 mt-1 mb-5">
              {deleteConfirm.type === 'bulk'
                ? `Are you sure you want to delete ${deleteConfirm.count} selected CC ledger entries? This action cannot be undone.`
                : 'Are you sure you want to delete this CC ledger entry? This action cannot be undone.'}
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="btn btn-secondary btn-sm px-4"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                disabled={deleteEntryMutation.isPending || bulkDeleteEntriesMutation.isPending}
                className="btn bg-red-600 hover:bg-red-700 text-white btn-sm px-4 shadow-sm"
              >
                {deleteEntryMutation.isPending || bulkDeleteEntriesMutation.isPending
                  ? 'Deleting...'
                  : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Hidden Print Container for High-Quality PDF Export ────────────── */}
      <div style={{ position: 'absolute', left: '-9999px', top: '-9999px' }}>
        <div
          ref={pdfPrintRef}
          style={{
            width: '1080px',
            padding: '24px',
            backgroundColor: '#ffffff',
            color: '#0f172a',
            fontFamily: 'Arial, sans-serif',
          }}
        >
          {/* Print Header */}
          <div
            style={{
              borderBottom: '2px solid #0284c7',
              paddingBottom: '12px',
              marginBottom: '16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
            }}
          >
            <div>
              <h1
                style={{
                  margin: 0,
                  fontSize: '24px',
                  fontWeight: 'bold',
                  color: '#0f172a',
                  letterSpacing: '0.5px',
                }}
              >
                J.B. ROADLINES
              </h1>
              <p style={{ margin: '3px 0 0 0', fontSize: '11px', color: '#64748b' }}>
                Transport Contractors &amp; Fleet Operations Management
              </p>
            </div>
            <div style={{ textAlign: 'right' }}>
              <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 'bold', color: '#0284c7' }}>
                CC LEDGER STATEMENT
              </h2>
              <p style={{ margin: '3px 0 0 0', fontSize: '11px', fontWeight: '600', color: '#334155' }}>
                Cash Credit Facility Account
              </p>
              <p style={{ margin: '2px 0 0 0', fontSize: '10px', color: '#94a3b8' }}>
                Generated on: {formatDate(new Date())}
              </p>
            </div>
          </div>

          {/* Print KPI Summary Strip */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 1fr)',
              gap: '12px',
              marginBottom: '16px',
            }}
          >
            <div
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: '6px',
                padding: '8px 10px',
                backgroundColor: '#f8fafc',
              }}
            >
              <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#64748b', textTransform: 'uppercase' }}>
                Total Entries
              </div>
              <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#0f172a', marginTop: '2px' }}>
                {entriesWithBalance.length}
              </div>
            </div>
            <div
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: '6px',
                padding: '8px 10px',
                backgroundColor: '#f0fdf4',
              }}
            >
              <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#166534', textTransform: 'uppercase' }}>
                Total Credits
              </div>
              <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#15803d', marginTop: '2px' }}>
                {formatCurrency(totalCredit)}
              </div>
            </div>
            <div
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: '6px',
                padding: '8px 10px',
                backgroundColor: '#fef2f2',
              }}
            >
              <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#991b1b', textTransform: 'uppercase' }}>
                Total Debits
              </div>
              <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#b91c1c', marginTop: '2px' }}>
                {formatCurrency(totalDebit)}
              </div>
            </div>
            <div
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: '6px',
                padding: '8px 10px',
                backgroundColor: closingBalance >= 0 ? '#f0fdf4' : '#fffbeb',
              }}
            >
              <div
                style={{
                  fontSize: '9px',
                  fontWeight: 'bold',
                  color: closingBalance >= 0 ? '#166534' : '#92400e',
                  textTransform: 'uppercase',
                }}
              >
                Closing Balance
              </div>
              <div
                style={{
                  fontSize: '14px',
                  fontWeight: 'bold',
                  color: closingBalance >= 0 ? '#15803d' : '#b45309',
                  marginTop: '2px',
                }}
              >
                {formatCurrency(closingBalance)}
              </div>
            </div>
          </div>

          {/* Print Table */}
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '9px',
              textAlign: 'left',
            }}
          >
            <thead>
              <tr style={{ backgroundColor: '#0f172a', color: '#ffffff' }}>
                <th style={{ padding: '6px 8px', border: '1px solid #334155' }}>Date &amp; Time</th>
                <th style={{ padding: '6px 8px', border: '1px solid #334155' }}>Entry No</th>
                <th style={{ padding: '6px 8px', border: '1px solid #334155' }}>Particulars / Description</th>
                <th style={{ padding: '6px 8px', border: '1px solid #334155' }}>Reference</th>
                <th style={{ padding: '6px 8px', border: '1px solid #334155' }}>Mode</th>
                <th style={{ padding: '6px 8px', textAlign: 'right', border: '1px solid #334155' }}>Debit (₹)</th>
                <th style={{ padding: '6px 8px', textAlign: 'right', border: '1px solid #334155' }}>Credit (₹)</th>
                <th style={{ padding: '6px 8px', textAlign: 'right', border: '1px solid #334155' }}>Running Balance (₹)</th>
              </tr>
            </thead>
            <tbody>
              {entriesWithBalance.map((e, i) => {
                const rowBg = i % 2 === 0 ? '#ffffff' : '#f8fafc';
                return (
                  <tr
                    key={e._id || e.id || i}
                    style={{
                      backgroundColor: rowBg,
                      borderBottom: '1px solid #e2e8f0',
                      pageBreakInside: 'avoid',
                    }}
                  >
                    <td style={{ padding: '5px 8px', borderRight: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>
                      {formatDateTime(e.transactionDate)}
                    </td>
                    <td style={{ padding: '5px 8px', borderRight: '1px solid #e2e8f0', fontWeight: 'bold' }}>
                      {e.entryNumber || '—'}
                    </td>
                    <td style={{ padding: '5px 8px', borderRight: '1px solid #e2e8f0' }}>
                      {e.description}
                    </td>
                    <td style={{ padding: '5px 8px', borderRight: '1px solid #e2e8f0' }}>
                      {e.reference || '—'}
                    </td>
                    <td style={{ padding: '5px 8px', borderRight: '1px solid #e2e8f0', textTransform: 'capitalize' }}>
                      {(e.paymentMode || '—').replace(/_/g, ' ')}
                    </td>
                    <td style={{ padding: '5px 8px', textAlign: 'right', borderRight: '1px solid #e2e8f0', color: '#b91c1c', fontWeight: 'bold' }}>
                      {e.debitAmt > 0 ? formatCurrency(e.debitAmt) : '—'}
                    </td>
                    <td style={{ padding: '5px 8px', textAlign: 'right', borderRight: '1px solid #e2e8f0', color: '#15803d', fontWeight: 'bold' }}>
                      {e.creditAmt > 0 ? formatCurrency(e.creditAmt) : '—'}
                    </td>
                    <td
                      style={{
                        padding: '5px 8px',
                        textAlign: 'right',
                        fontWeight: 'bold',
                        color: e.closingBalance >= 0 ? '#15803d' : '#b91c1c',
                      }}
                    >
                      {formatCurrency(e.closingBalance)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={{ backgroundColor: '#f1f5f9', fontWeight: 'bold', borderTop: '2px solid #0f172a' }}>
                <td colSpan={5} style={{ padding: '6px 8px', borderRight: '1px solid #cbd5e1' }}>
                  GRAND TOTAL
                </td>
                <td style={{ padding: '6px 8px', textAlign: 'right', color: '#b91c1c', borderRight: '1px solid #cbd5e1' }}>
                  {formatCurrency(totalDebit)}
                </td>
                <td style={{ padding: '6px 8px', textAlign: 'right', color: '#15803d', borderRight: '1px solid #cbd5e1' }}>
                  {formatCurrency(totalCredit)}
                </td>
                <td
                  style={{
                    padding: '6px 8px',
                    textAlign: 'right',
                    color: closingBalance >= 0 ? '#15803d' : '#b91c1c',
                  }}
                >
                  {formatCurrency(closingBalance)}
                </td>
              </tr>
            </tfoot>
          </table>

          {/* Footer */}
          <div
            style={{
              marginTop: '16px',
              paddingTop: '8px',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '9px',
              color: '#94a3b8',
            }}
          >
            <span>JB Roadlines ERP • Confidential Financial Document</span>
            <span>All monetary values shown in INR (₹)</span>
          </div>
        </div>
      </div>
    </div>
  );
}
