import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Pagination from '@components/shared/Pagination';
import {
  useCustomer, useUpdateCustomer, useDeleteCustomer,
  useCustomerTrips, useCustomerInvoices, useCustomerLedger, useCustomerOutstanding,
} from '@hooks/useData';
import { useAuth } from '@hooks/useAuth';
import { useForm } from 'react-hook-form';
import { formatCurrency, formatDate, formatStatus, getStatusBadgeClass } from '@utils';
import {
  ArrowLeft, Save, Building2, Phone, Mail, MapPin, Hash, CreditCard,
  FileText, Truck, IndianRupee, BookOpen, FileSpreadsheet, Download,
  AlertTriangle, Trash2, Eye, Calendar, Clock, TrendingUp, X,
  User, RefreshCw,
} from 'lucide-react';
import ConfirmModal from '@components/shared/ConfirmModal';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';

const TABS = [
  { key: 'profile', label: 'Profile', icon: Building2 },
  { key: 'trips', label: 'Trip History', icon: Truck },
  { key: 'invoices', label: 'Invoices', icon: FileText },
  { key: 'ledger', label: 'Ledger', icon: BookOpen },
  { key: 'statement', label: 'Statement', icon: FileSpreadsheet },
];

export default function CustomerDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [activeTab, setActiveTab] = useState('profile');
  const [showDelete, setShowDelete] = useState(false);

  // Trip tab filters
  const [tripStatus, setTripStatus] = useState('');
  const [tripPage, setTripPage] = useState(1);

  // Invoice tab filters
  const [invStatus, setInvStatus] = useState('');
  const [invPage, setInvPage] = useState(1);

  // Ledger tab
  const [ledgerDateFrom, setLedgerDateFrom] = useState('');
  const [ledgerDateTo, setLedgerDateTo] = useState('');
  const [ledgerPage, setLedgerPage] = useState(1);

  // Statement
  const [stmtDateFrom, setStmtDateFrom] = useState('');
  const [stmtDateTo, setStmtDateTo] = useState('');

  const { data: customer, isLoading, isError, refetch } = useCustomer(id);
  const updateMutation = useUpdateCustomer(id);
  const deleteMutation = useDeleteCustomer();
  const { data: outstandingData } = useCustomerOutstanding(id);
  const { data: tripsData } = useCustomerTrips(
    id,
    { status: tripStatus || undefined },
    { enabled: !!id && activeTab === 'trips' }
  );
  const { data: invoicesData } = useCustomerInvoices(
    id,
    { status: invStatus || undefined },
    { enabled: !!id && (activeTab === 'invoices' || activeTab === 'statement') }
  );
  const { data: ledgerData } = useCustomerLedger(
    id,
    {
      dateFrom: ledgerDateFrom || undefined,
      dateTo: ledgerDateTo || undefined,
    },
    { enabled: !!id && activeTab === 'ledger' }
  );

  const isAdmin = ['admin', 'superadmin', 'manager'].includes(user?.role);
  const isAdminOrManager = ['admin', 'superadmin', 'manager'].includes(user?.role);

  const {
    register, handleSubmit, reset, formState: { errors },
  } = useForm();

  useEffect(() => {
    if (customer) {
      reset({
        companyName: customer.companyName,
        contactPerson: customer.contactPerson || '',
        phone: customer.phone,
        email: customer.email || '',
        gstin: customer.gstin || '',
        billingAddress: {
          street: customer.billingAddress?.street || '',
          city: customer.billingAddress?.city || '',
          state: customer.billingAddress?.state || '',
          pincode: customer.billingAddress?.pincode || '',
        },
        category: customer.category,
        creditLimit: customer.creditLimit || 0,
        paymentTerms: customer.paymentTerms || 30,
      });
    }
  }, [customer, reset]);

  const ledgerEntries = ledgerData?.data || [];
  const { entriesWithBalance, closingBalance } = useMemo(() => {
    let running = 0;
    const withBal = ledgerEntries.map((e) => {
      if (['income', 'payment_received'].includes(e.entryType)) running += (e.amount || 0);
      else running -= (e.amount || 0);
      return { ...e, runningBalance: running };
    });
    return { entriesWithBalance: withBal, closingBalance: running };
  }, [ledgerEntries]);

  if (isLoading) return (
    <div className="flex items-center justify-center py-20">
      <div className="loader-spinner" />
    </div>
  );

  if (isError || !customer) return (
    <div className="card py-16 text-center">
      <AlertTriangle size={48} className="mx-auto text-red-400 mb-4" />
      <h3 className="text-lg font-semibold text-slate-600 mb-1">Customer Not Found</h3>
      <p className="text-sm text-slate-400 mb-4">The requested customer does not exist.</p>
      <button onClick={() => navigate('/customers')} className="btn btn-secondary btn-sm">
        Back to CRM List
      </button>
    </div>
  );

  const onSubmit = async (data) => {
    if (!isAdminOrManager) { toast.error('Unauthorized'); return; }
    const payload = {
      ...data,
      gstin: data.gstin ? data.gstin.toUpperCase().trim() : undefined,
      creditLimit: Number(data.creditLimit),
      paymentTerms: Number(data.paymentTerms),
    };
    try {
      await updateMutation.mutateAsync(payload);
      refetch();
    } catch (err) { console.error(err); }
  };

  const handleDelete = async () => {
    try {
      await deleteMutation.mutateAsync(customer._id);
      navigate('/customers');
    } catch (err) { console.error(err); }
    setShowDelete(false);
  };

  const outstanding = outstandingData || { totalOutstanding: customer.outstandingBalance || 0 };
  const trips = tripsData?.data || [];
  const invoices = invoicesData?.data || [];

  const PER_PAGE = 15;

  const totalTripPages = Math.ceil(trips.length / PER_PAGE) || 1;
  const paginatedTrips = useMemo(() => trips.slice((tripPage - 1) * PER_PAGE, tripPage * PER_PAGE), [trips, tripPage]);

  const totalInvPages = Math.ceil(invoices.length / PER_PAGE) || 1;
  const paginatedInvoices = useMemo(() => invoices.slice((invPage - 1) * PER_PAGE, invPage * PER_PAGE), [invoices, invPage]);

  const totalLedgerPages = Math.ceil(entriesWithBalance.length / PER_PAGE) || 1;
  const paginatedLedger = useMemo(() => entriesWithBalance.slice((ledgerPage - 1) * PER_PAGE, ledgerPage * PER_PAGE), [entriesWithBalance, ledgerPage]);

  useEffect(() => { setTripPage(1); }, [tripStatus]);
  useEffect(() => { setInvPage(1); }, [invStatus]);
  useEffect(() => { setLedgerPage(1); }, [ledgerDateFrom, ledgerDateTo]);

  const handleExportLedger = () => {
    const data = entriesWithBalance.map(e => ({
      Date: formatDate(e.transactionDate),
      Description: e.description || '',
      Type: formatStatus(e.entryType),
      'Debit (₹)': ['expense', 'payment_made'].includes(e.entryType) ? e.amount : 0,
      'Credit (₹)': ['income', 'payment_received'].includes(e.entryType) ? e.amount : 0,
      'Balance (₹)': e.runningBalance,
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Ledger');
    XLSX.writeFile(wb, `${customer.companyName}_Ledger.xlsx`);
    toast.success('Ledger exported.');
  };

  const handleGenerateStatement = () => {
    if (!stmtDateFrom || !stmtDateTo) {
      toast.error('Please select both date range dates.');
      return;
    }
    // Filter invoices in date range
    const stmtInvs = invoices.filter(inv => {
      const d = new Date(inv.invoiceDate);
      return (!stmtDateFrom || d >= new Date(stmtDateFrom)) && (!stmtDateTo || d <= new Date(stmtDateTo));
    });
    const data = stmtInvs.map(inv => ({
      'Invoice #': inv.invoiceNumber,
      'Date': formatDate(inv.invoiceDate),
      'Due Date': formatDate(inv.dueDate),
      'Total (₹)': inv.grandTotal,
      'Paid (₹)': inv.amountPaid || 0,
      'Balance (₹)': inv.balanceDue,
      'Status': formatStatus(inv.status),
    }));
    if (data.length === 0) { toast.error('No invoices in selected range.'); return; }
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Statement');
    XLSX.writeFile(wb, `${customer.companyName}_Statement_${stmtDateFrom}_to_${stmtDateTo}.xlsx`);
    toast.success('Statement downloaded.');
  };

  const StatCard = ({ label, value, icon: Icon, color }) => (
    <div className="card p-3 flex items-center gap-3">
      <div className={`p-2 rounded-lg ${color}`}><Icon size={16} /></div>
      <div><p className="text-[11px] text-slate-400">{label}</p>
        <p className="text-sm font-bold text-slate-800">{value}</p>
      </div>
    </div>
  );

  const TabBtn = ({ tab }) => {
    const Icon = tab.icon;
    return (
      <button onClick={() => setActiveTab(tab.key)}
        className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold rounded-t-lg transition-colors
          ${activeTab === tab.key
            ? 'bg-white text-brand border-b-2 border-brand'
            : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'}`}>
        <Icon size={15} />
        <span className="hidden sm:inline">{tab.label}</span>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/customers')} className="btn btn-secondary btn-sm">
            <ArrowLeft size={15} />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-800">{customer.companyName}</h1>
              <span className="badge text-[10px] badge-info">{customer.customerId}</span>
            </div>
            <p className="text-xs text-slate-400">{customer.contactPerson || 'No contact'} — {customer.phone}</p>
          </div>
        </div>
        {isAdmin && (
          <button onClick={() => setShowDelete(true)} className="btn btn-danger btn-sm flex items-center gap-1.5">
            <Trash2 size={15} /> Deactivate
          </button>
        )}
      </div>

      {/* Outstanding Balance Banner */}
      <div className={`rounded-xl p-4 flex items-center justify-between gap-4
        ${outstanding.totalOutstanding > 0 ? 'bg-red-500/10 border border-red-500/20' : 'bg-emerald-500/10 border border-emerald-500/20'}`}>
        <div className="flex items-center gap-3">
          <IndianRupee size={20} className={outstanding.totalOutstanding > 0 ? 'text-red-400' : 'text-emerald-400'} />
          <div>
            <p className="text-sm font-semibold text-slate-300">
              Outstanding Balance: <span className={outstanding.totalOutstanding > 0 ? 'text-red-400' : 'text-emerald-400'}>
                {formatCurrency(outstanding.totalOutstanding)}
              </span>
            </p>
            <p className="text-xs text-slate-400">
              Credit Limit: {formatCurrency(customer.creditLimit)} | Terms: {customer.paymentTerms || 30} days
            </p>
          </div>
        </div>
        {outstanding.overdueAmount > 0 && (
          <span className="badge badge-danger text-xs shrink-0">
            {outstanding.overdueCount} overdue ({formatCurrency(outstanding.overdueAmount)})
          </span>
        )}
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Total Business" value={formatCurrency(customer.totalBusiness)} icon={TrendingUp} color="text-blue-400 bg-blue-500/10" />
        <StatCard label="Total Trips" value={tripsData ? trips.length : '—'} icon={Truck} color="text-emerald-400 bg-emerald-500/10" />
        <StatCard label="Open Invoices" value={invoicesData ? invoices.filter(i => i.status !== 'paid').length : '—'} icon={FileText} color="text-amber-400 bg-amber-500/10" />
        <StatCard label="Credit Used" value={`${customer.creditLimit ? Math.round((outstanding.totalOutstanding / customer.creditLimit) * 100) : 0}%`} icon={CreditCard} color="text-purple-400 bg-purple-500/10" />
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 overflow-x-auto">
        {TABS.map(tab => <TabBtn key={tab.key} tab={tab} />)}
      </div>

      {/* Tab Content */}
      <div>
        {/* ── Profile Tab ── */}
        {activeTab === 'profile' && (
          <form onSubmit={handleSubmit(onSubmit)} className="card">
            <h3 className="text-sm font-semibold text-slate-700 mb-4 flex items-center gap-2">
              <Building2 size={16} className="text-brand" /> Company Profile
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="form-group mb-0">
                <label className="form-label">Company Name *</label>
                <input className="form-input text-sm" disabled={true} {...register('companyName', { required: true })} />
              </div>
              <div className="form-group mb-0">
                <label className="form-label">Contact Person</label>
                <input className="form-input text-sm" disabled={true} {...register('contactPerson')} />
              </div>
              <div className="form-group mb-0">
                <label className="form-label">Phone *</label>
                <input className="form-input text-sm" disabled={true} {...register('phone', { required: true })} />
              </div>
              <div className="form-group mb-0">
                <label className="form-label">Email</label>
                <input className="form-input text-sm" disabled={true} type="email" {...register('email')} />
              </div>
              <div className="form-group mb-0">
                <label className="form-label">GSTIN</label>
                <input className="form-input text-sm uppercase" disabled={true} {...register('gstin')} />
              </div>
              <div className="form-group mb-0">
                <label className="form-label">Category</label>
                <select className="form-select text-sm" disabled={true} {...register('category')}>
                  <option value="new">New</option>
                  <option value="regular">Regular</option>
                  <option value="premium">Premium</option>
                  <option value="occasional">Occasional</option>
                  <option value="blacklisted">Blacklisted</option>
                </select>
              </div>
            </div>

            <h3 className="text-sm font-semibold text-slate-700 mb-4 mt-5 flex items-center gap-2">
              <MapPin size={16} className="text-brand" /> Billing Address
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="form-group mb-0 md:col-span-2">
                <label className="form-label">Street</label>
                <input className="form-input text-sm" disabled={true} {...register('billingAddress.street')} />
              </div>
              <div className="form-group mb-0">
                <label className="form-label">City</label>
                <input className="form-input text-sm" disabled={true} {...register('billingAddress.city')} />
              </div>
              <div className="form-group mb-0">
                <label className="form-label">State</label>
                <input className="form-input text-sm" disabled={true} {...register('billingAddress.state')} />
              </div>
              <div className="form-group mb-0">
                <label className="form-label">Pincode</label>
                <input className="form-input text-sm" disabled={true} {...register('billingAddress.pincode')} />
              </div>
            </div>

            <h3 className="text-sm font-semibold text-slate-700 mb-4 mt-5 flex items-center gap-2">
              <CreditCard size={16} className="text-brand" /> Credit & Terms
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="form-group mb-0">
                <label className="form-label">Credit Limit (₹)</label>
                <input className="form-input text-sm" disabled={true} type="number" {...register('creditLimit')} />
              </div>
              <div className="form-group mb-0">
                <label className="form-label">Payment Terms (days)</label>
                <input className="form-input text-sm" disabled={true} type="number" {...register('paymentTerms')} />
              </div>
            </div>
          </form>
        )}

        {/* ── Trip History Tab ── */}
        {activeTab === 'trips' && (
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <select value={tripStatus} onChange={e => setTripStatus(e.target.value)}
                className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 bg-white text-slate-600">
                <option value="">All Statuses</option>
                <option value="completed">Completed</option>
                <option value="in_transit">In Transit</option>
                <option value="loading">Loading</option>
                <option value="scheduled">Scheduled</option>
              </select>
            </div>
            {trips.length === 0 ? (
              <div className="card py-12 text-center">
                <Truck size={36} className="mx-auto text-slate-300 mb-3" />
                <p className="text-sm text-slate-500">No trips found for this customer.</p>
              </div>
            ) : (
              <div className="card p-0 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="table w-full text-sm">
                    <thead>
                      <tr>
                        <th>Trip #</th>
                        <th>Route</th>
                        <th>Vehicle</th>
                        <th>Driver</th>
                        <th>Freight</th>
                        <th>Date</th>
                        <th>Status</th>
                        <th className="text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedTrips.map(t => (
                        <tr key={t._id} className="hover:bg-slate-50/50">
                          <td className="font-mono text-sm font-bold text-brand">{t.tripNumber?.split('-').pop() || t.tripNumber || '—'}</td>
                          <td className="text-xs">{t.origin?.city || '—'} → {t.destination?.city || '—'}</td>
                          <td className="font-mono text-xs">{t.vehicle?.registrationNumber || '—'}</td>
                          <td className="text-xs">{t.driver?.name || '—'}</td>
                          <td className="text-sm font-semibold">{formatCurrency(t.freight?.amount)}</td>
                          <td className="text-xs text-slate-500">{formatDate(t.scheduledDeparture)}</td>
                          <td><span className={`badge text-[10px] ${getStatusBadgeClass(t.status)}`}>{formatStatus(t.status)}</span></td>
                          <td className="text-right">
                            <button
                              type="button"
                              onClick={() => navigate(`/trips/${t._id}`)}
                              className="p-1.5 rounded hover:bg-brand/10 text-brand transition"
                              title="View trip"
                            >
                              <Eye size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {trips.length > 0 && (
                <Pagination
                  currentPage={tripPage}
                  totalPages={totalTripPages}
                  totalEntries={trips.length}
                  onPageChange={setTripPage}
                  entityLabel="trip(s)"
                />
              )}
            )}
          </div>
        )}

        {/* ── Invoices Tab ── */}
        {activeTab === 'invoices' && (
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-3">
              {['', 'draft', 'sent', 'paid', 'overdue'].map(s => (
                <button key={s} onClick={() => setInvStatus(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition
                    ${invStatus === s ? 'bg-brand text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                  {s || 'All'}
                </button>
              ))}
            </div>
            {invoices.length === 0 ? (
              <div className="card py-12 text-center">
                <FileText size={36} className="mx-auto text-slate-300 mb-3" />
                <p className="text-sm text-slate-500">No invoices found for this customer.</p>
              </div>
            ) : (
              <div className="card p-0 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="table w-full text-sm">
                    <thead>
                      <tr>
                        <th>Invoice #</th>
                        <th>Date</th>
                        <th>Due Date</th>
                        <th>Total</th>
                        <th>Paid</th>
                        <th>Balance</th>
                        <th>Status</th>
                        <th className="text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedInvoices.map(inv => (
                        <tr key={inv._id} className="hover:bg-slate-50/50">
                          <td className="font-mono text-sm font-bold text-brand">{inv.invoiceNumber}</td>
                          <td className="text-xs text-slate-500">{formatDate(inv.invoiceDate)}</td>
                          <td className="text-xs text-slate-500">{formatDate(inv.dueDate)}</td>
                          <td className="text-sm font-semibold">{formatCurrency(inv.grandTotal)}</td>
                          <td className="text-sm">{formatCurrency(inv.amountPaid)}</td>
                          <td className={`text-sm font-bold ${inv.balanceDue > 0 ? 'text-red-500' : 'text-emerald-500'}`}>
                            {formatCurrency(inv.balanceDue)}
                          </td>
                          <td><span className={`badge text-[10px] ${getStatusBadgeClass(inv.status)}`}>{formatStatus(inv.status)}</span></td>
                          <td className="text-right">
                            <button
                              type="button"
                              onClick={() => navigate(`/invoices/${inv._id}`)}
                              className="p-1.5 rounded hover:bg-brand/10 text-brand transition"
                              title="View invoice"
                            >
                              <Eye size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {invoices.length > 0 && (
                <Pagination
                  currentPage={invPage}
                  totalPages={totalInvPages}
                  totalEntries={invoices.length}
                  onPageChange={setInvPage}
                  entityLabel="invoice(s)"
                />
              )}
            )}
          </div>
        )}

        {/* ── Ledger Tab ── */}
        {activeTab === 'ledger' && (
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <Calendar size={14} className="text-slate-400" />
              <input type="date" value={ledgerDateFrom} onChange={e => setLedgerDateFrom(e.target.value)}
                className="text-xs border border-slate-200 rounded px-2 py-1.5" />
              <span className="text-slate-400 text-xs">to</span>
              <input type="date" value={ledgerDateTo} onChange={e => setLedgerDateTo(e.target.value)}
                className="text-xs border border-slate-200 rounded px-2 py-1.5" />
              {(ledgerDateFrom || ledgerDateTo) && (
                <button onClick={() => { setLedgerDateFrom(''); setLedgerDateTo(''); }}
                  className="text-xs text-red-500 hover:underline">Clear</button>
              )}
              <div className="flex-1" />
              <button onClick={handleExportLedger} disabled={entriesWithBalance.length === 0}
                className="btn btn-secondary btn-sm flex items-center gap-1.5 text-xs">
                <Download size={14} /> Export Excel
              </button>
            </div>

            {/* Summary */}
            <div className="grid grid-cols-3 gap-3 mb-3">
              <div className="card p-3 text-center">
                <p className="text-[11px] text-slate-400">Opening Balance</p>
                <p className="text-lg font-bold text-slate-800">{formatCurrency(0)}</p>
              </div>
              <div className="card p-3 text-center">
                <p className="text-[11px] text-slate-400">Total Credits</p>
                <p className="text-lg font-bold text-emerald-500">
                  {formatCurrency(ledgerEntries.filter(e => ['income', 'payment_received'].includes(e.entryType)).reduce((s, e) => s + (e.amount || 0), 0))}
                </p>
              </div>
              <div className="card p-3 text-center">
                <p className="text-[11px] text-slate-400">Closing Balance</p>
                <p className={`text-lg font-bold ${closingBalance >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                  {formatCurrency(closingBalance)}
                </p>
              </div>
            </div>

            {entriesWithBalance.length === 0 ? (
              <div className="card py-12 text-center">
                <BookOpen size={36} className="mx-auto text-slate-300 mb-3" />
                <p className="text-sm text-slate-500">No ledger entries found.</p>
              </div>
            ) : (
              <div className="card p-0 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="table w-full text-sm">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Description</th>
                        <th>Type</th>
                        <th className="text-right">Debit</th>
                        <th className="text-right">Credit</th>
                        <th className="text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedLedger.map((e, i) => {
                        const isDebit = ['expense', 'payment_made'].includes(e.entryType);
                        const isCredit = ['income', 'payment_received'].includes(e.entryType);
                        return (
                          <tr key={e._id || i} className="hover:bg-slate-50/50">
                            <td className="text-xs text-slate-500">{formatDate(e.transactionDate)}</td>
                            <td className="text-xs max-w-[200px] truncate">{e.description || '—'}</td>
                            <td><span className="badge text-[10px] badge-gray">{formatStatus(e.entryType)}</span></td>
                            <td className="text-xs text-right font-medium text-red-500">{isDebit ? formatCurrency(e.amount) : '—'}</td>
                            <td className="text-xs text-right font-medium text-emerald-500">{isCredit ? formatCurrency(e.amount) : '—'}</td>
                            <td className={`text-xs text-right font-bold ${e.runningBalance >= 0 ? 'text-slate-800' : 'text-red-500'}`}>
                              {formatCurrency(e.runningBalance)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {entriesWithBalance.length > 0 && (
                <Pagination
                  currentPage={ledgerPage}
                  totalPages={totalLedgerPages}
                  totalEntries={entriesWithBalance.length}
                  onPageChange={setLedgerPage}
                  entityLabel="ledger entry/entries"
                />
              )}
            )}
          </div>
        )}

        {/* ── Statement Tab ── */}
        {activeTab === 'statement' && (
          <div className="card">
            <h3 className="text-sm font-semibold text-slate-700 mb-4 flex items-center gap-2">
              <FileSpreadsheet size={16} className="text-brand" /> Generate Account Statement
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Select a date range to generate a statement of all invoices for {customer.companyName}.
            </p>
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <div>
                <label className="text-xs text-slate-500 block mb-1">From Date</label>
                <input type="date" value={stmtDateFrom} onChange={e => setStmtDateFrom(e.target.value)}
                  className="text-sm border border-slate-200 rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="text-xs text-slate-500 block mb-1">To Date</label>
                <input type="date" value={stmtDateTo} onChange={e => setStmtDateTo(e.target.value)}
                  className="text-sm border border-slate-200 rounded-lg px-3 py-2" />
              </div>
            </div>
            <button onClick={handleGenerateStatement}
              className="btn btn-primary btn-sm flex items-center gap-1.5">
              <Download size={15} /> Download Statement (Excel)
            </button>
          </div>
        )}
      </div>

      <ConfirmModal
        open={showDelete}
        onClose={() => setShowDelete(false)}
        onConfirm={handleDelete}
        title="Deactivate Customer"
        message={`Are you sure you want to deactivate ${customer.companyName}? This will not delete their records but will mark them inactive.`}
        confirmLabel="Deactivate"
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
