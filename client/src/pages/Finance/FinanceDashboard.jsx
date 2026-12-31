import { useState, useMemo, useRef, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import html2pdf from 'html2pdf.js';
import toast from 'react-hot-toast';
import {
  useDashboard, useFinanceSummary, useCashflow, useTopCustomers,
  useInvoices, useExpenses, useRevenueReports, useVehicles, useVehicleProfitability
} from '@hooks/useData';
import { formatCurrency, formatDate, formatCompactCurrency } from '@utils';
import {
  LayoutDashboard, FileText, Receipt, BookOpen,
  TrendingUp, TrendingDown, IndianRupee, Clock, Truck,
  ArrowUpRight, ChevronRight, AlertCircle, CheckCircle2,
  Calendar, Award, Percent, Download, CreditCard, Trash2, PlusCircle,
} from 'lucide-react';
import ConfirmModal from '@components/shared/ConfirmModal';
import { financeAPI } from '@api';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, PieChart, Pie,
  Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import ExpensesPage from './ExpensesPage';
import LedgerPage from './LedgerPage';
import CCLedgerPage from './CCLedgerPage';
import AddRevenueTab from './AddRevenueTab';

const SUB_TABS = [
  { key: 'profitability', label: 'Vehicle Profitability', icon: Truck },
  { key: 'overview',  label: 'Overview',   icon: LayoutDashboard },
  { key: 'invoices',  label: 'Invoices',   icon: FileText },
  { key: 'expenses',  label: 'Expenses',   icon: Receipt },
  { key: 'ledger',    label: 'Ledger',     icon: BookOpen },
  { key: 'cc-ledger', label: 'CC Ledger',  icon: CreditCard },
  { key: 'revenue',   label: 'Revenue Analysis', icon: TrendingUp },
  { key: 'add-revenue', label: 'Add Revenue', icon: PlusCircle },
];

const COLORS = ['#1E3A5F', '#F59E0B', '#10B981', '#EF4444', '#6366F1', '#EC4899'];
const EXPENSE_COLORS = { fuel: '#EF4444', toll: '#F59E0B', driver_allowance: '#8B5CF6', loading_unloading: '#3B82F6', repair: '#10B981', other: '#6B7280' };

export default function FinanceDashboard() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabFromUrl = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(tabFromUrl || 'profitability');

  useEffect(() => {
    if (tabFromUrl && tabFromUrl !== activeTab) {
      setActiveTab(tabFromUrl);
    }
  }, [tabFromUrl]);

  const handleTabChange = (key) => {
    setActiveTab(key);
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.set('tab', key);
      return p;
    }, { replace: true });
  };

  // Revenue Analysis date range
  const [revFrom, setRevFrom] = useState('');
  const [revTo, setRevTo] = useState('');

  // Vehicle Profitability states
  const [profitYear, setProfitYear] = useState('2026');
  const [profitMonth, setProfitMonth] = useState('');
  const [profitVehicle, setProfitVehicle] = useState('');
  const [rankingMetric, setRankingMetric] = useState('netProfit');
  const [downloadingPDF, setDownloadingPDF] = useState(false);
  const pdfPrintRef = useRef(null);

  const { data: dash, isLoading: dashLoading } = useDashboard();
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;
  const { data: finance, isLoading: finLoading } = useFinanceSummary({ year: currentYear, month: currentMonth });
  const { data: financeYTD, isLoading: finYTDLoading } = useFinanceSummary({ year: currentYear });
  const { data: cashflow, isLoading: cfLoading } = useCashflow({ months: 12 });
  const { data: topCust, isLoading: tcLoading } = useTopCustomers({ limit: 5 });

  // Map top customers for chart (API returns { customer: { companyName }, totalRevenue })
  const topCustData = (topCust || []).map(c => ({
    name: c.customer?.companyName ? c.customer.companyName.split(' ').slice(0, 2).join(' ') : 'Unknown',
    revenue: c.totalRevenue || 0,
  }));

  // Fetch invoices for outstanding tracking
  const { data: invData, isLoading: invLoading } = useInvoices({ limit: 500 });

  // Invoices created this calendar month — used for "Invoices This Month" KPI
  const thisMonthStart = useMemo(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
  }, []);
  const thisMonthEnd = useMemo(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59).toISOString();
  }, []);
  const { data: thisMonthInvData, isLoading: thisMonthInvLoading } = useInvoices({
    invoiceDateFrom: thisMonthStart,
    invoiceDateTo: thisMonthEnd,
    limit: 500,
  });

  const { data: expData, isLoading: expLoading } = useExpenses({ limit: 100, sort: '-expenseDate' });
  const { data: revReports, isLoading: revReportsLoading } = useRevenueReports({ from: revFrom || undefined, to: revTo || undefined });
  const { data: vehData } = useVehicles({ limit: 200 });
  const { data: profitabilityData, isLoading: profitLoading, refetch: refetchProfitability } = useVehicleProfitability({
    year: profitYear,
    month: profitMonth || undefined,
    vehicleId: profitVehicle || undefined
  });

  const [vehicleToDelete, setVehicleToDelete] = useState(null);
  const [deletingVehicle, setDeletingVehicle] = useState(false);

  const handleConfirmDeleteVehicle = async () => {
    if (!vehicleToDelete) return;
    try {
      setDeletingVehicle(true);
      await financeAPI.deleteVehicleProfitability(vehicleToDelete.vehicleId);
      toast.success(`Vehicle ${vehicleToDelete.vehicleNumber} deleted from P&L spreadsheet.`);
      setVehicleToDelete(null);
      if (typeof refetchProfitability === 'function') {
        refetchProfitability();
      }
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Failed to delete vehicle entry.');
    } finally {
      setDeletingVehicle(false);
    }
  };

  const vehiclesList = vehData?.data || [];

  const isLoading = dashLoading || finLoading || finYTDLoading || cfLoading || tcLoading;

  const allInvoices = invData?.data || [];
  const invoices = allInvoices.filter(inv => (Number(inv.balanceDue) || 0) > 0 || (inv.status && !['paid', 'cancelled'].includes(inv.status)));
  const invoicesThisMonth = thisMonthInvData?.data || [];
  const expenses = expData?.data || [];

  // ── Expense breakdown for donut ─────────────────────────────────────────
  const expenseBreakdown = (() => {
    const cats = {};
    (expenses || []).forEach(e => {
      const cat = e.category || 'other';
      cats[cat] = (cats[cat] || 0) + (e.totalAmount || e.amount || 0);
    });
    return Object.entries(cats).map(([name, value]) => ({ name: name.replace(/_/g, ' '), value }));
  })();

  // ── Outstanding total ───────────────────────────────────────────────────
  const outstandingTotal = invoices.reduce((s, inv) => s + (inv.balanceDue || 0), 0);

  // ── KPI Card helper ─────────────────────────────────────────────────────
  const KPICard = ({ label, value, icon: Icon, color, sub, loading }) => (
    <div className="card bg-white border border-slate-200 hover:border-brand/30 hover:shadow-xl hover:-translate-y-1 transition-all duration-300 ease-out group/kpi">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{label}</p>
          {loading ? (
            <div className="h-8 w-24 bg-slate-200 rounded animate-pulse mt-1" />
          ) : (
            <h3 className={`text-2xl font-extrabold mt-1 ${color}`}>{value}</h3>
          )}
          {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
        </div>
        <div className={`p-2.5 rounded-xl ${color.replace('text-', 'bg-').replace('600','100').replace('700','100').replace('500','100')} transition-transform duration-300 group-hover/kpi:scale-110`}>
          <Icon size={20} className={color} />
        </div>
      </div>
    </div>
  );

  // ── TAB: Overview ────────────────────────────────────────────────────────
  const renderOverview = () => (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard label="Revenue (YTD)" value={formatCurrency(financeYTD?.revenue?.total || 0)}
          icon={TrendingUp} color="text-green-600" loading={finYTDLoading}
          sub={financeYTD?.trips?.completed ? `${financeYTD.trips.completed} completed trips` : ''} />
        <KPICard label="Expenses (YTD)" value={formatCurrency(financeYTD?.expenses?.total || 0)}
          icon={TrendingDown} color="text-red-500" loading={finYTDLoading}
          sub={financeYTD?.expenses?.expenseCount ? `${financeYTD.expenses.expenseCount} entries` : ''} />
        <KPICard label="Net Profit" value={formatCurrency((financeYTD?.revenue?.total || 0) - (financeYTD?.expenses?.total || 0))}
          icon={IndianRupee} color="text-blue-700" loading={finYTDLoading} />
        <KPICard label="Pending Collections" value={formatCurrency(outstandingTotal)}
          icon={Clock} color="text-amber-600" loading={invLoading}
          sub={`${invoices.length} outstanding`} />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Cashflow AreaChart */}
        <div className="card">
          <h3 className="text-sm font-semibold text-slate-700 mb-3">Revenue vs Expenses — 12 Months</h3>
          {cfLoading ? (
            <div className="h-64 bg-slate-100 rounded animate-pulse" />
          ) : (
            <ResponsiveContainer width="100%" height={250}>
              <AreaChart data={cashflow?.monthly || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94A3B8' }} />
                <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} tickFormatter={v => formatCompactCurrency(v)} />
                <Tooltip formatter={v => formatCurrency(v)} />
                <Legend />
                <Area type="monotone" dataKey="revenue" stroke="#10B981" fill="#10B981" fillOpacity={0.1} strokeWidth={2} name="Revenue" />
                <Area type="monotone" dataKey="expenses" stroke="#EF4444" fill="#EF4444" fillOpacity={0.1} strokeWidth={2} name="Expenses" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Top 5 Agencies BarChart */}
        <div className="card">
          <h3 className="text-sm font-semibold text-slate-700 mb-3">Top 5 Agencies by Revenue</h3>
          {tcLoading ? (
            <div className="h-64 bg-slate-100 rounded animate-pulse" />
          ) : topCustData.length > 0 ? (
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={topCustData} layout="vertical" margin={{ left: 10, right: 20, top: 5, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#94A3B8' }} tickFormatter={v => formatCompactCurrency(v)} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} width={110} />
                <Tooltip formatter={v => formatCurrency(v)} />
                <Bar dataKey="revenue" fill="#1E3A5F" radius={[0, 4, 4, 0]} name="Revenue">
                  {topCustData.map((_, idx) => <Cell key={idx} fill={COLORS[idx % COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-64 flex items-center justify-center text-xs text-slate-400">No agency revenue data yet</div>
          )}
        </div>
      </div>

      {/* Bottom Row: Outstanding Invoices + Expense Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Outstanding Invoices */}
        <div className="lg:col-span-2 card p-0 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
              <AlertCircle size={16} className="text-red-500" /> Outstanding Invoices
            </h3>
            <button onClick={() => navigate('/invoices')} className="text-xs text-brand hover:underline flex items-center gap-1">
              View All <ChevronRight size={13} />
            </button>
          </div>
          {invLoading ? (
            <div className="p-4 space-y-2">{[...Array(4)].map((_, i) => <div key={i} className="h-8 bg-slate-100 rounded animate-pulse" />)}</div>
          ) : invoices.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead><tr className="bg-slate-50 border-b border-slate-100">
                  <th className="px-3 py-2 text-left font-semibold text-slate-500">Agency</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-500">Invoice</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-500">Amount</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-500">Due Date</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-500">Overdue</th>
                </tr></thead>
                <tbody className="divide-y divide-slate-50">
                  {invoices.slice(0, 8).map(inv => {
                    const daysOverdue = inv.dueDate ? Math.max(0, Math.ceil((new Date() - new Date(inv.dueDate)) / 86400000)) : 0;
                    return (
                      <tr key={inv._id} className="hover:bg-slate-50 cursor-pointer" onClick={() => navigate(`/invoices/${inv._id}`)}>
                        <td className="px-3 py-2.5 font-medium text-slate-700 max-w-[120px] truncate">{inv.customer?.companyName || '—'}</td>
                        <td className="px-3 py-2.5 font-mono text-xs text-brand">{inv.invoiceNumber}</td>
                        <td className="px-3 py-2.5 text-right font-semibold text-red-600">{formatCurrency(inv.balanceDue)}</td>
                        <td className="px-3 py-2.5 text-slate-500">{formatDate(inv.dueDate)}</td>
                        <td className="px-3 py-2.5 text-right">
                          {daysOverdue > 0 ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-700">
                              {daysOverdue}d
                            </span>
                          ) : <span className="text-green-600 text-[10px] font-semibold">Current</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-slate-400">No outstanding invoices 🎉</div>
          )}
        </div>

        {/* Expense Breakdown Donut */}
        <div className="card">
          <h3 className="text-sm font-semibold text-slate-700 mb-3">Expense Breakdown</h3>
          {expLoading ? (
            <div className="h-48 bg-slate-100 rounded animate-pulse" />
          ) : expenseBreakdown.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={expenseBreakdown} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={3} dataKey="value">
                  {expenseBreakdown.map((entry, idx) => (
                    <Cell key={idx} fill={EXPENSE_COLORS[entry.name.toLowerCase().replace(/ /g, '_')] || COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={v => formatCurrency(v)} />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-48 flex items-center justify-center text-xs text-slate-400">No expenses recorded</div>
          )}
          {expenseBreakdown.length > 0 && (
            <div className="space-y-1 mt-2">
              {expenseBreakdown.slice(0, 5).map((e, i) => (
                <div key={i} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5">
                    <div className="w-2.5 h-2.5 rounded-full" style={{ background: EXPENSE_COLORS[e.name.toLowerCase().replace(/ /g, '_')] || COLORS[i % COLORS.length] }} />
                    <span className="text-slate-600 capitalize">{e.name}</span>
                  </div>
                  <span className="font-semibold text-slate-700">{formatCurrency(e.value)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // ── TAB: Invoices summary ────────────────────────────────────────────────
  const renderInvoices = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-700">Invoice Management</h3>
          <p className="text-sm text-slate-500">Create, track, and collect GST-compliant tax invoices</p>
        </div>
        <button onClick={() => navigate('/invoices')} className="btn btn-primary btn-sm flex items-center gap-1.5">
          <FileText size={15} /> Go to Invoices
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KPICard label="Total Outstanding" value={formatCurrency(outstandingTotal)} icon={AlertCircle} color="text-red-500" loading={invLoading} />
        <KPICard label="Invoices This Month" value={invoicesThisMonth.length || '0'} icon={FileText} color="text-blue-600" loading={thisMonthInvLoading} />
        <KPICard label="Collections This Month" value={formatCurrency((finance?.revenue?.total || 0) > 0 ? finance.revenue.total : invoicesThisMonth.reduce((s, inv) => s + (Number(inv.amountPaid) || 0), 0))} icon={CheckCircle2} color="text-green-600" loading={finLoading} />
      </div>
    </div>
  );

  // ── TAB: Expenses summary ────────────────────────────────────────────────
  const renderExpensesTab = () => (
    <ExpensesPage isEmbedded={true} />
  );


  // ── TAB: Ledger (inline — no navigation needed) ──────────────────────────
  const renderLedgerTab = () => <LedgerPage isEmbedded />;


  function renderProfitability() {
    const rawReport = profitabilityData?.report || [];
    const report = [...rawReport].sort((a, b) => (Number(b.totalTrips) || 0) - (Number(a.totalTrips) || 0));
    const analytics = profitabilityData?.analytics || {};
    const monthlySummary = profitabilityData?.monthlyBusinessSummary || [];

    const sortedReport = [...report].sort((a, b) => {
      if (rankingMetric === 'netProfit') return b.netProfit - a.netProfit;
      if (rankingMetric === 'netProfitAsc') return a.netProfit - b.netProfit;
      if (rankingMetric === 'revenue') return b.totalFreightRevenue - a.totalFreightRevenue;
      if (rankingMetric === 'expense') return b.totalExpense - a.totalExpense;
      if (rankingMetric === 'margin') return b.profitMargin - a.profitMargin;
      return 0;
    });

    const monthsArr = [
      { value: '', label: 'All Months' },
      { value: '1', label: 'January' },
      { value: '2', label: 'February' },
      { value: '3', label: 'March' },
      { value: '4', label: 'April' },
      { value: '5', label: 'May' },
      { value: '6', label: 'June' },
      { value: '7', label: 'July' },
      { value: '8', label: 'August' },
      { value: '9', label: 'September' },
      { value: '10', label: 'October' },
      { value: '11', label: 'November' },
      { value: '12', label: 'December' },
    ];

    const maxValForBar = Math.max(...report.map(v => Math.abs(v.netProfit) || 1), 1);

    const totalTripsSum = report.reduce((s, v) => s + (v.totalTrips || 0), 0);
    const totalFreightSum = report.reduce((s, v) => s + (v.totalFreightRevenue || 0), 0);
    const totalDieselSum = report.reduce((s, v) => s + (v.totalDiesel || 0), 0);
    const totalDriverSum = report.reduce((s, v) => s + (v.totalDriverExpense || 0), 0);
    const totalEMISum = report.reduce((s, v) => s + (v.totalEMI || 0), 0);
    const totalLoadingSum = report.reduce((s, v) => s + (v.totalLoading || 0), 0);
    const totalUnloadingSum = report.reduce((s, v) => s + (v.totalUnloading || 0), 0);
    const totalKharchiSum = report.reduce((s, v) => s + (v.totalKharchi || 0), 0);
    const totalLumpSumSum = report.reduce((s, v) => s + (v.totalLumpSum || 0), 0);
    const totalCapShortSum = report.reduce((s, v) => s + (v.totalCapShort || 0), 0);
    const totalOtherSum = report.reduce((s, v) => s + (v.totalOther || 0), 0);
    const totalExpensesSum = report.reduce((s, v) => s + (v.totalExpense || 0), 0);
    const totalNetProfitSum = totalFreightSum - totalExpensesSum;
    const overallMargin = totalFreightSum > 0 ? (totalNetProfitSum / totalFreightSum) * 100 : 0;

    const handleDownloadPDF = async () => {
      if (!report || report.length === 0) {
        toast.error('No vehicle profitability data available to export.');
        return;
      }

      try {
        setDownloadingPDF(true);
        const element = pdfPrintRef.current;
        if (!element) {
          toast.error('Print container not ready');
          return;
        }

        const selectedMonthLabel = monthsArr.find(m => m.value === profitMonth)?.label || 'All Months';
        const filename = `JB_Roadlines_Vehicle_Profitability_${selectedMonthLabel.replace(/\\s+/g, '_')}_${profitYear}.pdf`;

        const opt = {
          margin: [8, 8, 8, 8],
          filename,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, logging: false },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' },
          pagebreak: { mode: ['avoid-all', 'css', 'legacy'], avoid: ['tr', 'td'] },
        };

        await html2pdf().set(opt).from(element).save();
        toast.success('Vehicle profitability PDF downloaded!');
      } catch (err) {
        console.error('PDF generation error:', err);
        toast.error('Failed to generate PDF: ' + (err.message || 'Unknown error'));
      } finally {
        setDownloadingPDF(false);
      }
    };

    return (
      <div className="space-y-6">
        {/* Filters Panel */}
        <div className="flex flex-wrap items-center justify-between gap-4 p-5 bg-white rounded-xl border border-slate-200 shadow-sm">
          <div>
            <h3 className="text-sm font-bold text-slate-800">Finance & Profitability Engine</h3>
            <p className="text-xs text-slate-400">Calculate actual monthly and yearly profit/loss per vehicle based on trip revenues and operational costs.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-500">Year</label>
              <select value={profitYear} onChange={e => setProfitYear(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg outline-none bg-white text-slate-700">
                <option value="2026">2026</option>
                <option value="2025">2025</option>
                <option value="2024">2024</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-500">Month</label>
              <select value={profitMonth} onChange={e => setProfitMonth(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg outline-none bg-white text-slate-700">
                {monthsArr.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-500">Vehicle</label>
              <select value={profitVehicle} onChange={e => setProfitVehicle(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg outline-none bg-white text-slate-700 max-w-[150px]">
                <option value="">All Vehicles</option>
                {vehiclesList.map(v => <option key={v._id} value={v._id}>{v.registrationNumber}</option>)}
              </select>
            </div>
            {(profitMonth || profitVehicle) && (
              <button onClick={() => { setProfitMonth(''); setProfitVehicle(''); }}
                className="text-xs text-red-500 hover:underline">Clear Filters</button>
            )}
            <button
              onClick={handleDownloadPDF}
              disabled={downloadingPDF || report.length === 0}
              className="btn btn-primary btn-sm flex items-center gap-1.5 text-xs font-semibold shadow-sm"
            >
              <Download size={14} />
              {downloadingPDF ? 'Exporting PDF...' : 'Export PDF'}
            </button>
          </div>
        </div>

        {/* Analytics Leaderboard Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="card bg-white border border-slate-200 hover:shadow-lg transition-all duration-300">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Most Profitable</p>
                {profitLoading ? (
                  <div className="h-6 w-24 bg-slate-100 rounded animate-pulse mt-1" />
                ) : analytics.mostProfitable ? (
                  <>
                    <h4 className="text-lg font-bold text-green-600 mt-1">{analytics.mostProfitable.vehicleNumber}</h4>
                    <p className="text-xs text-slate-500 mt-0.5">Profit: <span className="font-semibold text-green-600">{formatCurrency(analytics.mostProfitable.netProfit)}</span></p>
                  </>
                ) : (
                  <p className="text-xs text-slate-400 mt-1">N/A</p>
                )}
              </div>
              <div className="p-2.5 rounded-xl bg-green-50">
                <Award size={20} className="text-green-600" />
              </div>
            </div>
          </div>

          <div className="card bg-white border border-slate-200 hover:shadow-lg transition-all duration-300">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Least Profitable</p>
                {profitLoading ? (
                  <div className="h-6 w-24 bg-slate-100 rounded animate-pulse mt-1" />
                ) : analytics.leastProfitable ? (
                  <>
                    <h4 className="text-lg font-bold text-red-600 mt-1">{analytics.leastProfitable.vehicleNumber}</h4>
                    <p className="text-xs text-slate-500 mt-0.5">Profit/Loss: <span className="font-semibold text-red-600">{formatCurrency(analytics.leastProfitable.netProfit)}</span></p>
                  </>
                ) : (
                  <p className="text-xs text-slate-400 mt-1">N/A</p>
                )}
              </div>
              <div className="p-2.5 rounded-xl bg-red-50">
                <TrendingDown size={20} className="text-red-600" />
              </div>
            </div>
          </div>

          <div className="card bg-white border border-slate-200 hover:shadow-lg transition-all duration-300">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Highest Revenue</p>
                {profitLoading ? (
                  <div className="h-6 w-24 bg-slate-100 rounded animate-pulse mt-1" />
                ) : analytics.highestRevenue ? (
                  <>
                    <h4 className="text-lg font-bold text-brand mt-1">{analytics.highestRevenue.vehicleNumber}</h4>
                    <p className="text-xs text-slate-500 mt-0.5">Revenue: <span className="font-semibold text-brand">{formatCurrency(analytics.highestRevenue.totalFreightRevenue)}</span></p>
                  </>
                ) : (
                  <p className="text-xs text-slate-400 mt-1">N/A</p>
                )}
              </div>
              <div className="p-2.5 rounded-xl bg-blue-50">
                <TrendingUp size={20} className="text-brand" />
              </div>
            </div>
          </div>

          <div className="card bg-white border border-slate-200 hover:shadow-lg transition-all duration-300">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Highest Expense</p>
                {profitLoading ? (
                  <div className="h-6 w-24 bg-slate-100 rounded animate-pulse mt-1" />
                ) : analytics.highestExpense ? (
                  <>
                    <h4 className="text-lg font-bold text-amber-600 mt-1">{analytics.highestExpense.vehicleNumber}</h4>
                    <p className="text-xs text-slate-500 mt-0.5">Expense: <span className="font-semibold text-amber-600">{formatCurrency(analytics.highestExpense.totalExpense)}</span></p>
                  </>
                ) : (
                  <p className="text-xs text-slate-400 mt-1">N/A</p>
                )}
              </div>
              <div className="p-2.5 rounded-xl bg-amber-50">
                <Receipt size={20} className="text-amber-600" />
              </div>
            </div>
          </div>
        </div>

        {/* Master P&L Table */}
        <div className="card p-0 border border-slate-200 overflow-hidden bg-white">
          <div className="px-5 py-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider">Detailed P&L Spreadsheet</h4>
              <p className="text-xs text-slate-400 mt-0.5">Vehicle-wise revenue & operational cost breakdown.</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex px-2 py-1 rounded-full text-xs font-bold bg-brand/10 text-brand">{report.length} Vehicle(s)</span>
              <button
                onClick={handleDownloadPDF}
                disabled={downloadingPDF || report.length === 0}
                className="btn btn-secondary btn-sm flex items-center gap-1.5 text-xs font-semibold bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 shadow-sm"
              >
                <FileText size={15} className="text-red-500" />
                {downloadingPDF ? 'Generating PDF...' : 'Download PDF'}
              </button>
            </div>
          </div>

          {profitLoading ? (
            <div className="p-8 space-y-3">{[...Array(5)].map((_, i) => <div key={i} className="h-8 bg-slate-100 rounded animate-pulse" />)}</div>
          ) : report.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left whitespace-nowrap min-w-[1200px]">
                <thead className="bg-slate-100 border-b border-slate-100 text-slate-600 font-semibold uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 sticky left-0 bg-slate-100 z-10">Vehicle No</th>
                    <th className="px-3 py-3 text-center">Trips</th>
                    <th className="px-3 py-3 text-right">Freight Revenue</th>
                    <th className="px-3 py-3 text-right">Diesel</th>
                    <th className="px-3 py-3 text-right">Driver Exp</th>
                    <th className="px-3 py-3 text-right">EMI</th>
                    <th className="px-3 py-3 text-right">Loading</th>
                    <th className="px-3 py-3 text-right">Unloading</th>
                    <th className="px-3 py-3 text-right">Kharchi</th>
                    <th className="px-3 py-3 text-right">Lump Sum</th>
                    <th className="px-3 py-3 text-right">Cap Short</th>
                    <th className="px-3 py-3 text-right">Other Exp</th>
                    <th className="px-3 py-3 text-right">Total Expense</th>
                    <th className="px-4 py-3 text-right">Net Profit/Loss</th>
                    <th className="px-4 py-3 text-center">Margin %</th>
                    <th className="px-3 py-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {report.map(v => {
                    const isProfit = v.netProfit >= 0;
                    return (
                      <tr key={v.vehicleId} className="hover:bg-slate-50/50 transition">
                        <td className="px-4 py-3 font-mono font-bold text-brand sticky left-0 bg-white shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)]">{v.vehicleNumber}</td>
                        <td className="px-3 py-3 text-center font-bold text-slate-700">{v.totalTrips}</td>
                        <td className="px-3 py-3 text-right font-extrabold text-green-600">{formatCurrency(v.totalFreightRevenue)}</td>
                        <td className="px-3 py-3 text-right text-slate-600">{formatCurrency(v.totalDiesel)}</td>
                        <td className="px-3 py-3 text-right text-slate-600">{formatCurrency(v.totalDriverExpense)}</td>
                        <td
                          className="px-3 py-3 text-right text-slate-600"
                          title={
                            v.configuredEMI
                              ? `Configured Monthly EMI: ${formatCurrency(v.configuredEMI)}${
                                  v.loanClosingDate
                                    ? ` • Loan Period Ends: ${formatDate(v.loanClosingDate)}`
                                    : ''
                                }${v.totalEMI === 0 ? ' (Loan Closed - ₹0 Active EMI)' : ' (Loan Active)'}`
                              : undefined
                          }
                        >
                          {formatCurrency(v.totalEMI)}
                        </td>
                        <td className="px-3 py-3 text-right text-slate-600">{formatCurrency(v.totalLoading)}</td>
                        <td className="px-3 py-3 text-right text-slate-600">{formatCurrency(v.totalUnloading)}</td>
                        <td className="px-3 py-3 text-right text-slate-600">{formatCurrency(v.totalKharchi)}</td>
                        <td className="px-3 py-3 text-right text-slate-600">{formatCurrency(v.totalLumpSum)}</td>
                        <td className="px-3 py-3 text-right text-slate-600">{formatCurrency(v.totalCapShort)}</td>
                        <td className="px-3 py-3 text-right text-slate-600">{formatCurrency(v.totalOther || 0)}</td>
                        <td className="px-3 py-3 text-right font-bold text-amber-600">{formatCurrency(v.totalExpense)}</td>
                        <td className={`px-4 py-3 text-right font-extrabold ${isProfit ? 'text-green-600 bg-green-500/10' : 'text-red-600 bg-red-500/10'}`}>
                          {formatCurrency(v.netProfit)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-extrabold ${isProfit ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                            {v.profitMargin.toFixed(1)}%
                          </span>
                        </td>
                        <td className="px-3 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => setVehicleToDelete(v)}
                            className="p-1 rounded-md hover:bg-red-50 text-slate-400 hover:text-red-600 transition"
                            title="Delete entry from P&L spreadsheet"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-slate-100 font-bold text-slate-800 border-t-2 border-slate-300">
                  <tr>
                    <th className="px-4 py-3 sticky left-0 bg-slate-100 z-10 font-bold">TOTAL FLEET</th>
                    <th className="px-3 py-3 text-center">{totalTripsSum}</th>
                    <th className="px-3 py-3 text-right text-green-700">{formatCurrency(totalFreightSum)}</th>
                    <th className="px-3 py-3 text-right">{formatCurrency(totalDieselSum)}</th>
                    <th className="px-3 py-3 text-right">{formatCurrency(totalDriverSum)}</th>
                    <th className="px-3 py-3 text-right">{formatCurrency(totalEMISum)}</th>
                    <th className="px-3 py-3 text-right">{formatCurrency(totalLoadingSum)}</th>
                    <th className="px-3 py-3 text-right">{formatCurrency(totalUnloadingSum)}</th>
                    <th className="px-3 py-3 text-right">{formatCurrency(totalKharchiSum)}</th>
                    <th className="px-3 py-3 text-right">{formatCurrency(totalLumpSumSum)}</th>
                    <th className="px-3 py-3 text-right">{formatCurrency(totalCapShortSum)}</th>
                    <th className="px-3 py-3 text-right">{formatCurrency(totalOtherSum)}</th>
                    <th className="px-3 py-3 text-right text-amber-700">{formatCurrency(totalExpensesSum)}</th>
                    <th className={`px-4 py-3 text-right ${totalNetProfitSum >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                      {formatCurrency(totalNetProfitSum)}
                    </th>
                    <th className="px-4 py-3 text-center">
                      <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-extrabold ${totalNetProfitSum >= 0 ? 'bg-green-200 text-green-900' : 'bg-red-200 text-red-900'}`}>
                        {overallMargin.toFixed(1)}%
                      </span>
                    </th>
                    <th className="px-3 py-3 text-center"></th>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <div className="p-12 text-center text-xs text-slate-400">No vehicle profitability entries recorded.</div>
          )}
        </div>

        {/* Dynamic Leaderboard Rankings */}
        <div className="card bg-white border border-slate-200 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h4 className="text-sm font-bold text-slate-800">Vehicle Ranking Analytics</h4>
              <p className="text-xs text-slate-400">Rank trucks based on key performance metrics.</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Rank By:</span>
              <select value={rankingMetric} onChange={e => setRankingMetric(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg outline-none bg-white text-slate-700">
                <option value="netProfit">Highest Profit</option>
                <option value="netProfitAsc">Lowest Profit</option>
                <option value="revenue">Highest Revenue</option>
                <option value="expense">Highest Expense</option>
                <option value="margin">Profit Margin %</option>
              </select>
            </div>
          </div>

          {profitLoading ? (
            <div className="h-40 bg-slate-50 rounded animate-pulse" />
          ) : report.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {sortedReport.slice(0, 6).map((item, index) => {
                let barPercentage = 0;
                let valText = '';
                let badgeColor = '';
                if (rankingMetric === 'netProfit' || rankingMetric === 'netProfitAsc') {
                  barPercentage = Math.min(100, (Math.abs(item.netProfit) / maxValForBar) * 100);
                  valText = formatCurrency(item.netProfit);
                  badgeColor = item.netProfit >= 0 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700';
                } else if (rankingMetric === 'revenue') {
                  const maxRev = Math.max(...report.map(v => v.totalFreightRevenue || 1), 1);
                  barPercentage = (item.totalFreightRevenue / maxRev) * 100;
                  valText = formatCurrency(item.totalFreightRevenue);
                  badgeColor = 'bg-blue-100 text-blue-700';
                } else if (rankingMetric === 'expense') {
                  const maxExp = Math.max(...report.map(v => v.totalExpense || 1), 1);
                  barPercentage = (item.totalExpense / maxExp) * 100;
                  valText = formatCurrency(item.totalExpense);
                  badgeColor = 'bg-amber-100 text-amber-700';
                } else if (rankingMetric === 'margin') {
                  barPercentage = Math.max(0, Math.min(100, item.profitMargin));
                  valText = `${item.profitMargin.toFixed(1)}% Margin`;
                  badgeColor = item.netProfit >= 0 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700';
                }

                return (
                  <div key={item.vehicleId} className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
                    <div className="font-extrabold text-sm text-slate-400 w-6">#{index + 1}</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                        <span className="font-mono">{item.vehicleNumber}</span>
                        <span className={`px-2 py-0.5 rounded text-[10px] ${badgeColor}`}>{valText}</span>
                      </div>
                      <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                        <div className={`h-full rounded-full ${
                          rankingMetric === 'expense' ? 'bg-amber-500' :
                          rankingMetric === 'revenue' ? 'bg-brand' :
                          item.netProfit >= 0 ? 'bg-green-500' : 'bg-red-500'
                        }`} style={{ width: `${barPercentage}%` }} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-6 text-xs text-slate-400">No vehicle profitability metrics available.</div>
          )}
        </div>

        {/* Fleet Monthly Business Summary */}
        <div className="card p-0 border border-slate-200 overflow-hidden bg-white">
          <div className="px-5 py-4 bg-slate-50 border-b border-slate-100">
            <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider">Fleet Monthly Business Summary</h4>
            <p className="text-xs text-slate-400 mt-0.5">Chronological summary of all trips freight revenue vs operational expenses.</p>
          </div>

          {profitLoading ? (
            <div className="p-6 space-y-2">{[...Array(3)].map((_, i) => <div key={i} className="h-8 bg-slate-100 rounded animate-pulse" />)}</div>
          ) : monthlySummary.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 border-b border-slate-100 text-slate-600 font-semibold uppercase tracking-wider">
                  <tr>
                    <th className="px-5 py-2.5">Month</th>
                    <th className="px-4 py-2.5 text-center">Completed Trips</th>
                    <th className="px-4 py-2.5 text-right">Freight Revenue (Trips)</th>
                    <th className="px-4 py-2.5 text-right">Total Expenses</th>
                    <th className="px-5 py-2.5 text-right">Net Profit / Loss</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700 font-medium">
                  {monthlySummary.map((m, idx) => {
                    const isProfit = m.netProfit >= 0;
                    return (
                      <tr key={idx} className="hover:bg-slate-50/50 transition">
                        <td className="px-5 py-2.5 font-semibold">{m.monthName} {m.year}</td>
                        <td className="px-4 py-2.5 text-center font-bold text-slate-600">{m.trips}</td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-green-600">{formatCurrency(m.revenue)}</td>
                        <td className="px-4 py-2.5 text-right font-bold text-red-500">{formatCurrency(m.expenses)}</td>
                        <td className={`px-5 py-2.5 text-right font-extrabold ${isProfit ? 'text-green-600' : 'text-red-600'}`}>
                          {formatCurrency(m.netProfit)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {monthlySummary.some(m => (m.unlinkedExpenses || 0) > 0) && (
                <div className="px-5 py-3.5 bg-amber-500/10 border-t border-amber-500/20 text-xs text-slate-600 space-y-1.5">
                  <div className="flex items-start gap-2 font-semibold text-amber-500">
                    <AlertCircle size={14} className="shrink-0 mt-0.5" />
                    <span>
                      Note: Fleet Monthly Business Summary includes{' '}
                      <span className="font-bold">
                        {formatCurrency(monthlySummary.reduce((s, m) => s + (m.unlinkedExpenses || 0), 0))}
                      </span>{' '}
                      in general/unlinked expense(s) without a vehicle assigned (not shown in the vehicle-wise Detailed P&amp;L table above):
                    </span>
                  </div>
                  <div className="pl-5 space-y-0.5 text-[11px] text-slate-500">
                    {monthlySummary
                      .filter(m => (m.unlinkedExpenses || 0) > 0)
                      .map((m, mIdx) => (
                        <div key={mIdx} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-semibold text-slate-700">{m.monthName} {m.year}:</span>
                          {(m.unlinkedExpenseItems || []).map((item, iIdx) => (
                            <span key={iIdx} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                              <span className="font-mono text-brand">{item.expenseNumber}</span>
                              <span>({item.category}{item.vendorName ? ` — ${item.vendorName}` : ''}{item.description ? ` — ${item.description}` : ''})</span>
                              <span className="font-bold text-red-500">{formatCurrency(item.amount)}</span>
                            </span>
                          ))}
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-slate-400">No monthly business summary data compiled.</div>
          )}
        </div>

        {/* Hidden Container for high-quality Landscape PDF Export */}
        <div style={{ position: 'absolute', left: '-9999px', top: '-9999px' }}>
          <div ref={pdfPrintRef} style={{ width: '1080px', padding: '24px', backgroundColor: '#ffffff', color: '#0f172a', fontFamily: 'Arial, sans-serif' }}>
            {/* Header */}
            <div style={{ borderBottom: '2px solid #0284c7', paddingBottom: '12px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 'bold', color: '#0f172a', letterSpacing: '0.5px' }}>J.B. ROADLINES</h1>
                <p style={{ margin: '3px 0 0 0', fontSize: '11px', color: '#64748b' }}>Transport Contractors & Fleet Operations Management</p>
              </div>
              <div style={{ textAlign: 'right' }}>
                <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 'bold', color: '#0284c7' }}>VEHICLE PROFITABILITY & P&L REPORT</h2>
                <p style={{ margin: '3px 0 0 0', fontSize: '11px', fontWeight: '600', color: '#334155' }}>
                  Period: {monthsArr.find(m => m.value === profitMonth)?.label || 'All Months'} {profitYear}
                </p>
                <p style={{ margin: '2px 0 0 0', fontSize: '10px', color: '#94a3b8' }}>Generated on: {formatDate(new Date())}</p>
              </div>
            </div>

            {/* KPI Summary Strip */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '10px', marginBottom: '16px' }}>
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', backgroundColor: '#f8fafc' }}>
                <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#64748b', textTransform: 'uppercase' }}>Total Vehicles</div>
                <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#0f172a', marginTop: '2px' }}>{report.length}</div>
              </div>
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', backgroundColor: '#f8fafc' }}>
                <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#64748b', textTransform: 'uppercase' }}>Completed Trips</div>
                <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#0f172a', marginTop: '2px' }}>{totalTripsSum}</div>
              </div>
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', backgroundColor: '#f0fdf4' }}>
                <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#166534', textTransform: 'uppercase' }}>Freight Revenue</div>
                <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#15803d', marginTop: '2px' }}>{formatCurrency(totalFreightSum)}</div>
              </div>
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', backgroundColor: '#fffbeb' }}>
                <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#92400e', textTransform: 'uppercase' }}>Total Expenses</div>
                <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#b45309', marginTop: '2px' }}>{formatCurrency(totalExpensesSum)}</div>
              </div>
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', backgroundColor: totalNetProfitSum >= 0 ? '#f0fdf4' : '#fef2f2' }}>
                <div style={{ fontSize: '9px', fontWeight: 'bold', color: totalNetProfitSum >= 0 ? '#166534' : '#991b1b', textTransform: 'uppercase' }}>Net Fleet Profit</div>
                <div style={{ fontSize: '14px', fontWeight: 'bold', color: totalNetProfitSum >= 0 ? '#15803d' : '#b91c1c', marginTop: '2px' }}>{formatCurrency(totalNetProfitSum)}</div>
              </div>
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', backgroundColor: '#f8fafc' }}>
                <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#64748b', textTransform: 'uppercase' }}>Profit Margin</div>
                <div style={{ fontSize: '14px', fontWeight: 'bold', color: totalNetProfitSum >= 0 ? '#15803d' : '#b91c1c', marginTop: '2px' }}>{overallMargin.toFixed(1)}%</div>
              </div>
            </div>

            {/* Table */}
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9px', textAlign: 'left' }}>
              <thead>
                <tr style={{ backgroundColor: '#0f172a', color: '#ffffff' }}>
                  <th style={{ padding: '6px 8px', border: '1px solid #334155' }}>Vehicle No</th>
                  <th style={{ padding: '6px 6px', textAlign: 'center', border: '1px solid #334155' }}>Trips</th>
                  <th style={{ padding: '6px 6px', textAlign: 'right', border: '1px solid #334155' }}>Freight (₹)</th>
                  <th style={{ padding: '6px 6px', textAlign: 'right', border: '1px solid #334155' }}>Diesel (₹)</th>
                  <th style={{ padding: '6px 6px', textAlign: 'right', border: '1px solid #334155' }}>Driver (₹)</th>
                  <th style={{ padding: '6px 6px', textAlign: 'right', border: '1px solid #334155' }}>EMI (₹)</th>
                  <th style={{ padding: '6px 6px', textAlign: 'right', border: '1px solid #334155' }}>Loading (₹)</th>
                  <th style={{ padding: '6px 6px', textAlign: 'right', border: '1px solid #334155' }}>Unloading (₹)</th>
                  <th style={{ padding: '6px 6px', textAlign: 'right', border: '1px solid #334155' }}>Kharchi (₹)</th>
                  <th style={{ padding: '6px 6px', textAlign: 'right', border: '1px solid #334155' }}>Lump Sum (₹)</th>
                  <th style={{ padding: '6px 6px', textAlign: 'right', border: '1px solid #334155' }}>Cap Short (₹)</th>
                  <th style={{ padding: '6px 6px', textAlign: 'right', border: '1px solid #334155' }}>Other (₹)</th>
                  <th style={{ padding: '6px 6px', textAlign: 'right', border: '1px solid #334155' }}>Total Exp (₹)</th>
                  <th style={{ padding: '6px 6px', textAlign: 'right', border: '1px solid #334155' }}>Net P&L (₹)</th>
                  <th style={{ padding: '6px 6px', textAlign: 'center', border: '1px solid #334155' }}>Margin %</th>
                </tr>
              </thead>
              <tbody>
                {report.map((v, i) => {
                  const isProfit = v.netProfit >= 0;
                  const rowBg = i % 2 === 0 ? '#ffffff' : '#f8fafc';
                  return (
                    <tr key={v.vehicleId || i} style={{ backgroundColor: rowBg, borderBottom: '1px solid #e2e8f0', pageBreakInside: 'avoid' }}>
                      <td style={{ padding: '5px 8px', fontWeight: 'bold', fontFamily: 'monospace', borderRight: '1px solid #e2e8f0' }}>{v.vehicleNumber}</td>
                      <td style={{ padding: '5px 6px', textAlign: 'center', borderRight: '1px solid #e2e8f0' }}>{v.totalTrips}</td>
                      <td style={{ padding: '5px 6px', textAlign: 'right', fontWeight: 'bold', color: '#15803d', borderRight: '1px solid #e2e8f0' }}>{Math.round(v.totalFreightRevenue).toLocaleString('en-IN')}</td>
                      <td style={{ padding: '5px 6px', textAlign: 'right', borderRight: '1px solid #e2e8f0' }}>{Math.round(v.totalDiesel).toLocaleString('en-IN')}</td>
                      <td style={{ padding: '5px 6px', textAlign: 'right', borderRight: '1px solid #e2e8f0' }}>{Math.round(v.totalDriverExpense).toLocaleString('en-IN')}</td>
                      <td style={{ padding: '5px 6px', textAlign: 'right', borderRight: '1px solid #e2e8f0' }}>{Math.round(v.totalEMI).toLocaleString('en-IN')}</td>
                      <td style={{ padding: '5px 6px', textAlign: 'right', borderRight: '1px solid #e2e8f0' }}>{Math.round(v.totalLoading).toLocaleString('en-IN')}</td>
                      <td style={{ padding: '5px 6px', textAlign: 'right', borderRight: '1px solid #e2e8f0' }}>{Math.round(v.totalUnloading).toLocaleString('en-IN')}</td>
                      <td style={{ padding: '5px 6px', textAlign: 'right', borderRight: '1px solid #e2e8f0' }}>{Math.round(v.totalKharchi).toLocaleString('en-IN')}</td>
                      <td style={{ padding: '5px 6px', textAlign: 'right', borderRight: '1px solid #e2e8f0' }}>{Math.round(v.totalLumpSum).toLocaleString('en-IN')}</td>
                      <td style={{ padding: '5px 6px', textAlign: 'right', borderRight: '1px solid #e2e8f0' }}>{Math.round(v.totalCapShort).toLocaleString('en-IN')}</td>
                      <td style={{ padding: '5px 6px', textAlign: 'right', borderRight: '1px solid #e2e8f0' }}>{Math.round(v.totalOther || 0).toLocaleString('en-IN')}</td>
                      <td style={{ padding: '5px 6px', textAlign: 'right', fontWeight: 'bold', color: '#b45309', borderRight: '1px solid #e2e8f0' }}>{Math.round(v.totalExpense).toLocaleString('en-IN')}</td>
                      <td style={{ padding: '5px 6px', textAlign: 'right', fontWeight: 'bold', color: isProfit ? '#15803d' : '#b91c1c', borderRight: '1px solid #e2e8f0' }}>{Math.round(v.netProfit).toLocaleString('en-IN')}</td>
                      <td style={{ padding: '5px 6px', textAlign: 'center', fontWeight: 'bold', color: isProfit ? '#15803d' : '#b91c1c' }}>{v.profitMargin.toFixed(1)}%</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{ backgroundColor: '#f1f5f9', fontWeight: 'bold', borderTop: '2px solid #0f172a', borderBottom: '2px solid #0f172a' }}>
                  <td style={{ padding: '6px 8px', borderRight: '1px solid #cbd5e1' }}>TOTAL FLEET</td>
                  <td style={{ padding: '6px 6px', textAlign: 'center', borderRight: '1px solid #cbd5e1' }}>{totalTripsSum}</td>
                  <td style={{ padding: '6px 6px', textAlign: 'right', color: '#15803d', borderRight: '1px solid #cbd5e1' }}>{Math.round(totalFreightSum).toLocaleString('en-IN')}</td>
                  <td style={{ padding: '6px 6px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}>{Math.round(totalDieselSum).toLocaleString('en-IN')}</td>
                  <td style={{ padding: '6px 6px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}>{Math.round(totalDriverSum).toLocaleString('en-IN')}</td>
                  <td style={{ padding: '6px 6px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}>{Math.round(totalEMISum).toLocaleString('en-IN')}</td>
                  <td style={{ padding: '6px 6px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}>{Math.round(totalLoadingSum).toLocaleString('en-IN')}</td>
                  <td style={{ padding: '6px 6px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}>{Math.round(totalUnloadingSum).toLocaleString('en-IN')}</td>
                  <td style={{ padding: '6px 6px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}>{Math.round(totalKharchiSum).toLocaleString('en-IN')}</td>
                  <td style={{ padding: '6px 6px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}>{Math.round(totalLumpSumSum).toLocaleString('en-IN')}</td>
                  <td style={{ padding: '6px 6px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}>{Math.round(totalCapShortSum).toLocaleString('en-IN')}</td>
                  <td style={{ padding: '6px 6px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}>{Math.round(totalOtherSum).toLocaleString('en-IN')}</td>
                  <td style={{ padding: '6px 6px', textAlign: 'right', color: '#b45309', borderRight: '1px solid #cbd5e1' }}>{Math.round(totalExpensesSum).toLocaleString('en-IN')}</td>
                  <td style={{ padding: '6px 6px', textAlign: 'right', color: totalNetProfitSum >= 0 ? '#15803d' : '#b91c1c', borderRight: '1px solid #cbd5e1' }}>{Math.round(totalNetProfitSum).toLocaleString('en-IN')}</td>
                  <td style={{ padding: '6px 6px', textAlign: 'center', color: totalNetProfitSum >= 0 ? '#15803d' : '#b91c1c' }}>{overallMargin.toFixed(1)}%</td>
                </tr>
              </tfoot>
            </table>

            {/* Footer */}
            <div style={{ marginTop: '16px', paddingTop: '8px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', fontSize: '9px', color: '#94a3b8' }}>
              <span>JB Roadlines ERP • Confidential Financial Document</span>
              <span>All monetary values shown in INR (₹)</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-slate-800">Finance Hub</h1>
        <p className="text-sm text-slate-500 mt-0.5">Financial dashboard, GST invoicing, expense tracking & ledger entries</p>
      </div>

      {/* Tab Bar */}
      <div className="flex gap-1 bg-slate-100 p-1 rounded-xl w-fit">
        {SUB_TABS.map(tab => (
          <button key={tab.key} onClick={() => handleTabChange(tab.key)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all
              ${activeTab === tab.key ? 'bg-white text-brand shadow-sm shadow-black/5' : 'text-slate-500 hover:text-slate-700'}`}>
            <tab.icon size={16} />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && renderOverview()}
      {activeTab === 'profitability' && renderProfitability()}
      {activeTab === 'revenue' && renderRevenueAnalysis()}
      {activeTab === 'add-revenue' && <AddRevenueTab />}
      {activeTab === 'invoices' && renderInvoices()}
      {activeTab === 'expenses' && renderExpensesTab()}
      {activeTab === 'ledger' && renderLedgerTab()}
      {activeTab === 'cc-ledger' && <CCLedgerPage isEmbedded />}

      <ConfirmModal
        open={!!vehicleToDelete}
        onClose={() => setVehicleToDelete(null)}
        onConfirm={handleConfirmDeleteVehicle}
        title="Delete Vehicle Entry"
        message={`Are you sure you want to delete vehicle "${vehicleToDelete?.vehicleNumber || ''}" from the P&L spreadsheet? This action will permanently remove the record.`}
        confirmLabel="Delete Entry"
        loading={deletingVehicle}
      />
    </div>
  );

  // ── TAB: Revenue Analysis ────────────────────────────────────────────────
  function renderRevenueAnalysis() {
    const monthsArr = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const vehicleRev = revReports?.vehicleRevenue || [];
    const plantRev = revReports?.plantRevenue || [];
    const monthlyRev = revReports?.monthlyRevenue || [];

    return (
      <div className="space-y-5">
        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-white rounded-xl border border-slate-200 shadow-sm">
          <div>
            <h3 className="text-sm font-bold text-slate-800">Filter Analysis Period</h3>
            <p className="text-xs text-slate-400">Specify dates to compute completed trip freight totals</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-500">From</label>
              <input type="date" value={revFrom} onChange={e => setRevFrom(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none bg-white text-slate-700" />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-500">To</label>
              <input type="date" value={revTo} onChange={e => setRevTo(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none bg-white text-slate-700" />
            </div>
            {(revFrom || revTo) && (
              <button onClick={() => { setRevFrom(''); setRevTo(''); }}
                className="text-xs text-red-500 hover:underline">Clear</button>
            )}
          </div>
        </div>

        {/* Aggregate KPI */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <KPICard
            label="Total Freight Revenue"
            value={formatCurrency(plantRev.reduce((sum, p) => sum + p.revenue, 0))}
            icon={TrendingUp}
            color="text-green-600"
            loading={revReportsLoading}
            sub="Completed trips only"
          />
          <KPICard
            label="Total Completed Trips"
            value={plantRev.reduce((sum, p) => sum + p.tripCount, 0)}
            icon={Truck}
            color="text-blue-600"
            loading={revReportsLoading}
            sub="Aggregated trips count"
          />
          <KPICard
            label="Average Freight per Trip"
            value={(() => {
              const trips = plantRev.reduce((sum, p) => sum + p.tripCount, 0);
              const total = plantRev.reduce((sum, p) => sum + p.revenue, 0);
              return trips > 0 ? formatCurrency(total / trips) : '₹0';
            })()}
            icon={IndianRupee}
            color="text-indigo-650"
            loading={revReportsLoading}
            sub="Overall average"
          />
        </div>

        {/* Grid Lists */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Vehicle Revenue Table */}
          <div className="lg:col-span-2 card p-0 border border-slate-200 overflow-hidden bg-white">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Vehicle Revenue Performance</h4>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-brand/10 text-brand">{vehicleRev.length} Active Vehicle(s)</span>
            </div>
            {revReportsLoading ? (
              <div className="p-8 space-y-2">{[...Array(3)].map((_, i) => <div key={i} className="h-8 bg-slate-100 rounded animate-pulse" />)}</div>
            ) : vehicleRev.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 border-b border-slate-100 text-slate-600 font-semibold">
                    <tr>
                      <th className="px-4 py-2.5">Vehicle Registration</th>
                      <th className="px-4 py-2.5">Type/Model</th>
                      <th className="px-4 py-2.5 text-center">Completed Trips</th>
                      <th className="px-4 py-2.5 text-right">Freight Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {vehicleRev.map(v => (
                      <tr key={v._id} className="hover:bg-slate-50 transition">
                        <td className="px-4 py-2.5 font-mono font-bold text-brand">{v.registrationNumber}</td>
                        <td className="px-4 py-2.5 text-slate-650 capitalize">{v.vehicleType || '—'} {v.make ? `(${v.make})` : ''}</td>
                        <td className="px-4 py-2.5 text-center font-semibold text-slate-700">{v.tripCount}</td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-slate-800">{formatCurrency(v.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-10 text-center text-xs text-slate-400">No vehicle revenue data compiled for this period.</div>
            )}
          </div>

          {/* Plant & Monthly stacked */}
          <div className="space-y-5">
            {/* Plant Revenue Table */}
            <div className="card p-0 border border-slate-200 overflow-hidden bg-white">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-100">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Revenue by Pickup Plant</h4>
              </div>
              {revReportsLoading ? (
                <div className="p-4 space-y-2">{[...Array(2)].map((_, i) => <div key={i} className="h-8 bg-slate-100 rounded animate-pulse" />)}</div>
              ) : plantRev.length > 0 ? (
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 border-b border-slate-100 text-slate-600 font-semibold">
                    <tr>
                      <th className="px-4 py-2">Plant Name</th>
                      <th className="px-4 py-2 text-center">Trips</th>
                      <th className="px-4 py-2 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {plantRev.map(p => (
                      <tr key={p._id} className="hover:bg-slate-50/50 transition">
                        <td className="px-4 py-2.5 font-semibold text-slate-700">{p.plantName || 'Unknown Origin'}</td>
                        <td className="px-4 py-2.5 text-center font-medium text-slate-650">{p.tripCount}</td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-slate-800">{formatCurrency(p.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="p-6 text-center text-xs text-slate-400">No plant revenue data compiled.</div>
              )}
            </div>

            {/* Monthly Revenue Table */}
            <div className="card p-0 border border-slate-200 overflow-hidden bg-white">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-100">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Revenue by Month</h4>
              </div>
              {revReportsLoading ? (
                <div className="p-4 space-y-2">{[...Array(2)].map((_, i) => <div key={i} className="h-8 bg-slate-100 rounded animate-pulse" />)}</div>
              ) : monthlyRev.length > 0 ? (
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 border-b border-slate-100 text-slate-600 font-semibold">
                    <tr>
                      <th className="px-4 py-2">Period</th>
                      <th className="px-4 py-2 text-center">Trips</th>
                      <th className="px-4 py-2 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthlyRev.map((m, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/50 transition">
                        <td className="px-4 py-2.5 font-semibold text-slate-700">
                          {monthsArr[m.month - 1]} {m.year}
                        </td>
                        <td className="px-4 py-2.5 text-center font-medium text-slate-650">{m.tripCount}</td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-slate-800">{formatCurrency(m.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="p-6 text-center text-xs text-slate-400">No monthly revenue data compiled.</div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }
}
