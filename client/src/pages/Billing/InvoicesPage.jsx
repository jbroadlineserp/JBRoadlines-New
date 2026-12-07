import { useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useInvoices, useRecordPayment, useDeleteInvoice } from '@hooks/useData';
import { useAuth } from '@hooks/useAuth';
import { formatDate, formatCurrency, getStatusBadgeClass, formatStatus } from '@utils';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import {
  Plus, Search, Eye, Download, FileText, CheckCircle2, Send,
  AlertCircle, Filter, X, IndianRupee, ChevronDown, ExternalLink, Trash2,
  ChevronLeft, ChevronRight, Archive
} from 'lucide-react';
import Pagination from '@components/shared/Pagination';

const STATUS_TABS = [
  { key: '',         label: 'All' },
  { key: 'sent',     label: 'Sent' },
  { key: 'draft',    label: 'Draft' },
  { key: 'paid',     label: 'Paid' },
  { key: 'overdue',  label: 'Overdue' },
];

export default function InvoicesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState('');
  const [page, setPage] = useState(1);
  const [payModal, setPayModal] = useState(null); // invoice id
  const [zipModal, setZipModal] = useState(false);
  const [zipFrom, setZipFrom] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [zipTo, setZipTo] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [isZipping, setIsZipping] = useState(false);

  const { data: invData, isLoading } = useInvoices({
    search: search || undefined,
    status: statusTab || undefined,
    page,
    limit: 15,
  });
  const recordPaymentMutation = useRecordPayment(payModal);

  const invoices = invData?.data || [];
  const canBilling = ['admin', 'superadmin', 'accountant', 'manager'].includes(user?.role);
  const deleteMutation = useDeleteInvoice();

  const handleDeleteInvoice = async (inv) => {
    if (window.confirm(`Are you sure you want to delete invoice ${inv.invoiceNumber}? This will reverse customer balances and unlink all associated trips.`)) {
      try {
        await deleteMutation.mutateAsync(inv._id);
      } catch (err) {
        console.error(err);
      }
    }
  };

  const totalOutstanding = useMemo(
    () => invoices.reduce((s, i) => s + (i.balanceDue || 0), 0),
    [invoices]
  );

  const { register, handleSubmit, reset, formState: { errors } } = useForm({
    defaultValues: { amount: '', paymentDate: new Date().toISOString().split('T')[0], mode: 'bank_transfer', reference: '', notes: '' }
  });

  const onPaymentSubmit = async (data) => {
    const payload = {
      amount: Number(data.amount),
      paymentDate: new Date(data.paymentDate),
      mode: data.mode,
      reference: data.reference,
      notes: data.notes,
    };
    try {
      await recordPaymentMutation.mutateAsync(payload);
      setPayModal(null);
      reset();
    } catch { /* handled */ }
  };

  const handleDownloadPDF = async (id) => {
    try {
      const { invoiceAPI } = await import('@api');
      const res = await invoiceAPI.getPDF(id);
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      window.open(url, '_blank');
    } catch {
      toast.error('Failed to download PDF');
    }
  };

  const handleDownloadZip = async () => {
    if (!zipFrom || !zipTo) { toast.error('Please select a valid date range.'); return; }
    setIsZipping(true);
    const tid = toast.loading('Fetching invoices…');
    try {
      const { invoiceAPI } = await import('@api');
      const res = await invoiceAPI.getAll({ invoiceDateFrom: zipFrom, invoiceDateTo: zipTo, limit: 2000, page: 1 });
      const allInvs = res.data?.data || [];
      if (allInvs.length === 0) {
        toast.dismiss(tid);
        toast.error(`No invoices found for ${zipFrom} to ${zipTo}.`);
        setIsZipping(false);
        return;
      }
      toast.dismiss(tid);
      const progId = toast.loading(`Generating PDFs (0 / ${allInvs.length})…`);
      const JSZip = (await import('jszip')).default;
      const zip = new JSZip();
      for (let i = 0; i < allInvs.length; i++) {
        const inv = allInvs[i];
        toast.loading(`Generating PDFs (${i + 1} / ${allInvs.length})…`, { id: progId });
        try {
          const pdfRes = await invoiceAPI.getPDF(inv._id);
          const fileName = `Invoice_${(inv.invoiceNumber || inv._id).replace(/[/\\:*?"<>|]/g, '_')}.pdf`;
          zip.file(fileName, pdfRes.data);
        } catch { /* skip if one PDF fails */ }
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Invoices_${zipFrom}_to_${zipTo}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      toast.dismiss(progId);
      toast.success(`Downloaded ${allInvs.length} invoice(s) as ZIP archive.`);
      setZipModal(false);
    } catch (err) {
      toast.dismiss();
      toast.error('Failed to generate ZIP. Please try again.');
    } finally {
      setIsZipping(false);
    }
  };

  const StatusBadge = ({ status }) => (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${getStatusBadgeClass(status)}`}>
      {formatStatus(status)}
    </span>
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">GST Billing & Invoices</h1>
          <p className="text-sm text-slate-500 mt-0.5">Tax invoices with GST breakdown, RCM support, and payment tracking</p>
        </div>
        {canBilling && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setZipModal(true)}
              className="btn btn-secondary btn-sm flex items-center gap-1.5"
              title="Download invoices as ZIP"
            >
              <Archive size={15} /> Download ZIP
            </button>
            <Link to="/invoices/create" className="btn btn-primary btn-sm flex items-center gap-1.5">
              <Plus size={16} /> Create Invoice
            </Link>
          </div>
        )}
      </div>

      {/* Outstanding Summary Bar */}
      <div className="bg-gradient-to-r from-red-50 to-amber-50 border border-red-100 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-red-100 rounded-xl">
            <AlertCircle size={22} className="text-red-600" />
          </div>
          <div>
            <p className="text-xs font-semibold text-red-600 uppercase tracking-wider">Outstanding Receivables</p>
            <h3 className="text-xl font-extrabold text-red-700">{formatCurrency(totalOutstanding)}</h3>
          </div>
        </div>
        <div className="flex items-center gap-4 text-xs">
          {['sent', 'partially_paid', 'overdue'].map(s => {
            const count = invoices.filter(i => i.status === s).length;
            return (
              <div key={s} className="text-center">
                <p className="font-bold text-slate-700">{count}</p>
                <p className="text-slate-400 capitalize">{formatStatus(s)}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Status Tabs */}
      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map(tab => (
          <button key={tab.key} onClick={() => { setStatusTab(tab.key); setPage(1); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all
              ${statusTab === tab.key ? 'bg-brand text-white shadow-sm' : 'bg-white text-slate-500 hover:bg-slate-100 border border-slate-200'}`}>
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="relative max-w-sm">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input type="text" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search by invoice number, agency..."
          className="w-full pl-9 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none" />
        {search && (
          <button onClick={() => { setSearch(''); setPage(1); }} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
            <X size={14} />
          </button>
        )}
      </div>

      {/* Table */}
      <div className="card p-0 overflow-hidden">
        {isLoading ? (
          <div className="p-8 space-y-3">{[...Array(6)].map((_, i) => <div key={i} className="h-8 bg-slate-100 rounded animate-pulse" />)}</div>
        ) : invoices.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="bg-slate-50 border-b border-slate-200">
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Invoice #</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Agency</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Trip</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Date</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase">Amount</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase">GST</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase">Total</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-slate-500 uppercase">Status</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase">Actions</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map(inv => (
                  <tr key={inv._id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-4 py-3">
                      <Link to={`/invoices/${inv._id}`} className="text-sm font-mono font-bold text-brand hover:underline">
                        {inv.invoiceNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700 max-w-[140px] truncate">
                      {inv.customer?.companyName || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-500">
                      {inv.trip?.tripNumber?.split('-').pop() || inv.trip?.tripNumber || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{formatDate(inv.invoiceDate)}</td>
                    <td className="px-4 py-3 text-right text-xs text-slate-600">{formatCurrency(inv.subTotal)}</td>
                    <td className="px-4 py-3 text-right text-xs text-slate-500">{formatCurrency(inv.totalGst)}</td>
                    <td className="px-4 py-3 text-right font-bold text-slate-800">{formatCurrency(inv.grandTotal)}</td>
                    <td className="px-4 py-3 text-center"><StatusBadge status={inv.status} /></td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Link to={`/invoices/${inv._id}`} className="p-1.5 rounded hover:bg-brand/10 text-brand transition" title="View">
                          <Eye size={14} />
                        </Link>
                        <button onClick={() => handleDownloadPDF(inv._id)} className="p-1.5 rounded hover:bg-slate-100 text-slate-500 transition" title="Download PDF">
                          <Download size={14} />
                        </button>
                        {canBilling && inv.balanceDue > 0 && (
                          <button onClick={() => { setPayModal(inv._id); reset({ amount: inv.balanceDue, paymentDate: new Date().toISOString().split('T')[0], mode: 'bank_transfer', reference: '', notes: '' }); }}
                            className="p-1.5 rounded hover:bg-green-50 text-green-600 transition" title="Mark as Paid">
                            <CheckCircle2 size={14} />
                          </button>
                        )}
                        <button onClick={() => {
                          const msg = `Payment reminder: Invoice ${inv.invoiceNumber} for ₹${(inv.grandTotal || 0).toLocaleString('en-IN')} is due. Please process at earliest. - JB Roadlines`;
                          window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
                        }} className="p-1.5 rounded hover:bg-green-50 text-green-500 transition" title="Send WhatsApp Reminder">
                          <Send size={13} />
                        </button>
                        {canBilling && (
                          <button onClick={() => handleDeleteInvoice(inv)} className="p-1.5 rounded hover:bg-red-50 text-red-500 transition" title="Delete Invoice">
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-16 text-center">
            <FileText size={40} className="mx-auto text-slate-200 mb-3" />
            <p className="text-sm text-slate-400">No invoices found matching filters.</p>
          </div>
        )}
      </div>

      {/* Pagination Controls */}
      <Pagination
        currentPage={page}
        totalPages={invData?.pagination?.pages || 1}
        totalEntries={invData?.pagination?.total ?? invoices.length}
        onPageChange={setPage}
        entityLabel="invoice(s)"
      />

      {/* Payment Modal */}
      {payModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <form onSubmit={handleSubmit(onPaymentSubmit)} className="bg-white rounded-xl shadow-xl w-full max-w-sm p-5">
            <h3 className="text-base font-semibold text-slate-800 mb-4 flex items-center gap-2">
              <IndianRupee size={18} className="text-brand" /> Record Payment
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Amount *</label>
                <input type="number" step="0.01" {...register('amount', { required: true, min: 1 })}
                  className={`w-full px-3 py-2 text-sm border rounded-lg outline-none transition ${errors.amount ? 'border-red-300' : 'border-slate-200 focus:ring-2 focus:ring-brand/20'}`} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Payment Date *</label>
                <input type="date" {...register('paymentDate', { required: true })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Mode *</label>
                <select {...register('mode')} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20">
                  <option value="bank_transfer">Bank Transfer / NEFT</option>
                  <option value="upi">UPI</option>
                  <option value="cheque">Cheque</option>
                  <option value="cash">Cash</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Reference</label>
                <input type="text" placeholder="UTR / Cheque no." {...register('reference')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-5 pt-4 border-t border-slate-100">
              <button type="button" onClick={() => setPayModal(null)} className="btn btn-secondary btn-sm">Cancel</button>
              <button type="submit" disabled={recordPaymentMutation.isPending}
                className="btn btn-primary btn-sm">{recordPaymentMutation.isPending ? 'Saving...' : 'Save Payment'}</button>
            </div>
          </form>
        </div>
      )}
      {/* Download ZIP Modal */}
      {zipModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-brand/10 text-brand">
                  <Archive size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800">Download Invoices as ZIP</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Select a date range to package invoices</p>
                </div>
              </div>
              <button onClick={() => setZipModal(false)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5">From Date</label>
                <input
                  type="date"
                  value={zipFrom}
                  onChange={e => setZipFrom(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand transition"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5">To Date</label>
                <input
                  type="date"
                  value={zipTo}
                  onChange={e => setZipTo(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand transition"
                />
              </div>
              <p className="text-xs text-slate-400">
                All invoices within this date range will be fetched and packaged into a single <code className="font-mono">.zip</code> file.
              </p>
            </div>
            <div className="flex justify-end gap-2 mt-6 pt-4 border-t border-slate-100">
              <button type="button" onClick={() => setZipModal(false)} disabled={isZipping} className="btn btn-secondary btn-sm">Cancel</button>
              <button type="button" onClick={handleDownloadZip} disabled={isZipping} className="btn btn-primary btn-sm flex items-center gap-1.5">
                <Archive size={14} />
                {isZipping ? 'Packaging…' : 'Download ZIP'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
