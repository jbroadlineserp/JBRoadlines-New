import { useState, useMemo, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Pagination from '@components/shared/Pagination';
import { useLedger, useCreateLedgerEntry, useUpdateLedgerEntry, useDeleteLedgerEntry, useBulkDeleteLedgerEntries, useCustomers, useDrivers, useCreateDriverLedgerEntry, useCreateExpense, useVehicles } from '@hooks/useData';
import { useAuth } from '@hooks/useAuth';
import { formatDate, formatDateTime, formatCurrency } from '@utils';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import * as XLSX from 'xlsx';
import html2pdf from 'html2pdf.js';
import {
  ArrowLeft, BookOpen, Plus, Search, Download, FileText,
  Calendar, User, Building2, ChevronDown, ChevronUp, IndianRupee,
  Filter, X, Trash2, AlertTriangle, Pencil, Receipt, Truck,
  CreditCard, ArrowDownLeft, ArrowUpRight, CheckCircle2,
} from 'lucide-react';

const EXPENSE_CATEGORIES = [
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

// Helper functions for date formatting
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

export default function LedgerPage({ isEmbedded = false }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [selectedCustomer, setSelectedCustomer] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [entryType, setEntryType] = useState('');
  const [paymentModeFilter, setPaymentModeFilter] = useState('');
  const [vehicleNumberFilter, setVehicleNumberFilter] = useState('');
  const [downloadingPDF, setDownloadingPDF] = useState(false);
  const pdfPrintRef = useRef(null);
  const [journalModal, setJournalModal] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [editEntry, setEditEntry] = useState(null); // holds entry being edited
  const [page, setPage] = useState(1);

  const { data: custData } = useCustomers({ limit: 200 });
  const customers = custData?.data || [];

  const params = useMemo(() => {
    const p = { limit: 9999 }; // fetch all entries — ledger is a full financial summary
    if (search) p.search = search;
    if (entryType) p.entryType = entryType;
    if (selectedCustomer) p.party = selectedCustomer;
    if (dateFrom) p.dateFrom = dateFrom;
    if (dateTo) p.dateTo = dateTo;
    if (paymentModeFilter) p.paymentMode = paymentModeFilter;
    return p;
  }, [search, entryType, selectedCustomer, dateFrom, dateTo, paymentModeFilter]);

  const { data: ledgerData, isLoading, refetch } = useLedger(params);
  const createEntryMutation = useCreateLedgerEntry();
  const updateEntryMutation = useUpdateLedgerEntry();
  const deleteEntryMutation = useDeleteLedgerEntry();
  const bulkDeleteEntriesMutation = useBulkDeleteLedgerEntries();
  const entries = ledgerData?.data || [];
  const isAccountant = ['admin', 'superadmin', 'accountant', 'manager'].includes(user?.role);

  // ── Additional data for the 3-option Post General Entry dropdown ─────────────
  const { data: driversData } = useDrivers({ limit: 200 });
  const drivers = driversData?.data || [];
  const { data: vehData } = useVehicles({ limit: 200 });
  const vehicles = vehData?.data || [];
  const createExpenseMutation = useCreateExpense();

  // ── Post General Entry dropdown ──────────────────────────────────────────────
  const [postMenuOpen, setPostMenuOpen] = useState(false);
  const postMenuRef = useRef(null);

  // ── Expense modal state ───────────────────────────────────────────────────────
  const [expenseModal, setExpenseModal] = useState(false);

  // ── Driver Ledger modal state ─────────────────────────────────────────────────
  const [driverLedgerModal, setDriverLedgerModal] = useState(false);
  const [selectedDriver, setSelectedDriver] = useState('');
  const [driverEntryType, setDriverEntryType] = useState('advance');
  const [driverAmount, setDriverAmount] = useState('');
  const [driverDesc, setDriverDesc] = useState('');
  const [driverDate, setDriverDate] = useState(new Date().toISOString().split('T')[0]);

  const createDriverLedgerMutation = useCreateDriverLedgerEntry(selectedDriver);

  // ── Payment modal state ───────────────────────────────────────────────────────
  const [paymentModal, setPaymentModal] = useState(false);
  const [payType, setPayType] = useState('payment_received');
  const [payDate, setPayDate] = useState(nowLocal());
  const [payParty, setPayParty] = useState('');
  const [payCustomParty, setPayCustomParty] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState('bank_transfer');
  const [payRef, setPayRef] = useState('');
  const [payDesc, setPayDesc] = useState('');
  const [payNarration, setPayNarration] = useState('');

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    const amt = Number(payAmount);
    if (!amt || amt <= 0 || isNaN(amt)) {
      toast.error('Please enter a valid payment amount.');
      return;
    }

    const isReceived = payType === 'payment_received';
    const partyObj = customers.find(c => c._id === payParty);
    const partyName = partyObj ? partyObj.companyName : payCustomParty;

    const payload = {
      entryType: payType,
      debitAccount: isReceived ? (payMode === 'cash' ? 'Cash' : 'Bank') : (partyName || 'Vendor / Expense'),
      creditAccount: isReceived ? (partyName || 'Accounts Receivable') : (payMode === 'cash' ? 'Cash' : 'Bank'),
      debitAmt: isReceived ? 0 : amt,
      creditAmt: isReceived ? amt : 0,
      amount: amt,
      party: payParty || null,
      paymentMode: payMode,
      referenceNumber: payRef || '',
      description: payDesc || (isReceived ? `Payment received from ${partyName || 'Customer'}` : `Payment made to ${partyName || 'Vendor'}`),
      narration: payNarration || '',
      transactionDate: payDate ? new Date(payDate).toISOString() : new Date().toISOString(),
      referenceType: 'Payment',
    };

    try {
      await createEntryMutation.mutateAsync(payload);
      setPaymentModal(false);
      setPayAmount('');
      setPayDesc('');
      setPayRef('');
      setPayNarration('');
      setPayParty('');
      setPayCustomParty('');
      refetch();
    } catch (err) {
      console.error(err);
    }
  };

  // Close dropdown when clicking outside
  useEffect(() => {
    const handler = (e) => {
      if (postMenuRef.current && !postMenuRef.current.contains(e.target)) {
        setPostMenuOpen(false);
      }
    };
    if (postMenuOpen) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [postMenuOpen]);

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedIds(entries.map(ex => ex._id).filter(Boolean));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (id) => {
    if (!id) return;
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const isAllSelected = entries.length > 0 && selectedIds.length === entries.length;

  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return;
    try {
      if (deleteConfirm.type === 'single') {
        await deleteEntryMutation.mutateAsync(deleteConfirm.id);
        setSelectedIds(prev => prev.filter(x => x !== deleteConfirm.id));
      } else if (deleteConfirm.type === 'bulk') {
        await bulkDeleteEntriesMutation.mutateAsync(selectedIds);
        setSelectedIds([]);
      }
      setDeleteConfirm(null);
      await refetch();
    } catch {
      // Handled by toast
    }
  };

  const selectedCust = useMemo(() => customers.find(c => c._id === selectedCustomer), [customers, selectedCustomer]);

  const { openingBalance, closingBalance, entriesWithBalance } = useMemo(() => {
    // Filter out fuel / diesel and CCMS expenses (they should not be in general ledger)
    const validEntries = entries.filter((e) => {
      const debitAcc = String(e.debitAccount || '').toLowerCase();
      const pMode = String(e.paymentMode || '').toLowerCase();
      const desc = String(e.description || '').toLowerCase();
      if (pMode === 'ccms') return false;
      if (debitAcc.includes('fuel') || debitAcc.includes('diesel')) return false;
      if (desc.includes('fuel expense') || desc.includes('diesel expense')) return false;
      return true;
    });

    // Client-side vehicle number filter (applied before running balance so running balance accurately reflects displayed entries)
    const vehicleFiltered = vehicleNumberFilter
      ? validEntries.filter(e => {
          const veh = typeof e.linkedVehicle === 'object'
            ? (e.linkedVehicle?.registrationNumber || '')
            : (e.vehicleNumber || '');
          const desc = e.description || '';
          return veh.toLowerCase().includes(vehicleNumberFilter.toLowerCase()) ||
                 desc.toLowerCase().includes(vehicleNumberFilter.toLowerCase());
        })
      : validEntries;

    // Sort ascending (oldest first) with robust tiebreakers for consistent sequential calculation
    const ascending = [...vehicleFiltered].sort((a, b) => {
      const timeA = new Date(a.transactionDate || a.createdAt || 0).getTime();
      const timeB = new Date(b.transactionDate || b.createdAt || 0).getTime();
      if (timeA !== timeB) return timeA - timeB;
      const createdA = new Date(a.createdAt || 0).getTime();
      const createdB = new Date(b.createdAt || 0).getTime();
      if (createdA !== createdB) return createdA - createdB;
      return String(a.entryNumber || a._id || '').localeCompare(String(b.entryNumber || b._id || ''));
    });

    let running = 0;
    const withBalance = ascending.map((e) => {
      let debitAmt = 0;
      let creditAmt = 0;

      const pMode = String(e.paymentMode || '').toLowerCase();
      const creditAcc = String(e.creditAccount || '').toLowerCase();
      const isExpense = e.entryType === 'expense' || e.entryType === 'payment_made';
      const isCashExpense = isExpense && (pMode === 'cash' || creditAcc === 'cash' || e.isCashExpense);

      // 1. Explicit debitAmt / creditAmt stored
      if (typeof e.debitAmt === 'number' && typeof e.creditAmt === 'number' && (e.debitAmt > 0 || e.creditAmt > 0)) {
        debitAmt = Number(e.debitAmt) || 0;
        creditAmt = Number(e.creditAmt) || 0;
      }
      // 2. Receipts & Income -> Credit (incoming cash/bank funds to company)
      else if (e.entryType === 'payment_received' || e.entryType === 'income') {
        creditAmt = Number(e.amount) || Number(e.creditAmt) || 0;
        debitAmt = 0;
      }
      // 3. Payouts & Expenses -> Debit (outgoing cash/bank funds from company)
      else if (e.entryType === 'payment_made' || e.entryType === 'expense') {
        debitAmt = Number(e.amount) || Number(e.debitAmt) || 0;
        creditAmt = 0;
      }
      // 4. Fallback based on accounts
      else {
        if (e.debitAmt !== undefined) debitAmt = Number(e.debitAmt) || 0;
        if (e.creditAmt !== undefined) creditAmt = Number(e.creditAmt) || 0;
        if (!debitAmt && !creditAmt && e.amount) {
          if (e.creditAccount && !e.debitAccount) creditAmt = Number(e.amount) || 0;
          else debitAmt = Number(e.amount) || 0;
        }
      }

      // Cash expenses are for track record only - do NOT deduct from the balance
      if (isCashExpense) {
        debitAmt = 0;
      }

      // Exact 2-decimal rounded running balance calculation
      running = Math.round((running + creditAmt - debitAmt) * 100) / 100;
      return { ...e, debitAmt, creditAmt, closingBalance: running, isCashTrackRecord: isCashExpense };
    });

    // Reverse for newest-first display in the table
    const newestFirst = [...withBalance].reverse();

    return {
      openingBalance: 0,
      closingBalance: running,
      entriesWithBalance: newestFirst,
    };
  }, [entries, vehicleNumberFilter]);

  const PER_PAGE = 15;
  const totalPages = Math.ceil(entriesWithBalance.length / PER_PAGE) || 1;
  const paginatedLedger = useMemo(() => {
    return entriesWithBalance.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  }, [entriesWithBalance, page]);

  useEffect(() => {
    setPage(1);
  }, [search, entryType, selectedCustomer, dateFrom, dateTo, paymentModeFilter, vehicleNumberFilter]);

  // Journal form
  const { register, handleSubmit, reset, formState: { errors }, setError } = useForm({
    defaultValues: {
      transactionDate: nowLocal(),
      debitAccount: '',
      debitAmount: '',
      creditAccount: '',
      creditAmount: '',
      description: '',
      narration: '',
    }
  });

  const onJournalSubmit = async (data) => {
    const dAmt = Number(data.debitAmount)  || 0;
    const cAmt = Number(data.creditAmount) || 0;

    if (dAmt <= 0 && cAmt <= 0) {
      setError('debitAmount', { message: 'Please enter a Debit or Credit amount.' });
      return;
    }

    // Derive entryType based on what was filled
    let entryType = 'journal';
    if (dAmt > 0 && cAmt <= 0)  entryType = 'expense';
    if (dAmt <= 0 && cAmt > 0)  entryType = 'income';

    // amount = primary transaction amount
    const amount = dAmt > 0 ? dAmt : cAmt;

    try {
      await createEntryMutation.mutateAsync({
        entryType,
        debitAccount:  data.debitAccount?.trim()  || (dAmt > 0 ? 'General Debit' : '—'),
        creditAccount: data.creditAccount?.trim() || (cAmt > 0 ? 'General Credit' : '—'),
        // Store both amounts explicitly so the balance calc can use them
        debitAmt:  dAmt,
        creditAmt: cAmt,
        amount,
        description:     data.description,
        narration:       data.narration,
        transactionDate: new Date(data.transactionDate), // Full datetime from browser
        party:           selectedCustomer || null,
        referenceType:   'Manual',
      });
      setJournalModal(false);
      reset({ transactionDate: nowLocal(), debitAccount: '', debitAmount: '', creditAccount: '', creditAmount: '', description: '', narration: '' });
      refetch();
    } catch { /* handled by toast */ }
  };

  // ── Expense form (for Record Expense modal opened from Ledger) ───────────────
  const {
    register: regExp,
    handleSubmit: handleExpSubmit,
    reset: resetExp,
    watch: watchExp,
  } = useForm({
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
      gstRate: 18,
      gstAmount: 0,
      odometer: '',
      fuelLitres: '',
      kmTravelled: '',
    }
  });
  const isGstExp = watchExp('gstApplicable');
  const watchExpCategory = watchExp('category');
  const isExpFuelCategory = ['fuel', 'diesel'].includes(watchExpCategory);

  const onExpenseSubmit = async (data) => {
    try {
      const payload = {
        ...data,
        amount: Number(data.amount),
        gstRate: Number(data.gstRate || 0),
        gstAmount: Number(data.gstAmount || 0),
        expenseDate: data.expenseDate ? new Date(data.expenseDate).toISOString() : new Date().toISOString(),
      };
      // Include fuel mileage fields only when fuel/diesel + values provided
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
      await createExpenseMutation.mutateAsync(payload);
      setExpenseModal(false);
      resetExp({
        category: 'fuel',
        amount: '',
        description: '',
        expenseDate: nowLocal(),
        paymentMode: 'cash',
        linkedVehicle: '',
        vendor: '',
        notes: '',
        gstApplicable: false,
        gstRate: 18,
        gstAmount: 0,
        odometer: '',
        fuelLitres: '',
        kmTravelled: '',
      });
      refetch();
    } catch { /* handled by toast */ }
  };

  const handleCreateDriverLedger = async (e) => {
    e.preventDefault();
    if (!selectedDriver) { toast.error('Please select a driver.'); return; }
    if (!driverAmount || isNaN(driverAmount) || Number(driverAmount) <= 0) {
      toast.error('Please enter a valid positive amount.');
      return;
    }
    const safeDate = (driverDate && !isNaN(new Date(driverDate).getTime()))
      ? new Date(driverDate).toISOString()
      : new Date().toISOString();
    try {
      await createDriverLedgerMutation.mutateAsync({
        entryType: driverEntryType,
        amount: Number(driverAmount),
        description: driverDesc || `Manual ${driverEntryType.replace(/_/g, ' ')}`,
        transactionDate: safeDate,
      });
      setDriverLedgerModal(false);
      setSelectedDriver('');
      setDriverAmount('');
      setDriverDesc('');
      setDriverEntryType('advance');
      setDriverDate(new Date().toISOString().split('T')[0]);
      refetch();
    } catch (err) { console.error(err); }
  };

  const onEditSubmit = async (e) => {
    e.preventDefault();
    if (!editEntry) return;
    const form = e.target;
    const dAmt = Number(form.debitAmount.value)  || 0;
    const cAmt = Number(form.creditAmount.value) || 0;
    if (dAmt <= 0 && cAmt <= 0) { toast.error('Please enter a Debit or Credit amount.'); return; }
    let entryType = 'journal';
    if (dAmt > 0 && cAmt <= 0) entryType = 'expense';
    if (dAmt <= 0 && cAmt > 0) entryType = 'income';
    const amount = dAmt > 0 ? dAmt : cAmt;
    try {
      await updateEntryMutation.mutateAsync({
        id: editEntry._id,
        data: {
          entryType,
          debitAccount:  form.debitAccount.value?.trim()  || (dAmt > 0 ? 'General Debit' : '—'),
          creditAccount: form.creditAccount.value?.trim() || (cAmt > 0 ? 'General Credit' : '—'),
          debitAmt:  dAmt,
          creditAmt: cAmt,
          amount,
          description:     form.description.value,
          narration:       form.narration.value,
          transactionDate: new Date(form.transactionDate.value),
        },
      });
      setEditEntry(null);
      refetch();
    } catch { /* handled by toast */ }
  };

  const totalDebitSum = useMemo(() => entriesWithBalance.reduce((s, e) => s + (e.debitAmt || 0), 0), [entriesWithBalance]);
  const totalCreditSum = useMemo(() => entriesWithBalance.reduce((s, e) => s + (e.creditAmt || 0), 0), [entriesWithBalance]);

  const handleDownloadPDF = async () => {
    if (!entriesWithBalance || entriesWithBalance.length === 0) {
      toast.error('No ledger entries available to export.');
      return;
    }

    try {
      setDownloadingPDF(true);
      const element = pdfPrintRef.current;
      if (!element) {
        toast.error('PDF print container not ready');
        return;
      }

      const custLabel = selectedCust?.companyName ? `_${selectedCust.companyName.replace(/\\s+/g, '_')}` : '';
      const filename = `JB_Roadlines_Ledger_Entries${custLabel}_${new Date().toISOString().slice(0, 10)}.pdf`;

      const opt = {
        margin: [6, 6, 6, 6],
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, logging: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' },
        pagebreak: { mode: ['avoid-all', 'css', 'legacy'], avoid: ['tr'] },
      };

      await html2pdf().set(opt).from(element).save();
      toast.success('Ledger entries PDF downloaded successfully!');
    } catch (err) {
      console.error('PDF generation error:', err);
      toast.error('Failed to generate PDF: ' + (err.message || 'Unknown error'));
    } finally {
      setDownloadingPDF(false);
    }
  };

  const handleExportExcel = () => {
    const data = entriesWithBalance.map(e => ({
      Date: formatDate(e.transactionDate),
      Particular: e.description || '—',
      'Reference / Type': (e.entryType || '').replace(/_/g, ' '),
      'Debit (₹)': e.debitAmt || 0,
      'Credit (₹)': e.creditAmt || 0,
      'Closing Balance (₹)': e.closingBalance ?? 0,
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Ledger');
    XLSX.writeFile(wb, `Ledger_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success('Ledger exported to Excel');
  };

  const EntryTypeBadge = ({ type }) => {
    const map = {
      income:           'bg-green-100 text-green-700',
      expense:          'bg-red-100 text-red-700',
      payment_received: 'bg-blue-100 text-blue-700',
      payment_made:     'bg-orange-100 text-orange-700',
      journal:          'bg-purple-100 text-purple-700',
      adjustment:       'bg-slate-100 text-slate-600',
    };
    return (
      <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${map[type] || 'bg-slate-100 text-slate-600'}`}>
        {(type || '').replace(/_/g, ' ')}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {!isEmbedded && (
            <button onClick={() => navigate('/finance')} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition">
              <ArrowLeft size={18} />
            </button>
          )}
          <div>
            <h1 className="text-xl font-bold text-slate-800">General Ledger</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {selectedCust ? `Agency: ${selectedCust.companyName}` : 'All transactions'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={handleExportExcel} disabled={entries.length === 0}
            className="btn btn-secondary btn-sm flex items-center gap-1.5">
            <Download size={14} /> Export Excel
          </button>
          <button
            onClick={handleDownloadPDF}
            disabled={downloadingPDF || entriesWithBalance.length === 0}
            className="btn btn-secondary btn-sm flex items-center gap-1.5"
            title="Download PDF statement of filtered entries with total amount"
          >
            <FileText size={14} className="text-red-500" />
            {downloadingPDF ? 'Exporting PDF...' : 'Download PDF'}
          </button>
          {isAccountant && (
            <div className="relative" ref={postMenuRef}>
              <button
                onClick={() => setPostMenuOpen(v => !v)}
                className="btn btn-primary btn-sm flex items-center gap-1.5"
              >
                <Plus size={15} /> Post General Entry <ChevronDown size={14} />
              </button>
              {postMenuOpen && (
                <div className="absolute right-0 top-full mt-1.5 bg-white rounded-xl shadow-xl border border-slate-100 z-30 w-64 py-1 overflow-hidden">
                  <button
                    onClick={() => { setJournalModal(true); setPostMenuOpen(false); }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors text-left"
                  >
                    <div className="p-1.5 rounded-lg bg-purple-100 shrink-0">
                      <BookOpen size={13} className="text-purple-600" />
                    </div>
                    <div>
                      <p className="font-medium text-slate-800">General Ledger Entry</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">Post a journal / manual entry</p>
                    </div>
                  </button>
                  <button
                    onClick={() => {
                      setPayType('payment_received');
                      setPayDate(nowLocal());
                      setPaymentModal(true);
                      setPostMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors text-left"
                  >
                    <div className="p-1.5 rounded-lg bg-emerald-100 shrink-0">
                      <CreditCard size={13} className="text-emerald-600" />
                    </div>
                    <div>
                      <p className="font-medium text-slate-800">Record Payment</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">Receipt from customer or payout to vendor</p>
                    </div>
                  </button>
                  <button
                    onClick={() => { setExpenseModal(true); setPostMenuOpen(false); }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors text-left"
                  >
                    <div className="p-1.5 rounded-lg bg-red-100 shrink-0">
                      <Receipt size={13} className="text-red-600" />
                    </div>
                    <div>
                      <p className="font-medium text-slate-800">Record Expense</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">Add fuel, toll, maintenance &amp; more</p>
                    </div>
                  </button>
                  <button
                    onClick={() => { setDriverLedgerModal(true); setPostMenuOpen(false); }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors text-left"
                  >
                    <div className="p-1.5 rounded-lg bg-blue-100 shrink-0">
                      <Truck size={13} className="text-blue-600" />
                    </div>
                    <div>
                      <p className="font-medium text-slate-800">Driver Ledger</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">Record driver advance, payout &amp; more</p>
                    </div>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[280px]">
          {/* Agency Dropdown */}
          <div className="relative min-w-[180px]">
            <select value={selectedCustomer} onChange={e => setSelectedCustomer(e.target.value)}
              className="w-full pl-3 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition appearance-none bg-white">
              <option value="">All Agencies / Accounts</option>
              {customers.map(c => (
                <option key={c._id} value={c._id}>{c.companyName}</option>
              ))}
            </select>
            <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>
          <div className="flex items-center gap-1.5">
            <Calendar size={14} className="text-slate-400" />
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              className="px-2 py-2 text-xs border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand/20 outline-none" />
            <span className="text-xs text-slate-400">to</span>
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              className="px-2 py-2 text-xs border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand/20 outline-none" />
            {(dateFrom || dateTo) && (
              <button onClick={() => { setDateFrom(''); setDateTo(''); }} className="text-xs text-red-500 hover:underline">Clear</button>
            )}
          </div>
          <div className="relative flex-1 min-w-[140px] max-w-xs">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search entries..."
              className="w-full pl-8 pr-2 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none" />
            {search && <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"><X size={14} /></button>}
          </div>
          <select value={entryType} onChange={e => setEntryType(e.target.value)}
            className="px-2 py-2 text-xs border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand/20 outline-none">
            <option value="">All Types</option>
            <option value="income">Income</option>
            <option value="expense">Expense</option>
            <option value="payment_received">Payment Received</option>
            <option value="payment_made">Payment Made</option>
            <option value="journal">Journal</option>
          </select>
          <select value={paymentModeFilter} onChange={e => setPaymentModeFilter(e.target.value)}
            className="px-2 py-2 text-xs border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand/20 outline-none">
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
              className="w-full pl-8 pr-2 py-2 text-xs border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand/20 outline-none" />
            {vehicleNumberFilter && <button onClick={() => setVehicleNumberFilter('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"><X size={14} /></button>}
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

      {/* Balance Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="card bg-gradient-to-br from-blue-50 to-white border-blue-100">
          <p className="text-[10px] font-semibold text-blue-500 uppercase tracking-wider">Opening Balance</p>
          <h3 className="text-lg font-extrabold text-blue-700 mt-0.5">{formatCurrency(openingBalance)}</h3>
          <p className="text-[10px] text-slate-400 mt-0.5">Starting balance</p>
        </div>
        <div className="card bg-gradient-to-br from-green-50 to-white border-green-100">
          <p className="text-[10px] font-semibold text-green-600 uppercase tracking-wider">Total Credits (Receipts)</p>
          <h3 className="text-lg font-extrabold text-green-700 mt-0.5">
            {formatCurrency(totalCreditSum)}
          </h3>
          <p className="text-[10px] text-green-600/70 mt-0.5">Payments in &amp; income</p>
        </div>
        <div className="card bg-gradient-to-br from-red-50 to-white border-red-100">
          <p className="text-[10px] font-semibold text-red-500 uppercase tracking-wider">Total Debits (Payments)</p>
          <h3 className="text-lg font-extrabold text-red-600 mt-0.5">
            {formatCurrency(totalDebitSum)}
          </h3>
          <p className="text-[10px] text-red-500/70 mt-0.5">Expenses &amp; payouts</p>
        </div>
        <div className={`card bg-gradient-to-br ${closingBalance >= 0 ? 'from-emerald-50 border-emerald-100' : 'from-amber-50 border-amber-100'} to-white`}>
          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Closing Balance</p>
          <h3 className={`text-lg font-extrabold mt-0.5 ${closingBalance >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
            {formatCurrency(closingBalance)}
          </h3>
          <p className={`text-[10px] font-medium mt-0.5 ${closingBalance >= 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
            {closingBalance >= 0 ? 'Net Surplus' : 'Net Deficit'}
          </p>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="card p-0 overflow-hidden">
        {isLoading ? (
          <div className="p-8 space-y-3">{[...Array(8)].map((_, i) => <div key={i} className="h-8 bg-slate-100 rounded animate-pulse" />)}</div>
        ) : entriesWithBalance.length > 0 ? (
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
                      title="Select all ledger entries"
                    />
                  </th>
                )}
                <th className="px-3 py-2.5 text-left font-semibold text-slate-500 uppercase tracking-wide text-[10px]">Date & Time</th>
                <th className="px-3 py-2.5 text-left font-semibold text-slate-500 uppercase tracking-wide text-[10px]">Particular / Description</th>
                <th className="px-3 py-2.5 text-left font-semibold text-slate-500 uppercase tracking-wide text-[10px]">Reference</th>
                <th className="px-3 py-2.5 text-right font-semibold text-red-400 uppercase tracking-wide text-[10px]">Debit (₹)</th>
                <th className="px-3 py-2.5 text-right font-semibold text-green-500 uppercase tracking-wide text-[10px]">Credit (₹)</th>
                <th className="px-3 py-2.5 text-right font-semibold text-slate-600 uppercase tracking-wide text-[10px] bg-slate-100/60">Closing Balance</th>
                {isAccountant && (
                  <th className="px-3 py-2.5 text-center font-semibold text-slate-500 uppercase w-16">Actions</th>
                )}
              </tr></thead>
              <tbody className="divide-y divide-slate-50">
                {paginatedLedger.map((e, idx) => {
                  const isSelected = e._id ? selectedIds.includes(e._id) : false;
                  return (
                    <tr key={e._id || idx} className={`transition-colors ${isSelected ? 'bg-amber-50/40' : 'hover:bg-slate-50/50'}`}>
                      {isAccountant && (
                        <td className="px-3 py-2.5 text-center">
                          {e._id ? (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleSelectOne(e._id)}
                              className="rounded border-slate-300 text-brand focus:ring-brand/20 cursor-pointer"
                            />
                          ) : null}
                        </td>
                      )}
                      {/* Date */}
                      <td className="px-3 py-2.5 text-slate-500 whitespace-nowrap">
                        <span className="block">{formatDate(e.transactionDate)}</span>
                        <span className="block text-[10px] text-slate-400">{new Date(e.transactionDate).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}</span>
                      </td>

                      {/* Particular / Description */}
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-slate-700 max-w-[200px] truncate">{e.description || '—'}</p>
                        {e.narration && <p className="text-[10px] text-slate-400 mt-0.5">{e.narration}</p>}
                        {e.party && (
                          <p className="text-[10px] text-blue-500 flex items-center gap-0.5 mt-0.5">
                            <Building2 size={10} /> {typeof e.party === 'object' ? (e.party.companyName || e.party.name) : e.party}
                          </p>
                        )}
                      </td>

                      {/* Reference / Type */}
                      <td className="px-3 py-2.5"><EntryTypeBadge type={e.entryType} /></td>

                      {/* Debit */}
                      <td className="px-3 py-2.5 text-right font-semibold text-red-600">
                        {e.debitAmt > 0 ? formatCurrency(e.debitAmt) : (
                          (e.isCashTrackRecord || ((e.creditAmt || 0) === 0 && (e.amount || 0) > 0)) ? (
                            <span className="text-slate-400 font-normal italic" title={e.isCashTrackRecord ? "Cash expense track record — not deducted from balance" : "Reference entry — not included in balance"}>
                              {formatCurrency(e.amount)} <span className="text-[9px] not-italic bg-amber-50 text-amber-700 font-medium px-1 py-0.5 rounded ml-0.5 border border-amber-200">{e.isCashTrackRecord ? 'Cash (Track)' : 'Ref'}</span>
                            </span>
                          ) : <span className="text-slate-300">—</span>
                        )}
                      </td>

                      {/* Credit */}
                      <td className="px-3 py-2.5 text-right font-semibold text-green-600">
                        {e.creditAmt > 0 ? formatCurrency(e.creditAmt) : <span className="text-slate-300">—</span>}
                      </td>

                      {/* Closing Balance */}
                      <td className={`px-3 py-2.5 text-right font-bold bg-slate-50/60 border-l border-slate-100 ${
                        (e.closingBalance ?? 0) >= 0 ? 'text-slate-800' : 'text-red-600'
                      }`}>
                        <span className={`inline-flex items-center gap-0.5 ${
                          (e.closingBalance ?? 0) >= 0 ? 'text-slate-800' : 'text-red-600'
                        }`}>
                          {formatCurrency(e.closingBalance ?? 0)}
                        </span>
                      </td>

                      {/* Actions */}
                      {isAccountant && (
                        <td className="px-3 py-2.5 text-center">
                          {e._id ? (
                            <div className="flex items-center justify-center gap-1">
                              <button
                                onClick={() => setEditEntry(e)}
                                className="p-1.5 rounded text-slate-400 hover:text-brand hover:bg-blue-50 transition"
                                title="Edit ledger entry"
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                onClick={() => setDeleteConfirm({ type: 'single', id: e._id, description: e.description || 'Ledger Entry' })}
                                className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                                title="Delete ledger entry"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          ) : null}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-16 text-center">
            <BookOpen size={40} className="mx-auto text-slate-200 mb-3" />
            <p className="text-sm text-slate-400">No ledger entries found for the selected filters.</p>
          </div>
        )}
      </div>

      {entriesWithBalance.length > 0 && (
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalEntries={entriesWithBalance.length}
          onPageChange={setPage}
          entityLabel="ledger entry/entries"
        />
      )}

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
                ? `Are you sure you want to delete ledger entry "${deleteConfirm.description}"?`
                : `Are you sure you want to delete ${deleteConfirm.count} selected ledger entries?`}
            </p>
            <p className="text-xs text-slate-400">
              This action will permanently delete the ledger entry. No other data will be affected.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setDeleteConfirm(null)} className="btn btn-secondary btn-sm">Cancel</button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleteEntryMutation.isPending || bulkDeleteEntriesMutation.isPending}
                className="px-3 py-1.5 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors flex items-center gap-1.5"
              >
                <Trash2 size={14} />
                {deleteEntryMutation.isPending || bulkDeleteEntriesMutation.isPending ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Journal Entry Modal */}
      {journalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <form onSubmit={handleSubmit(onJournalSubmit)} className="bg-white rounded-xl shadow-xl w-full max-w-md">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-800 flex items-center gap-2">
                <BookOpen size={18} className="text-brand" /> Post Journal Entry
              </h3>
              <button type="button" onClick={() => { setJournalModal(false); reset(); }} className="p-1 rounded hover:bg-slate-100 text-slate-400"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-3">
              {/* Transaction Date & Time */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Transaction Date & Time *</label>
                <input type="datetime-local" {...register('transactionDate', { required: true })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
              </div>

              {/* Debit Amount & Credit Amount */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Debit Amount (Dr ₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    {...register('debitAmount')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Credit Amount (Cr ₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    {...register('creditAmount')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20"
                  />
                </div>
              </div>

              {/* Validation error */}
              {errors.debitAmount?.message && (
                <p className="text-xs text-red-500 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5">
                  ⚠ {errors.debitAmount.message}
                </p>
              )}

              {/* Description */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Description *</label>
                <input type="text" placeholder="Brief description" {...register('description', { required: true })}
                  className={`w-full px-3 py-2 text-sm border rounded-lg outline-none ${errors.description ? 'border-red-300' : 'border-slate-200 focus:ring-2 focus:ring-brand/20'}`} />
              </div>

              {/* Narration */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Narration</label>
                <textarea rows="2" placeholder="Detailed narration..." {...register('narration')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20 resize-none" />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
              <button type="button" onClick={() => { setJournalModal(false); reset(); }} className="btn btn-secondary btn-sm">Cancel</button>
              <button type="submit" disabled={createEntryMutation.isPending} className="btn btn-primary btn-sm">
                {createEntryMutation.isPending ? 'Posting...' : 'Post Entry'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Ledger Entry Modal */}
      {editEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <form onSubmit={onEditSubmit} className="bg-white rounded-xl shadow-xl w-full max-w-md">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-800 flex items-center gap-2">
                <Pencil size={16} className="text-brand" /> Edit Ledger Entry
              </h3>
              <button type="button" onClick={() => setEditEntry(null)} className="p-1 rounded hover:bg-slate-100 text-slate-400"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-3">
              {/* Transaction Date & Time */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Transaction Date & Time *</label>
                <input type="datetime-local" name="transactionDate" required
                  defaultValue={toDatetimeLocal(editEntry.transactionDate)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
              </div>

              {/* Debit & Credit Amount */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Debit Amount (Dr ₹)</label>
                  <input type="number" name="debitAmount" min="0" step="0.01" placeholder="0.00"
                    defaultValue={editEntry.debitAmt || ''}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Credit Amount (Cr ₹)</label>
                  <input type="number" name="creditAmount" min="0" step="0.01" placeholder="0.00"
                    defaultValue={editEntry.creditAmt || ''}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
                </div>
              </div>

              {/* Debit Account & Credit Account */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Debit Account</label>
                  <input type="text" name="debitAccount" placeholder="e.g. Cash"
                    defaultValue={editEntry.debitAccount !== '—' ? editEntry.debitAccount : ''}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Credit Account</label>
                  <input type="text" name="creditAccount" placeholder="e.g. Bank"
                    defaultValue={editEntry.creditAccount !== '—' ? editEntry.creditAccount : ''}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Description *</label>
                <input type="text" name="description" required placeholder="Brief description"
                  defaultValue={editEntry.description || ''}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
              </div>

              {/* Narration */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Narration</label>
                <textarea rows="2" name="narration" placeholder="Detailed narration..."
                  defaultValue={editEntry.narration || ''}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20 resize-none" />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
              <button type="button" onClick={() => setEditEntry(null)} className="btn btn-secondary btn-sm">Cancel</button>
              <button type="submit" disabled={updateEntryMutation.isPending} className="btn btn-primary btn-sm">
                {updateEntryMutation.isPending ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Record Expense Modal (opened from Ledger via Post General Entry) ── */}
      {expenseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <form onSubmit={handleExpSubmit(onExpenseSubmit)} className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 sticky top-0 bg-white rounded-t-xl">
              <h3 className="text-base font-semibold text-slate-800 flex items-center gap-2">
                <Receipt size={18} className="text-brand" /> Record Expense
              </h3>
              <button type="button" onClick={() => setExpenseModal(false)} className="p-1 rounded hover:bg-slate-100 text-slate-400"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Date &amp; Time *</label>
                  <input type="datetime-local" {...regExp('expenseDate', { required: true })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Category *</label>
                  <select {...regExp('category', { required: true })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20">
                    {EXPENSE_CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Amount (₹) *</label>
                  <input type="number" step="0.01" {...regExp('amount', { required: true, min: 1 })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Payment Mode</label>
                  <select {...regExp('paymentMode')}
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
                <select {...regExp('linkedVehicle')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20">
                  <option value="">— None —</option>
                  {vehicles.map(v => <option key={v._id} value={v._id}>{v.registrationNumber}</option>)}
                </select>
              </div>
              {/* Fuel Mileage fields — shown only for Fuel / Diesel category */}
              {isExpFuelCategory && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-amber-800">
                    <span>⛽ Fuel &amp; Odometer Mileage Log</span>
                    <span className="text-[10px] text-amber-600 font-normal">Auto-links to Fleet</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div>
                      <label className="block text-[11px] font-medium text-amber-800 mb-1">Odometer (km)</label>
                      <input type="number" step="1" min="0" placeholder="e.g. 145550"
                        {...regExp('odometer')}
                        className="w-full px-2.5 py-1.5 text-xs border border-amber-300 rounded-lg outline-none focus:ring-2 focus:ring-amber-400 bg-white font-mono" />
                      <p className="text-[9px] text-amber-600 mt-0.5">Dashboard meter</p>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-amber-800 mb-1">Fuel Litres</label>
                      <input type="number" step="0.1" min="0" placeholder="e.g. 70"
                        {...regExp('fuelLitres')}
                        className="w-full px-2.5 py-1.5 text-xs border border-amber-300 rounded-lg outline-none focus:ring-2 focus:ring-amber-400 bg-white font-mono" />
                      <p className="text-[9px] text-amber-600 mt-0.5">Diesel filled</p>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-amber-800 mb-1">KM (optional)</label>
                      <input type="number" step="1" min="0" placeholder="e.g. 350"
                        {...regExp('kmTravelled')}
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
                  <input type="text" placeholder="e.g. HP Petrol Pump" {...regExp('vendor')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Description</label>
                  <input type="text" placeholder="Brief description" {...regExp('description')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="gstExpLedger" {...regExp('gstApplicable')} className="w-4 h-4" />
                <label htmlFor="gstExpLedger" className="text-xs font-medium text-slate-600 cursor-pointer">GST Applicable?</label>
              </div>
              {isGstExp && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">GST Rate %</label>
                    <select {...regExp('gstRate')} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none">
                      <option value="18">18%</option><option value="12">12%</option><option value="5">5%</option><option value="28">28%</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">GST Amount</label>
                    <input type="number" disabled {...regExp('gstAmount')}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 outline-none" />
                  </div>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Notes</label>
                <textarea rows="2" placeholder="Internal notes..." {...regExp('notes')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20 resize-none" />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
              <button type="button" onClick={() => setExpenseModal(false)} className="btn btn-secondary btn-sm">Cancel</button>
              <button type="submit" disabled={createExpenseMutation.isPending} className="btn btn-primary btn-sm">
                {createExpenseMutation.isPending ? 'Saving...' : 'Save Expense'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Driver Ledger Modal (opened from Ledger via Post General Entry) ── */}
      {driverLedgerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-800 flex items-center gap-1.5">
                <Truck size={18} className="text-brand" /> Record Driver Transaction
              </h3>
              <button onClick={() => setDriverLedgerModal(false)} className="text-slate-400 hover:text-slate-600"><X size={18} /></button>
            </div>
            <form onSubmit={handleCreateDriverLedger} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-slate-600 font-medium mb-1">Driver *</label>
                <select value={selectedDriver} onChange={e => setSelectedDriver(e.target.value)}
                  className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm bg-white">
                  <option value="">— Select Driver —</option>
                  {drivers.map(d => (
                    <option key={d._id} value={d._id}>
                      {d.name}{d.employeeId ? ` (${d.employeeId})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Transaction Type</label>
                <select value={driverEntryType} onChange={e => setDriverEntryType(e.target.value)}
                  className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm bg-white">
                  <option value="advance">Driver Advance (Cash Advance)</option>
                  <option value="payout">Salary Payout / Payout</option>
                  <option value="loading_charges">Loading Advance / Charges</option>
                  <option value="unloading_charges">Unloading Charges / Expense</option>
                  <option value="kharchi">Trip Kharchi</option>
                  <option value="other_expense">Other Expense / Deductions</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Amount (₹) *</label>
                <input type="number" required placeholder="0.00" value={driverAmount} onChange={e => setDriverAmount(e.target.value)}
                  className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm" />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Date</label>
                <input type="date" value={driverDate} onChange={e => setDriverDate(e.target.value)}
                  className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm" />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Description / Remarks *</label>
                <textarea required placeholder="Reason for transaction" value={driverDesc} onChange={e => setDriverDesc(e.target.value)}
                  rows="2" className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm resize-none" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setDriverLedgerModal(false)} className="btn btn-secondary btn-sm">Cancel</button>
                <button type="submit" className="btn btn-primary btn-sm flex items-center gap-1.5" disabled={createDriverLedgerMutation.isPending}>
                  {createDriverLedgerMutation.isPending ? 'Recording...' : 'Record Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Record Payment Modal (Direct General Ledger Entry) ── */}
      {paymentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-800 flex items-center gap-2">
                <CreditCard size={18} className="text-brand" /> Record Payment Transaction
              </h3>
              <button onClick={() => setPaymentModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
            </div>
            <form onSubmit={handlePaymentSubmit} className="p-5 space-y-3.5 text-xs">
              {/* Payment Type Selection */}
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Transaction Type *</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPayType('payment_received')}
                    className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      payType === 'payment_received'
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-700 shadow-sm'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <ArrowDownLeft size={14} className={payType === 'payment_received' ? 'text-emerald-600' : 'text-slate-400'} />
                    Payment Received (Credit)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayType('payment_made')}
                    className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      payType === 'payment_made'
                        ? 'bg-red-50 border-red-500 text-red-700 shadow-sm'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <ArrowUpRight size={14} className={payType === 'payment_made' ? 'text-red-600' : 'text-slate-400'} />
                    Payment Made (Debit)
                  </button>
                </div>
              </div>

              {/* Date & Mode */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Date &amp; Time *</label>
                  <input
                    type="datetime-local"
                    value={payDate}
                    onChange={e => setPayDate(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Payment Mode *</label>
                  <select
                    value={payMode}
                    onChange={e => setPayMode(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20 bg-white"
                  >
                    <option value="bank_transfer">Bank Transfer / NEFT</option>
                    <option value="upi">UPI</option>
                    <option value="cheque">Cheque</option>
                    <option value="cash">Cash</option>
                  </select>
                </div>
              </div>

              {/* Amount */}
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Amount (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0.00"
                  value={payAmount}
                  onChange={e => setPayAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-semibold border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20 font-mono"
                />
              </div>

              {/* Customer / Party Selection */}
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Customer / Agency / Party</label>
                <select
                  value={payParty}
                  onChange={e => setPayParty(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20 bg-white mb-1.5"
                >
                  <option value="">— Select Registered Agency (or enter custom below) —</option>
                  {customers.map(c => (
                    <option key={c._id} value={c._id}>{c.companyName}</option>
                  ))}
                </select>
                {!payParty && (
                  <input
                    type="text"
                    placeholder="Or enter custom party name (e.g. IOCL Dumad)"
                    value={payCustomParty}
                    onChange={e => setPayCustomParty(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20"
                  />
                )}
              </div>

              {/* Reference Number */}
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Reference / Cheque / UTR No.</label>
                <input
                  type="text"
                  placeholder="e.g. UTR12345678 or Cheque #987654"
                  value={payRef}
                  onChange={e => setPayRef(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Particulars / Description</label>
                <input
                  type="text"
                  placeholder={payType === 'payment_received' ? 'e.g. Payment received towards freight' : 'e.g. Advance paid towards supplies'}
                  value={payDesc}
                  onChange={e => setPayDesc(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              {/* Narration */}
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Narration / Internal Notes</label>
                <textarea
                  rows="2"
                  placeholder="Additional transaction notes..."
                  value={payNarration}
                  onChange={e => setPayNarration(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20 resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPaymentModal(false)}
                  className="btn btn-secondary btn-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createEntryMutation.isPending}
                  className="btn btn-primary btn-sm flex items-center gap-1.5"
                >
                  <CheckCircle2 size={14} />
                  {createEntryMutation.isPending ? 'Recording…' : 'Record Payment Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Hidden Container for Ledger PDF Export */}
      <div style={{ position: 'absolute', left: '-9999px', top: '-9999px' }}>
        <div ref={pdfPrintRef} style={{ width: '1080px', padding: '24px', backgroundColor: '#ffffff', color: '#0f172a', fontFamily: 'Arial, sans-serif' }}>
          {/* Company Header */}
          <div style={{ borderBottom: '2px solid #0284c7', paddingBottom: '12px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 'bold', color: '#0f172a', letterSpacing: '0.5px' }}>J.B. ROADLINES</h1>
              <p style={{ margin: '3px 0 0 0', fontSize: '11px', color: '#64748b' }}>Transport Contractors & Fleet Operations Management</p>
            </div>
            <div style={{ textAlign: 'right' }}>
              <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 'bold', color: '#0284c7' }}>GENERAL LEDGER STATEMENT</h2>
              <p style={{ margin: '3px 0 0 0', fontSize: '11px', fontWeight: '600', color: '#334155' }}>
                Account: {selectedCust ? selectedCust.companyName : 'All Transactions'}
              </p>
              <p style={{ margin: '2px 0 0 0', fontSize: '10px', color: '#94a3b8' }}>
                Generated: {formatDateTime(new Date())}
              </p>
            </div>
          </div>

          {/* Applied Filters Strip */}
          <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '10px 14px', marginBottom: '16px' }}>
            <div style={{ fontSize: '10px', fontWeight: 'bold', color: '#475569', textTransform: 'uppercase', marginBottom: '6px' }}>
              Active Filters
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', fontSize: '10px', color: '#334155' }}>
              <div><strong style={{ color: '#64748b' }}>Date Range:</strong> {dateFrom || dateTo ? `${dateFrom || 'Start'} to ${dateTo || 'End'}` : 'All Dates'}</div>
              <div><strong style={{ color: '#64748b' }}>Agency / Account:</strong> {selectedCust ? selectedCust.companyName : 'All Accounts'}</div>
              <div><strong style={{ color: '#64748b' }}>Entry Type:</strong> {entryType ? entryType.replace(/_/g, ' ') : 'All Types'}</div>
              <div><strong style={{ color: '#64748b' }}>Payment Mode:</strong> {paymentModeFilter ? paymentModeFilter.toUpperCase().replace(/_/g, ' ') : 'All Modes'}</div>
              <div><strong style={{ color: '#64748b' }}>Vehicle No:</strong> {vehicleNumberFilter || 'All Vehicles'}</div>
              {search && <div><strong style={{ color: '#64748b' }}>Search:</strong> {search}</div>}
            </div>
          </div>

          {/* Totals & Summary Strip */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '10px', marginBottom: '16px' }}>
            <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', backgroundColor: '#f8fafc' }}>
              <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#64748b', textTransform: 'uppercase' }}>Total Entries</div>
              <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#0f172a', marginTop: '2px' }}>{entriesWithBalance.length}</div>
            </div>
            <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', backgroundColor: '#eff6ff' }}>
              <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#1e40af', textTransform: 'uppercase' }}>Opening Balance</div>
              <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#1d4ed8', marginTop: '2px' }}>{formatCurrency(openingBalance)}</div>
            </div>
            <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', backgroundColor: '#fef2f2' }}>
              <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#991b1b', textTransform: 'uppercase' }}>Total Debits</div>
              <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#dc2626', marginTop: '2px' }}>{formatCurrency(totalDebitSum)}</div>
            </div>
            <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', backgroundColor: '#f0fdf4' }}>
              <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#166534', textTransform: 'uppercase' }}>Total Credits</div>
              <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#16a34a', marginTop: '2px' }}>{formatCurrency(totalCreditSum)}</div>
            </div>
            <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', backgroundColor: closingBalance >= 0 ? '#f0fdf4' : '#fef2f2' }}>
              <div style={{ fontSize: '9px', fontWeight: 'bold', color: closingBalance >= 0 ? '#166534' : '#991b1b', textTransform: 'uppercase' }}>Closing Balance</div>
              <div style={{ fontSize: '14px', fontWeight: 'bold', color: closingBalance >= 0 ? '#15803d' : '#b91c1c', marginTop: '2px' }}>{formatCurrency(closingBalance)}</div>
            </div>
          </div>

          {/* Table */}
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9px', textAlign: 'left' }}>
            <thead>
              <tr style={{ backgroundColor: '#0f172a', color: '#ffffff' }}>
                <th style={{ padding: '6px 6px', textAlign: 'center', border: '1px solid #334155', width: '30px' }}>#</th>
                <th style={{ padding: '6px 8px', border: '1px solid #334155', width: '85px' }}>Date</th>
                <th style={{ padding: '6px 8px', border: '1px solid #334155' }}>Particular / Description</th>
                <th style={{ padding: '6px 6px', textAlign: 'center', border: '1px solid #334155', width: '80px' }}>Type</th>
                <th style={{ padding: '6px 6px', textAlign: 'center', border: '1px solid #334155', width: '85px' }}>Vehicle No</th>
                <th style={{ padding: '6px 6px', textAlign: 'center', border: '1px solid #334155', width: '75px' }}>Mode</th>
                <th style={{ padding: '6px 8px', textAlign: 'right', border: '1px solid #334155', width: '90px' }}>Debit (₹)</th>
                <th style={{ padding: '6px 8px', textAlign: 'right', border: '1px solid #334155', width: '90px' }}>Credit (₹)</th>
                <th style={{ padding: '6px 8px', textAlign: 'right', border: '1px solid #334155', width: '95px' }}>Balance (₹)</th>
              </tr>
            </thead>
            <tbody>
              {entriesWithBalance.map((e, idx) => {
                const veh = typeof e.linkedVehicle === 'object'
                  ? (e.linkedVehicle?.registrationNumber || '')
                  : (e.vehicleNumber || '');
                const mode = e.paymentMode || e.mode || '';
                return (
                  <tr key={e._id || idx} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '5px 6px', textAlign: 'center', border: '1px solid #e2e8f0', color: '#64748b' }}>{idx + 1}</td>
                    <td style={{ padding: '5px 8px', border: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>{formatDate(e.transactionDate)}</td>
                    <td style={{ padding: '5px 8px', border: '1px solid #e2e8f0' }}>
                      <div style={{ fontWeight: '600', color: '#1e293b' }}>{e.description || '—'}</div>
                      {e.narration && <div style={{ fontSize: '8px', color: '#64748b' }}>{e.narration}</div>}
                    </td>
                    <td style={{ padding: '5px 6px', textAlign: 'center', border: '1px solid #e2e8f0', textTransform: 'capitalize' }}>
                      {(e.entryType || '').replace(/_/g, ' ')}
                    </td>
                    <td style={{ padding: '5px 6px', textAlign: 'center', border: '1px solid #e2e8f0', fontFamily: 'monospace' }}>
                      {veh || '—'}
                    </td>
                    <td style={{ padding: '5px 6px', textAlign: 'center', border: '1px solid #e2e8f0', textTransform: 'uppercase' }}>
                      {mode ? mode.replace(/_/g, ' ') : '—'}
                    </td>
                    <td style={{ padding: '5px 8px', textAlign: 'right', border: '1px solid #e2e8f0', color: e.debitAmt > 0 ? '#dc2626' : '#94a3b8', fontWeight: e.debitAmt > 0 ? 'bold' : 'normal' }}>
                      {e.debitAmt > 0 ? formatCurrency(e.debitAmt) : (e.isCashTrackRecord ? `${formatCurrency(e.amount)} (Track)` : '—')}
                    </td>
                    <td style={{ padding: '5px 8px', textAlign: 'right', border: '1px solid #e2e8f0', color: e.creditAmt > 0 ? '#16a34a' : '#94a3b8', fontWeight: e.creditAmt > 0 ? 'bold' : 'normal' }}>
                      {e.creditAmt > 0 ? formatCurrency(e.creditAmt) : '—'}
                    </td>
                    <td style={{ padding: '5px 8px', textAlign: 'right', border: '1px solid #e2e8f0', fontWeight: 'bold', color: (e.closingBalance ?? 0) >= 0 ? '#0f172a' : '#dc2626' }}>
                      {formatCurrency(e.closingBalance ?? 0)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={{ backgroundColor: '#f1f5f9', fontWeight: 'bold', borderTop: '2px solid #334155' }}>
                <td colSpan="6" style={{ padding: '7px 8px', textAlign: 'right', border: '1px solid #cbd5e1', fontSize: '10px' }}>
                  TOTAL AMOUNT (FOR {entriesWithBalance.length} ENTRIES):
                </td>
                <td style={{ padding: '7px 8px', textAlign: 'right', border: '1px solid #cbd5e1', color: '#dc2626', fontSize: '10px' }}>
                  {formatCurrency(totalDebitSum)}
                </td>
                <td style={{ padding: '7px 8px', textAlign: 'right', border: '1px solid #cbd5e1', color: '#16a34a', fontSize: '10px' }}>
                  {formatCurrency(totalCreditSum)}
                </td>
                <td style={{ padding: '7px 8px', textAlign: 'right', border: '1px solid #cbd5e1', color: closingBalance >= 0 ? '#0f172a' : '#dc2626', fontSize: '10px' }}>
                  {formatCurrency(closingBalance)}
                </td>
              </tr>
            </tfoot>
          </table>

          {/* Footer */}
          <div style={{ marginTop: '16px', paddingTop: '8px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', fontSize: '8px', color: '#94a3b8' }}>
            <span>JB Roadlines ERP • Confidential Financial Statement</span>
            <span>Page 1 • Filtered Ledger View</span>
          </div>
        </div>
      </div>

    </div>
  );
}
