import { useState, useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDrivers, useDriverDashboardSummary, useDriverReports, usePlants } from '@hooks/useData';
import { useAuth } from '@hooks/useAuth';
import { formatDate, daysUntil, isExpired, formatCurrency, getFullFileUrl } from '@utils';
import DriverFormModal from './DriverFormModal';
import ExpiryBadge from '@components/alerts/ExpiryBadge';
import DriverAvatar from '@components/shared/DriverAvatar';
import {
  Plus, Search, Eye, User, Phone, IdCard, Truck,
  Star, AlertTriangle, Clock, X, DollarSign, FileText,
  Printer, Download, Calendar, ArrowRight, ArrowUpRight, ArrowDownRight,
  Building,
} from 'lucide-react';
import Pagination from '@components/shared/Pagination';

const STATUS_COLORS = {
  available: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  on_trip:   'bg-blue-500/10 text-blue-400 border-blue-500/20',
  on_leave:  'bg-amber-500/10 text-amber-400 border-amber-500/20',
  inactive:  'bg-slate-500/10 text-slate-400 border-slate-500/20',
};

const MONTHS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

const YEARS = [2024, 2025, 2026, 2027];

const REPORT_TYPES = [
  { value: 'settlement',     label: 'Monthly Settlement Report' },
  { value: 'ledger',         label: 'Driver Ledger Report' },
  { value: 'advance',        label: 'Driver Advance Report' },
  { value: 'expense',        label: 'Driver Expense Report' },
  { value: 'salary_payable', label: 'Salary Payable Report' },
  { value: 'outstanding',    label: 'Outstanding Balance Report' },
];

export default function DriversPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('roster'); // 'roster', 'salary_dashboard', 'reports'

  // Roster parameters
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [plantFilter, setPlantFilter] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editDriver, setEditDriver] = useState(null);
  const [page, setPage] = useState(1);

  // Salary dashboard parameters
  const [dashMonth, setDashMonth] = useState(new Date().getMonth() + 1);
  const [dashYear, setDashYear] = useState(new Date().getFullYear());

  // Reports parameters
  const [reportType, setReportType] = useState('settlement');
  const [reportDriverId, setReportDriverId] = useState('');
  const [reportMonth, setReportMonth] = useState(new Date().getMonth() + 1);
  const [reportYear, setReportYear] = useState(new Date().getFullYear());

  // Queries
  const { data: plantsResp } = usePlants();
  const plantsList = plantsResp?.data || [];

  const { data: rosterResponse, isLoading: rosterLoading } = useDrivers({
    limit: 500,
    search: activeTab === 'roster' ? search : undefined,
    status: activeTab === 'roster' && status ? status : undefined,
  });
  const drivers = rosterResponse?.data || [];

  const filteredDrivers = useMemo(() => {
    let list = drivers;
    if (plantFilter) {
      const filterLow = plantFilter.toLowerCase();
      list = list.filter(d => {
        const p = (d.assignedPlant || d.currentVehicle?.currentLocation || d.currentVehicle?.plant || '').toLowerCase();
        if (filterLow === 'unassigned') {
          return !p;
        }
        return p.includes(filterLow);
      });
    }
    return list;
  }, [drivers, plantFilter]);

  const DRIVERS_PER_PAGE = 15;
  const totalPages = Math.ceil(filteredDrivers.length / DRIVERS_PER_PAGE) || 1;
  const paginatedDrivers = filteredDrivers.slice((page - 1) * DRIVERS_PER_PAGE, page * DRIVERS_PER_PAGE);

  const { data: dashboardResponse, isLoading: dashboardLoading } = useDriverDashboardSummary({
    month: dashMonth,
    year: dashYear,
  });
  const dashData = dashboardResponse?.data || [];

  const { data: reportsResponse, isLoading: reportsLoading } = useDriverReports({
    reportType,
    driverId: reportDriverId || undefined,
    month: reportMonth,
    year: reportYear,
  });
  const reportsData = reportsResponse?.data || [];

  const canEdit = ['admin', 'superadmin', 'accountant', 'manager'].includes(user?.role);

  const handleAdd = useCallback(() => {
    setEditDriver(null);
    setShowModal(true);
  }, []);

  const handleEdit = useCallback((d) => {
    setEditDriver(d);
    setShowModal(true);
  }, []);

  const handleCloseModal = useCallback(() => {
    setShowModal(false);
    setEditDriver(null);
  }, []);

  const handlePhoneCall = (phone) => {
    window.open(`tel:${phone}`, '_self');
  };

  const handlePrint = () => {
    window.print();
  };

  // Count expiring licenses
  const expiringCount = useMemo(() => {
    return drivers.filter(d => {
      const days = daysUntil(d.licenseExpiryDate);
      return days !== null && days <= 30;
    }).length;
  }, [drivers]);

  const expiredCount = useMemo(() => {
    return drivers.filter(d => isExpired(d.licenseExpiryDate)).length;
  }, [drivers]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-surface-100">Driver Management & Payroll</h1>
          <p className="text-sm text-surface-400 mt-0.5">Track drivers, license validity, settlements, advances & reports</p>
        </div>
        {canEdit && activeTab === 'roster' && (
          <button onClick={handleAdd} className="btn btn-primary btn-sm flex items-center gap-1.5">
            <Plus size={16} /> Add Driver
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-surface-700/50 overflow-x-auto">
        <button
          onClick={() => setActiveTab('roster')}
          className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap
            ${activeTab === 'roster' ? 'border-brand text-brand bg-brand/5' : 'border-transparent text-surface-400 hover:text-surface-100'}`}
        >
          <User size={16} /> Driver Roster
        </button>
        <button
          onClick={() => setActiveTab('salary_dashboard')}
          className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap
            ${activeTab === 'salary_dashboard' ? 'border-brand text-brand bg-brand/5' : 'border-transparent text-surface-400 hover:text-surface-100'}`}
        >
          <DollarSign size={16} /> Salary Dashboard
        </button>
        <button
          onClick={() => setActiveTab('reports')}
          className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap
            ${activeTab === 'reports' ? 'border-brand text-brand bg-brand/5' : 'border-transparent text-surface-400 hover:text-surface-100'}`}
        >
          <FileText size={16} /> Driver Reports
        </button>
      </div>

      {/* Roster Tab */}
      {activeTab === 'roster' && (
        <div className="space-y-4">
          {/* License Alerts */}
          {(expiringCount > 0 || expiredCount > 0) && (
            <div className="flex flex-wrap gap-2">
              {expiredCount > 0 && (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 border border-red-500/20">
                  <AlertTriangle size={14} className="text-red-400" />
                  <span className="text-xs font-semibold text-red-400">{expiredCount} license{expiredCount !== 1 ? 's' : ''} expired</span>
                </div>
              )}
              {expiringCount > 0 && (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 border border-red-500/20">
                  <Clock size={14} className="text-red-400" />
                  <span className="text-xs font-semibold text-red-400">{expiringCount} expiring within 30 days</span>
                </div>
              )}
            </div>
          )}

          {/* Filters Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-surface-400" />
              <input type="text" value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Search by name, phone, license..."
                className="w-full pl-9 pr-8 py-2 text-sm border border-surface-700/60 rounded-lg bg-surface-800 text-surface-100 focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition" />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-surface-400 hover:text-surface-200">
                  <X size={14} />
                </button>
              )}
            </div>
            <select value={status} onChange={e => setStatus(e.target.value)}
              className="text-sm border border-surface-700/60 rounded-lg px-3 py-2 bg-surface-800 text-surface-100 focus:ring-2 focus:ring-brand/20 outline-none">
              <option value="">All Statuses</option>
              <option value="available">Available</option>
              <option value="on_trip">On Trip</option>
              <option value="on_leave">On Leave</option>
              <option value="inactive">Inactive</option>
            </select>
            <select value={plantFilter} onChange={e => { setPlantFilter(e.target.value); setPage(1); }}
              className="text-sm border border-surface-700/60 rounded-lg px-3 py-2 bg-surface-800 text-surface-100 focus:ring-2 focus:ring-brand/20 outline-none max-w-xs truncate">
              <option value="">All Plants</option>
              {plantsList.map(p => (
                <option key={p._id || p.name} value={p.name}>{p.name}</option>
              ))}
              <option value="unassigned">Unassigned Drivers</option>
            </select>
          </div>

          {/* Grid Loading */}
          {rosterLoading && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="card p-5 animate-pulse">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-12 h-12 rounded-full bg-slate-200" />
                    <div className="flex-1"><div className="h-4 bg-slate-200 rounded w-2/3 mb-2" /><div className="h-3 bg-slate-100 rounded w-1/2" /></div>
                  </div>
                  <div className="space-y-2">
                    <div className="h-3 bg-slate-100 rounded w-3/4" />
                    <div className="h-3 bg-slate-100 rounded w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Empty */}
          {!rosterLoading && drivers.length === 0 && (
            <div className="card py-16 text-center">
              <User size={48} className="mx-auto text-slate-300 mb-4" />
              <h3 className="text-lg font-semibold text-slate-600 mb-1">No Drivers Found</h3>
              <p className="text-sm text-slate-400 mb-4">
                {search || status ? 'Try adjusting your filters.' : 'Start by hiring your first driver.'}
              </p>
              {canEdit && (
                <button onClick={handleAdd} className="btn btn-primary btn-sm inline-flex items-center gap-1.5">
                  <Plus size={16} /> Hire First Driver
                </button>
              )}
            </div>
          )}

          {/* Grid list */}
          {!rosterLoading && drivers.length > 0 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {paginatedDrivers.map((d) => {
                const licenseExpired = isExpired(d.licenseExpiryDate);
                const licenseDays = daysUntil(d.licenseExpiryDate);
                const isWarning = !licenseExpired && licenseDays !== null && licenseDays <= 30;

                return (
                  <div key={d._id}
                    className={`card p-5 hover:shadow-xl hover:-translate-y-1 transition-all duration-300 ease-out group relative overflow-hidden hover:ring-1 hover:ring-brand/20
                      ${(licenseExpired || isWarning) ? 'border-red-500/30' : ''}`}>
                    {/* Expiry indicator line */}
                    {(licenseExpired || isWarning) && (
                      <div className={`absolute top-0 left-0 right-0 h-1 bg-red-500`} />
                    )}

                    {/* Avatar + Info */}
                    <div className="flex items-start gap-3 mb-4">
                      <DriverAvatar
                        photoUrl={d.documents?.driverPhoto?.fileUrl || d.photo}
                        name={d.name}
                        size="lg"
                        borderClass="border border-surface-700/50"
                      />
                      <div className="min-w-0 flex-1">
                        <Link to={`/drivers/${d._id}`}
                          className="text-sm font-bold text-surface-100 hover:text-brand transition truncate block">
                          {d.name}
                        </Link>
                        <p className="text-xs text-surface-400 font-mono">{d.employeeId || '—'}</p>
                      </div>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${STATUS_COLORS[d.status] || STATUS_COLORS.inactive}`}>
                        {d.status.replace('_', ' ')}
                      </span>
                    </div>

                    {/* Plant badge */}
                    <div className="mb-3">
                      {(d.assignedPlant || d.currentVehicle?.currentLocation || d.currentVehicle?.plant) ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-surface-700/60 text-surface-200 border border-surface-600/40">
                          <Building size={11} className="text-brand" />
                          {d.assignedPlant || d.currentVehicle?.currentLocation || d.currentVehicle?.plant}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-surface-700/30 text-surface-400 border border-surface-700">
                          <Building size={11} className="text-surface-500" />
                          Unassigned Plant
                        </span>
                      )}
                    </div>

                    {/* Info rows */}
                    <div className="space-y-2 mb-4">
                      <div className="flex items-center gap-2 text-xs text-surface-400">
                        <Phone size={12} className="text-surface-500 shrink-0" />
                        <button onClick={() => handlePhoneCall(d.phone)}
                          className="text-brand hover:underline font-mono">{d.phone}</button>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-surface-400">
                        <IdCard size={12} className="text-surface-500 shrink-0" />
                        <span className="font-mono">{d.licenseNumber}</span>
                        <span className="text-surface-400">({d.licenseType})</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-surface-400">
                        <Clock size={12} className="text-surface-500 shrink-0" />
                        <span>Expiry: {formatDate(d.licenseExpiryDate)}</span>
                        <ExpiryBadge expiryDate={d.licenseExpiryDate} />
                      </div>
                      <div className="flex items-center gap-2 text-xs text-surface-400">
                        <Truck size={12} className="text-surface-500 shrink-0" />
                        {d.currentVehicle ? (
                          <span className="font-mono font-medium text-surface-200">{d.currentVehicle.registrationNumber}</span>
                        ) : (
                          <span className="text-surface-400 italic">Unassigned</span>
                        )}
                      </div>
                    </div>

                    {/* Stats row */}
                    <div className="flex items-center justify-between pt-3 border-t border-surface-700/50">
                      <div className="flex items-center gap-1 text-xs">
                        <Star size={12} className="text-amber-400" />
                        <span className="font-bold text-surface-200">{d.rating ? d.rating.toFixed(1) : '—'}</span>
                      </div>
                      <div className="text-xs text-surface-400">
                        {d.totalTrips || 0} trips
                      </div>
                      <div className="flex items-center gap-1">
                        <Link to={`/drivers/${d._id}`}
                          className="p-1.5 rounded-lg hover:bg-brand/10 text-brand transition-transform duration-300 hover:scale-110" title="View Details">
                          <Eye size={15} />
                        </Link>
                        {canEdit && (
                          <button onClick={() => handleEdit(d)}
                            className="text-xs font-medium text-surface-400 hover:text-brand px-1.5 py-0.5 rounded transition">
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <Pagination
              currentPage={page}
              totalPages={totalPages}
              totalEntries={drivers.length}
              onPageChange={setPage}
              entityLabel="driver(s)"
            />
          </div>
          )}
        </div>
      )}

      {/* Salary Dashboard Tab */}
      {activeTab === 'salary_dashboard' && (
        <div className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-surface-700/50">
            <h3 className="text-sm font-semibold text-surface-100">Driver Payroll & Settlement Summary</h3>
            {/* Period Filters */}
            <div className="flex items-center gap-2">
              <select value={dashMonth} onChange={e => setDashMonth(Number(e.target.value))}
                className="text-xs border border-surface-700/60 rounded px-2.5 py-1.5 bg-surface-800 text-surface-100 outline-none">
                {MONTHS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
              <select value={dashYear} onChange={e => setDashYear(Number(e.target.value))}
                className="text-xs border border-surface-700/60 rounded px-2.5 py-1.5 bg-surface-800 text-surface-100 outline-none">
                {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
          </div>

          {dashboardLoading ? (
            <div className="flex justify-center py-12">
              <div className="w-8 h-8 border-2 border-brand border-t-transparent rounded-full animate-spin" />
            </div>
          ) : dashData.length === 0 ? (
            <div className="text-center py-12 text-surface-400 text-sm">
              No payroll data found for the selected period.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table w-full text-xs text-left">
                <thead>
                  <tr className="bg-surface-800">
                    <th className="p-3 font-semibold text-surface-400">Driver</th>
                    <th className="p-3 font-semibold text-surface-400">Plant</th>
                    <th className="p-3 font-semibold text-surface-400 text-right">Base Salary</th>
                    <th className="p-3 font-semibold text-surface-400 text-right">Daily Allowance</th>
                    <th className="p-3 font-semibold text-surface-400 text-right">Incentive</th>
                    <th className="p-3 font-semibold text-surface-400 text-right">Loading Adv</th>
                    <th className="p-3 font-semibold text-surface-400 text-right">Unloading Adv</th>
                    <th className="p-3 font-semibold text-surface-400 text-right">Kharchi</th>
                    <th className="p-3 font-semibold text-surface-400 text-right">Personal Adv</th>
                    <th className="p-3 font-semibold text-surface-400 text-right">Total Deductions</th>
                    <th className="p-3 font-semibold text-surface-400 text-right">Net Salary Payable</th>
                    <th className="p-3 font-semibold text-surface-400 text-right">Outstanding Bal</th>
                    <th className="p-3 font-semibold text-surface-400 text-center">Status</th>
                    <th className="p-3 font-semibold text-surface-400 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-700/50">
                  {dashData.map(row => (
                    <tr key={row._id} className="hover:bg-surface-700/30">
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <DriverAvatar
                            photoUrl={row.documents?.driverPhoto?.fileUrl || row.photo}
                            name={row.name}
                            size="sm"
                            borderClass="border border-surface-700/50"
                          />
                          <div>
                            <Link to={`/drivers/${row._id}`} className="font-semibold text-surface-100 hover:text-brand transition block">
                              {row.name}
                            </Link>
                            <span className="text-[10px] text-surface-400 font-mono">{row.employeeId}</span>
                          </div>
                        </div>
                      </td>
                      <td className="p-3">
                        <span className="text-xs text-surface-300">
                          {row.assignedPlant || <span className="text-surface-500 italic">Unassigned</span>}
                        </span>
                      </td>
                      <td className="p-3 text-right font-medium text-surface-200">{formatCurrency(row.salaryBase || 20000)}</td>
                      <td className="p-3 text-right font-medium text-emerald-400">+{formatCurrency(row.dailyAllowance || 100)}/d</td>
                      <td className="p-3 text-right font-medium text-green-600">+{formatCurrency(row.incentive)}</td>
                      <td className="p-3 text-right font-medium text-red-500">-{formatCurrency(row.loadingCharges)}</td>
                      <td className="p-3 text-right font-medium text-red-500">-{formatCurrency(row.unloadingCharges)}</td>
                      <td className="p-3 text-right font-medium text-red-500">-{formatCurrency(row.kharchi)}</td>
                      <td className="p-3 text-right font-medium text-red-500">-{formatCurrency(row.advances)}</td>
                      <td className="p-3 text-right font-bold text-red-600">{formatCurrency(row.totalDeductions)}</td>
                      <td className="p-3 text-right font-extrabold text-brand">{formatCurrency(row.finalSalaryPayable)}</td>
                      <td className={`p-3 text-right font-extrabold ${row.outstandingBalance >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                        {formatCurrency(row.outstandingBalance)}
                      </td>
                      <td className="p-3 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold
                          ${row.isSettled ? 'bg-green-500/10 text-green-400 border border-green-500/20' : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'}`}>
                          {row.isSettled ? 'Settled' : 'Pending'}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => navigate(`/drivers/${row._id}?tab=settlements`)}
                            className="btn btn-secondary btn-xs flex items-center gap-1 text-[10px]"
                          >
                            <DollarSign size={11} /> Settle
                          </button>
                          <button
                            onClick={() => navigate(`/drivers/${row._id}?tab=ledger`)}
                            className="btn btn-secondary btn-xs flex items-center gap-1 text-[10px]"
                          >
                            <Eye size={11} /> Ledger
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Reports Tab */}
      {activeTab === 'reports' && (
        <div className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-surface-700/50">
            <div className="flex items-center gap-2">
              <FileText size={18} className="text-brand" />
              <h3 className="text-sm font-semibold text-surface-100">Driver Financial & Settlement Reports</h3>
            </div>
            {/* Action buttons */}
            <div className="flex items-center gap-2">
              <button onClick={handlePrint} className="btn btn-secondary btn-xs flex items-center gap-1.5">
                <Printer size={13} /> Print
              </button>
            </div>
          </div>

          {/* Filters Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-surface-800 border border-surface-700/50 p-4 rounded-xl">
            {/* Report Type */}
            <div>
              <label className="block text-[11px] font-semibold text-surface-400 uppercase mb-1">Report Type</label>
              <select value={reportType} onChange={e => setReportType(e.target.value)}
                className="w-full text-xs border border-surface-700/60 rounded p-2 bg-surface-800 text-surface-100 outline-none">
                {REPORT_TYPES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </div>

            {/* Driver Filter */}
            {['ledger', 'advance', 'expense', 'settlement'].includes(reportType) && (
              <div>
                <label className="block text-[11px] font-semibold text-surface-400 uppercase mb-1">Filter Driver</label>
                <select value={reportDriverId} onChange={e => setReportDriverId(e.target.value)}
                  className="w-full text-xs border border-surface-700/60 rounded p-2 bg-surface-800 text-surface-100 outline-none">
                  <option value="">All Drivers</option>
                  {drivers.map(d => <option key={d._id} value={d._id}>{d.name}</option>)}
                </select>
              </div>
            )}

            {/* Month */}
            {reportType !== 'outstanding' && (
              <div>
                <label className="block text-[11px] font-semibold text-surface-400 uppercase mb-1">Month</label>
                <select value={reportMonth} onChange={e => setReportMonth(Number(e.target.value))}
                  className="w-full text-xs border border-surface-700/60 rounded p-2 bg-surface-800 text-surface-100 outline-none">
                  {MONTHS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
            )}

            {/* Year */}
            {reportType !== 'outstanding' && (
              <div>
                <label className="block text-[11px] font-semibold text-surface-400 uppercase mb-1">Year</label>
                <select value={reportYear} onChange={e => setReportYear(Number(e.target.value))}
                  className="w-full text-xs border border-surface-700/60 rounded p-2 bg-surface-800 text-surface-100 outline-none">
                  {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
            )}
          </div>

          {/* Report Display */}
          {reportsLoading ? (
            <div className="flex justify-center py-12">
              <div className="w-8 h-8 border-2 border-brand border-t-transparent rounded-full animate-spin" />
            </div>
          ) : reportsData.length === 0 ? (
            <div className="text-center py-12 text-surface-400 text-sm">
              No report data matching filters.
            </div>
          ) : (
            <div className="overflow-x-auto border border-surface-700/50 rounded-lg bg-surface-800">
              {/* Settlement Report */}
              {reportType === 'settlement' && (
                <table className="table w-full text-xs text-left">
                  <thead className="bg-surface-800 border-b border-surface-700/50">
                    <tr>
                      <th className="p-3 font-semibold text-surface-400">Month/Year</th>
                      <th className="p-3 font-semibold text-surface-400">Driver</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Base Salary</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Incentive</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Loading Charges</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Unloading Charges</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Kharchi</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Advances</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Total Earnings</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Total Deductions</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Salary Payable</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-700/50">
                    {reportsData.map(row => (
                      <tr key={row._id} className="hover:bg-surface-700/30">
                        <td className="p-3 font-medium text-surface-200">{MONTHS[row.month - 1]?.label} {row.year}</td>
                        <td className="p-3">
                          <span className="font-semibold text-surface-100">{row.driver?.name}</span>
                          <span className="text-[10px] text-surface-400 block font-mono">{row.driver?.employeeId}</span>
                        </td>
                        <td className="p-3 text-right font-medium text-surface-200">{formatCurrency(row.baseSalary)}</td>
                        <td className="p-3 text-right font-medium text-green-600">+{formatCurrency(row.incentive)}</td>
                        <td className="p-3 text-right font-medium text-red-500">-{formatCurrency(row.loadingCharges)}</td>
                        <td className="p-3 text-right font-medium text-red-500">-{formatCurrency(row.unloadingCharges)}</td>
                        <td className="p-3 text-right font-medium text-red-500">-{formatCurrency(row.kharchi)}</td>
                        <td className="p-3 text-right font-medium text-red-500">-{formatCurrency(row.advances)}</td>
                        <td className="p-3 text-right font-bold text-surface-100">{formatCurrency(row.totalEarnings)}</td>
                        <td className="p-3 text-right font-bold text-red-600">{formatCurrency(row.totalDeductions)}</td>
                        <td className="p-3 text-right font-extrabold text-surface-100">{formatCurrency(row.finalSalaryPayable)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {/* Ledger Report */}
              {reportType === 'ledger' && (
                <table className="table w-full text-xs text-left">
                  <thead className="bg-surface-800 border-b border-surface-700/50">
                    <tr>
                      <th className="p-3 font-semibold text-surface-400">Date</th>
                      <th className="p-3 font-semibold text-surface-400">Driver</th>
                      <th className="p-3 font-semibold text-surface-400">Category</th>
                      <th className="p-3 font-semibold text-surface-400">Description</th>
                      <th className="p-3 font-semibold text-surface-400 text-center">Type</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-700/50">
                    {reportsData.map(row => (
                      <tr key={row._id} className="hover:bg-surface-700/30">
                        <td className="p-3 text-surface-400">{formatDate(row.transactionDate || row.date || row.createdAt)}</td>
                        <td className="p-3">
                          <span className="font-semibold text-surface-100">{row.driver?.name}</span>
                          <span className="text-[10px] text-surface-400 block font-mono">{row.driver?.employeeId}</span>
                        </td>
                        <td className="p-3">
                          <span className="inline-block px-2 py-0.5 rounded bg-surface-700/50 text-surface-200 font-medium uppercase text-[10px]">
                            {row.entryType?.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="p-3 text-surface-200 max-w-sm truncate">{row.description}</td>
                        <td className="p-3 text-center">
                          <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] font-extrabold capitalize
                            ${row.type === 'credit' ? 'bg-green-500/10 text-green-400 border border-green-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'}`}>
                            {row.type === 'credit' ? <ArrowDownRight size={10} /> : <ArrowUpRight size={10} />}
                            {row.type}
                          </span>
                        </td>
                        <td className={`p-3 text-right font-bold ${row.type === 'credit' ? 'text-green-600' : 'text-red-500'}`}>
                          {row.type === 'credit' ? '+' : '-'}{formatCurrency(row.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {/* Advance & Expense Reports */}
              {['advance', 'expense'].includes(reportType) && (
                <table className="table w-full text-xs text-left">
                  <thead className="bg-surface-800 border-b border-surface-700/50">
                    <tr>
                      <th className="p-3 font-semibold text-surface-400">Date</th>
                      <th className="p-3 font-semibold text-surface-400">Driver</th>
                      <th className="p-3 font-semibold text-surface-400">Category</th>
                      <th className="p-3 font-semibold text-surface-400">Description</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-700/50">
                    {reportsData.map(row => (
                      <tr key={row._id} className="hover:bg-surface-700/30">
                        <td className="p-3 text-surface-400">{formatDate(row.transactionDate || row.date || row.createdAt)}</td>
                        <td className="p-3">
                          <span className="font-semibold text-surface-100">{row.driver?.name}</span>
                          <span className="text-[10px] text-surface-400 block font-mono">{row.driver?.employeeId}</span>
                        </td>
                        <td className="p-3">
                          <span className="inline-block px-2 py-0.5 rounded bg-surface-700/50 text-surface-200 font-medium uppercase text-[10px]">
                            {row.entryType?.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="p-3 text-surface-200 max-w-sm truncate">{row.description}</td>
                        <td className="p-3 text-right font-bold text-red-500">-{formatCurrency(row.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {/* Salary Payable / Outstanding Reports */}
              {['salary_payable', 'outstanding'].includes(reportType) && (
                <table className="table w-full text-xs text-left">
                  <thead className="bg-surface-800 border-b border-surface-700/50">
                    <tr>
                      <th className="p-3 font-semibold text-surface-400">Driver</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Salary (Base)</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Loading Charges Given</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Unloading Charges Given</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Kharchi Given</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Advances Given</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Other Expenses</th>
                      <th className="p-3 font-semibold text-surface-400 text-right">Outstanding Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-700/50">
                    {reportsData.map(row => (
                      <tr key={row.driver?._id} className="hover:bg-surface-700/30">
                        <td className="p-3">
                          <span className="font-semibold text-surface-100">{row.driver?.name}</span>
                          <span className="text-[10px] text-surface-400 block font-mono">{row.driver?.employeeId}</span>
                        </td>
                        <td className="p-3 text-right font-medium text-surface-200">{formatCurrency(row.driver?.salary?.base || 0)}</td>
                        <td className="p-3 text-right text-red-500">-{formatCurrency(row.loadingTotal)}</td>
                        <td className="p-3 text-right text-red-500">-{formatCurrency(row.unloadingTotal)}</td>
                        <td className="p-3 text-right text-red-500">-{formatCurrency(row.kharchiTotal)}</td>
                        <td className="p-3 text-right text-red-500">-{formatCurrency(row.advanceTotal)}</td>
                        <td className="p-3 text-right text-red-500">-{formatCurrency(row.otherTotal)}</td>
                        <td className={`p-3 text-right font-extrabold ${row.outstandingBalance >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                          {formatCurrency(row.outstandingBalance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}

      <DriverFormModal open={showModal} onClose={handleCloseModal} driver={editDriver} />
    </div>
  );
}
