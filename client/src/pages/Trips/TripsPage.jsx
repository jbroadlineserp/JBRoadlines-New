import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTrips, useUpdateTripStatus, useDeleteTrip, useBulkDeleteTrips } from '@hooks/useTrips';
import { useAuth } from '@hooks/useAuth';
import { useVehicles, useDrivers, usePlants, useFreightRates } from '@hooks/useData';
import { formatDate, formatCurrency, formatStatus, getStatusBadgeClass, safe } from '@utils';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import {
  Plus, Search, Eye, ChevronDown, Download, Filter, X,
  Truck, MapPin, Calendar, IndianRupee, ArrowUpDown,
  CheckCircle, Clock, AlertTriangle, FileText,
  ChevronLeft, ChevronRight, Trash2, Edit2,
} from 'lucide-react';

// Extracts just the application number portion from a full trip number.
// e.g. 'JBR-TRIP-202609-0598' → '0598'  |  fallback to the full string.
const getAppNumber = (tripNumber) => {
  if (!tripNumber) return '—';
  const parts = tripNumber.split('-');
  return parts[parts.length - 1] || tripNumber;
};

// Generates a compact pagination list with ellipsis, e.g. [1, 2, 3, 4, 5, '...', 62]
const getPaginationRange = (current, total) => {
  if (!total || total <= 1) return [];
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  if (current <= 4) {
    return [1, 2, 3, 4, 5, '...', total];
  }
  if (current >= total - 3) {
    return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, '...', current - 1, current, current + 1, '...', total];
};

const STATUS_TABS = [
  { key: '',              label: 'All',        color: 'bg-slate-100 text-slate-700' },
  { key: 'active',        label: 'Active',      color: 'bg-amber-100 text-amber-700' },
  { key: 'completed',     label: 'Delivered',   color: 'bg-green-100 text-green-700' },
  { key: 'billed',        label: 'Billed',      color: 'bg-blue-100 text-blue-700' },
  { key: 'cancelled',     label: 'Cancelled',   color: 'bg-red-100 text-red-700' },
];

const STATUS_FLOW = ['scheduled', 'loading', 'in_transit', 'unloading', 'completed', 'cancelled'];

const NEXT_STATUS = {
  scheduled:  { label: 'Start Loading',  value: 'loading',    icon: CheckCircle },
  loading:    { label: 'In Transit',     value: 'in_transit', icon: Truck },
  in_transit: { label: 'Arrived',        value: 'unloading',  icon: MapPin },
  unloading:  { label: 'Complete Trip',  value: 'completed',  icon: CheckCircle },
};

const PER_PAGE = 15;

export default function TripsPage() {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  
  // Custom filter states
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [driverFilter, setDriverFilter] = useState('');
  const [plantFilter, setPlantFilter] = useState('');
  const [destinationFilter, setDestinationFilter] = useState('');
  const [appNumberFilter, setAppNumberFilter] = useState('');

  const [showFilters, setShowFilters] = useState(false);
  const [sortField, setSortField] = useState('createdAt');
  const [sortDir, setSortDir] = useState('desc');
  const [statusDropdownId, setStatusDropdownId] = useState(null);
  const [page, setPage] = useState(1);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportDate, setExportDate] = useState(new Date().toISOString().slice(0, 10));
  const [exportPlant, setExportPlant] = useState('');
  const [exportingPDF, setExportingPDF] = useState(false);

  const updateStatusMutation = useUpdateTripStatus();
  const deleteTripMutation = useDeleteTrip();
  const bulkDeleteMutation = useBulkDeleteTrips();
  const [deletingTripId, setDeletingTripId] = useState(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingTripNumber, setDeletingTripNumber] = useState('');

  // Bulk Selection States
  const [selectedTripIds, setSelectedTripIds] = useState([]);
  const [confirmBulkDeleteOpen, setConfirmBulkDeleteOpen] = useState(false);

  // Fetch dropdown data for filters
  const { data: vehiclesData } = useVehicles({ limit: 200 });
  const { data: driversData } = useDrivers({ limit: 200 });
  const { data: plantsData } = usePlants({ all: 'true' });
  const { data: ratesData } = useFreightRates({ all: 'true' });

  const vehicles = vehiclesData?.data || [];
  const drivers = driversData?.data || [];
  const plants = plantsData?.data || [];
  const rates = ratesData?.data || [];

  const filterParams = useMemo(() => {
    const p = { search: search || undefined, sort: `${sortDir === 'desc' ? '-' : ''}${sortField}`, page, limit: PER_PAGE };
    if (statusTab === 'active') {
      p.status = 'loading,in_transit,unloading';
    } else if (statusTab === 'billed') {
      p.hasInvoice = 'true';
    } else if (statusTab) {
      p.status = statusTab;
    }
    if (dateFrom) p.dateFrom = dateFrom;
    if (dateTo) p.dateTo = dateTo;
    if (vehicleFilter) p.vehicle = vehicleFilter;
    if (driverFilter) p.driver = driverFilter;
    if (plantFilter) p.pickupPlantId = plantFilter;
    if (destinationFilter) p.destinationAgency = destinationFilter;
    if (appNumberFilter) p.applicationNumber = appNumberFilter;
    return p;
  }, [
    search, statusTab, dateFrom, dateTo, sortField, sortDir, page,
    vehicleFilter, driverFilter, plantFilter, destinationFilter, appNumberFilter
  ]);

  const { data: responseData, isLoading } = useTrips(filterParams);
  const trips = responseData?.data || [];
  const canDispatch = ['admin', 'superadmin', 'manager', 'dispatcher'].includes(user?.role);

  // Count badges
  const counts = useMemo(() => {
    if (!responseData?.data) return { active: 0, completed: 0, billed: 0, cancelled: 0 };
    const all = responseData.data;
    return {
      active: all.filter(t => ['loading', 'in_transit', 'unloading', 'scheduled'].includes(t.status)).length,
      completed: all.filter(t => t.status === 'completed' && !t.invoice).length,
      billed: all.filter(t => t.status === 'completed' && t.invoice).length,
      cancelled: all.filter(t => t.status === 'cancelled').length,
    };
  }, [responseData]);

  const handleSort = (field) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('asc'); }
    setPage(1);
  };

  const handleQuickStatus = async (tripId, newStatus) => {
    const payload = { status: newStatus };
    if (newStatus === 'in_transit') payload.actualDeparture = new Date();
    if (newStatus === 'completed') payload.actualArrival = new Date();
    try {
      await updateStatusMutation.mutateAsync({ id: tripId, data: payload });
    } catch { /* toast handled by mutation */ }
    setStatusDropdownId(null);
  };

  const handleDeleteClick = (trip) => {
    setDeletingTripId(trip._id);
    // Show only the application number in the confirmation dialog
    setDeletingTripNumber(getAppNumber(trip.tripNumber) || 'this trip');
    setConfirmDeleteOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!deletingTripId) return;
    try {
      await deleteTripMutation.mutateAsync(deletingTripId);
      setSelectedTripIds(prev => prev.filter(id => id !== deletingTripId));
    } catch { /* toast handled by mutation */ } finally {
      setConfirmDeleteOpen(false);
      setDeletingTripId(null);
      setDeletingTripNumber('');
    }
  };

  const isAllSelected = useMemo(() => {
    if (!trips || trips.length === 0) return false;
    return trips.every((t) => selectedTripIds.includes(t._id));
  }, [trips, selectedTripIds]);

  const handleSelectAll = () => {
    if (isAllSelected) {
      const visibleIds = new Set(trips.map((t) => t._id));
      setSelectedTripIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      const newIds = new Set([...selectedTripIds, ...trips.map((t) => t._id)]);
      setSelectedTripIds(Array.from(newIds));
    }
  };

  const handleSelectTrip = (id) => {
    setSelectedTripIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleDeselectAll = () => {
    setSelectedTripIds([]);
  };

  const handleBulkDeleteConfirm = async () => {
    if (selectedTripIds.length === 0) return;
    try {
      await bulkDeleteMutation.mutateAsync(selectedTripIds);
      setSelectedTripIds([]);
      setConfirmBulkDeleteOpen(false);
    } catch {
      /* toast handled by mutation */
    }
  };

  const handleExportExcel = () => {
    const data = trips.map(t => ({
      'Trip Number': t.tripNumber,
      'Agency': t.customer?.companyName || '—',
      'From': `${t.origin?.city || ''}, ${t.origin?.state || ''}`,
      'To': `${t.destination?.city || ''}, ${t.destination?.state || ''}`,
      'Vehicle': t.vehicle?.registrationNumber || '—',
      'Driver': t.driver?.name || '—',
      'Status': formatStatus(t.status),
      'Freight (₹)': t.freight?.amount || 0,
      'Advance (₹)': t.freight?.advancePaid || 0,
      'Balance (₹)': (t.freight?.amount || 0) - (t.freight?.advancePaid || 0),
      'Departure': t.scheduledDeparture ? formatDate(t.scheduledDeparture) : '—',
      'Created': formatDate(t.createdAt),
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Trips');
    XLSX.writeFile(wb, `JB_Trips_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success('Excel exported successfully.');
  };

  const handleExportPlantPDF = async () => {
    try {
      setExportingPDF(true);
      const { tripAPI } = await import('@api');
      const selectedPlantId = exportPlant || plantFilter;
      const selectedPlantObj = plants.find(p => p._id === selectedPlantId);
      const plantParam = selectedPlantObj ? selectedPlantObj.name : (selectedPlantId || undefined);
      const res = await tripAPI.exportPlantTruckDetailsPDF(exportDate, plantParam);
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      window.open(url, '_blank');
      setExportModalOpen(false);
      toast.success('PDF report generated.');
    } catch (err) {
      console.error(err);
      toast.error('Failed to generate plant PDF');
    } finally {
      setExportingPDF(false);
    }
  };

  const SortIcon = ({ field }) => (
    <ArrowUpDown size={12} className={`inline ml-1 cursor-pointer transition ${sortField === field ? 'text-brand' : 'text-slate-300 hover:text-slate-500'}`}
      onClick={() => handleSort(field)} />
  );

  const StatusBadge = ({ status }) => (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${getStatusBadgeClass(status)}`}>
      {formatStatus(status)}
    </span>
  );

  const renderMobileCard = (t) => {
    const isSelected = selectedTripIds.includes(t._id);
    return (
    <div key={t._id} className={`card p-0 overflow-hidden bg-surface-800 border ${isSelected ? 'border-brand/60 bg-brand/5' : 'border-surface-700/60'} hover:border-brand/30 transition-colors shadow-md`}>
      <div className="flex items-center justify-between p-3 bg-surface-900/40 border-b border-surface-700/60">
        <div className="flex items-center gap-2.5">
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => handleSelectTrip(t._id)}
            className="w-4 h-4 rounded border-surface-600 bg-surface-900 text-brand focus:ring-brand/20 cursor-pointer accent-brand"
          />
          <div>
            <Link to={`/trips/${t._id}`} className="text-sm font-mono font-bold text-brand hover:underline">
              {getAppNumber(t.tripNumber)}
            </Link>
            {t.ervNumber && (
              <span className="ml-2 text-[10px] font-mono text-surface-400">
                ERV: {t.ervNumber}
              </span>
            )}
          </div>
        </div>
      </div>
      <div className="p-3 space-y-2 text-sm">
        <div className="flex items-center gap-2 text-surface-200">
          <MapPin size={14} className="text-surface-400 shrink-0" />
          <span className="truncate">{safe(t.origin?.city) || '—'} → {safe(t.destination?.city) || '—'}</span>
        </div>
        <div className="flex items-center gap-2 text-surface-200">
          <Truck size={14} className="text-surface-400 shrink-0" />
          <span className="font-mono text-xs text-surface-100">{safe(t.vehicle?.registrationNumber) || '—'}</span>
          <span className="text-surface-500">|</span>
          <span className="truncate text-surface-300">{safe(t.driver?.name) || '—'}</span>
        </div>
        <div className="flex items-center gap-2 text-surface-200">
          <IndianRupee size={14} className="text-surface-400 shrink-0" />
          <span className="font-semibold text-surface-100">{formatCurrency(t.freight?.amount)}</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-surface-400">
          <Calendar size={14} className="shrink-0" />
          {formatDate(t.scheduledDeparture)}
        </div>
      </div>
      <div className="flex border-t border-surface-700/60 bg-surface-900/20 divide-x divide-surface-700/60">
        <Link to={`/trips/${t._id}`} className="flex-1 flex items-center justify-center gap-1 py-2 text-xs font-medium text-brand hover:bg-brand/5 transition">
          <Eye size={14} /> View Details
        </Link>
        {['admin', 'superadmin', 'manager', 'dispatcher'].includes(user?.role) && (
          <Link to={`/trips/${t._id}/edit`} className="flex-1 flex items-center justify-center gap-1 py-2 text-xs font-medium text-amber-500 hover:bg-amber-500/5 transition">
            <Edit2 size={14} /> Edit
          </Link>
        )}
      </div>
    </div>
  );
  };

  return (
    <div className="space-y-2.5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <h1 className="text-lg font-bold text-surface-100 leading-tight">Trips & Dispatch</h1>
          <p className="text-xs text-surface-400 mt-0.5">Dispatch shipments, track status timelines, and log trip expenses</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => { setExportPlant(plantFilter); setExportModalOpen(true); }}
            className="btn btn-secondary btn-sm flex items-center gap-1.5">
            <FileText size={14} className="text-red-400" /> Export Plant PDF
          </button>
          <button onClick={handleExportExcel} disabled={trips.length === 0}
            className="btn btn-secondary btn-sm flex items-center gap-1.5">
            <Download size={14} /> Export
          </button>
        </div>
      </div>

      {/* Status Tabs Removed */}

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-surface-400" />
          <input type="text" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search trips, vehicles..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border bg-surface-800 text-surface-100 border-surface-700/60 rounded-lg focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition" />
          {search && (
            <button onClick={() => { setSearch(''); setPage(1); }} className="absolute right-2 top-1/2 -translate-y-1/2 text-surface-400 hover:text-surface-200">
              <X size={13} />
            </button>
          )}
        </div>
        <button onClick={() => setShowFilters(!showFilters)}
          className={`btn btn-sm py-1.5 px-3 flex items-center gap-1.5 text-xs font-medium ${showFilters ? 'btn-primary' : 'btn-secondary'}`}>
          <Filter size={13} /> Filters
        </button>
        {canDispatch && (
          <Link to="/trips/add" className="btn btn-primary btn-sm flex items-center gap-1.5">
            <Plus size={15} /> Dispatch Trip
          </Link>
        )}
      </div>

      {/* Expandable Date Filters */}
      {showFilters && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 p-4 bg-surface-800 rounded-xl border border-surface-700/60 shadow-lg animate-in fade-in slide-in-from-top-2 duration-200">
          {/* Date Range From */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-surface-400">Departure From</label>
            <div className="relative">
              <Calendar size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-surface-400" />
              <input type="date" value={dateFrom} onChange={e => { setDateFrom(e.target.value); setPage(1); }}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-surface-700/60 rounded-lg bg-surface-800 text-surface-100 focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition" />
            </div>
          </div>

          {/* Date Range To */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-surface-400">Departure To</label>
            <div className="relative">
              <Calendar size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-surface-400" />
              <input type="date" value={dateTo} onChange={e => { setDateTo(e.target.value); setPage(1); }}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-surface-700/60 rounded-lg bg-surface-800 text-surface-100 focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition" />
            </div>
          </div>

          {/* Vehicle Dropdown */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-surface-400">Vehicle</label>
            <select value={vehicleFilter} onChange={e => { setVehicleFilter(e.target.value); setPage(1); }}
              className="w-full px-3 py-1.5 text-xs border border-surface-700/60 rounded-lg bg-surface-800 text-surface-100 focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition">
              <option value="" className="bg-surface-800 text-surface-100">-- All Vehicles --</option>
              {vehicles.map(v => (
                <option key={v._id} value={v._id} className="bg-surface-800 text-surface-100">{v.registrationNumber}</option>
              ))}
            </select>
          </div>

          {/* Driver Dropdown */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-surface-400">Driver</label>
            <select value={driverFilter} onChange={e => { setDriverFilter(e.target.value); setPage(1); }}
              className="w-full px-3 py-1.5 text-xs border border-surface-700/60 rounded-lg bg-surface-800 text-surface-100 focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition">
              <option value="" className="bg-surface-800 text-surface-100">-- All Drivers --</option>
              {drivers.map(d => (
                <option key={d._id} value={d._id} className="bg-surface-800 text-surface-100">{d.name}</option>
              ))}
            </select>
          </div>

          {/* Pickup Plant Dropdown */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-surface-400">Pickup Plant</label>
            <select value={plantFilter} onChange={e => { setPlantFilter(e.target.value); setDestinationFilter(''); setPage(1); }}
              className="w-full px-3 py-1.5 text-xs border border-surface-700/60 rounded-lg bg-surface-800 text-surface-100 focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition">
              <option value="" className="bg-surface-800 text-surface-100">-- All Plants --</option>
              {plants.map(p => (
                <option key={p._id} value={p._id} className="bg-surface-800 text-surface-100">{p.name}</option>
              ))}
            </select>
          </div>

          {/* Destination Dropdown */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-surface-400">Destination Agency</label>
            <select value={destinationFilter} onChange={e => { setDestinationFilter(e.target.value); setPage(1); }}
              className="w-full px-3 py-1.5 text-xs border border-surface-700/60 rounded-lg bg-surface-800 text-surface-100 focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition">
              <option value="" className="bg-surface-800 text-surface-100">-- All Destinations --</option>
              {(() => {
                const filteredRates = plantFilter
                  ? rates.filter(r => r.pickupPlant?._id === plantFilter || r.pickupPlant === plantFilter)
                  : rates;
                
                // Get unique destinations to display
                const seen = new Set();
                const uniqueDestinations = [];
                filteredRates.forEach(r => {
                  if (r.destinationName && !seen.has(r.destinationName)) {
                    seen.add(r.destinationName);
                    uniqueDestinations.push(r);
                  }
                });

                return uniqueDestinations.map(d => (
                  <option key={d._id} value={d.destinationName} className="bg-surface-800 text-surface-100">{d.destinationName}</option>
                ));
              })()}
            </select>
          </div>

          {/* Application Number Input */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-surface-400">Application Number</label>
            <input type="number" value={appNumberFilter} onChange={e => { setAppNumberFilter(e.target.value); setPage(1); }}
              placeholder="e.g. 98765"
              className="w-full px-3 py-1.5 text-xs border border-surface-700/60 rounded-lg bg-surface-800 text-surface-100 focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition" />
          </div>

          {/* Clear Button */}
          <div className="flex items-end justify-start sm:justify-end md:col-span-3 lg:col-span-1">
            {(dateFrom || dateTo || vehicleFilter || driverFilter || plantFilter || destinationFilter || appNumberFilter) && (
              <button
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                  setVehicleFilter('');
                  setDriverFilter('');
                  setPlantFilter('');
                  setDestinationFilter('');
                  setAppNumberFilter('');
                  setPage(1);
                }}
                className="w-full sm:w-auto px-4 py-1.5 bg-red-50 text-red-600 hover:bg-red-100 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1"
              >
                <X size={13} /> Clear Filters
              </button>
            )}
          </div>
        </div>
      )}

      {/* Loading State */}
      {isLoading && (
        <div className="space-y-3">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="card p-4 bg-surface-800 border border-surface-700/60 animate-pulse">
              <div className="h-4 bg-surface-700 rounded w-1/4 mb-3" />
              <div className="h-3 bg-surface-900 rounded w-1/2" />
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && trips.length === 0 && (
        <div className="card py-16 text-center bg-surface-800 border border-surface-700/60 shadow-lg">
          <FileText size={48} className="mx-auto text-surface-600 mb-4" />
          <h3 className="text-lg font-semibold text-surface-100 mb-1">No Trips Found</h3>
          <p className="text-sm text-surface-400 mb-4">
            {search || statusTab ? 'Try adjusting your filters.' : 'Start by dispatching your first trip.'}
          </p>
          {canDispatch && (
            <Link to="/trips/add" className="btn btn-primary btn-sm inline-flex items-center gap-1.5">
              <Plus size={16} /> Dispatch New Trip
            </Link>
          )}
        </div>
      )}

      {/* Bulk Action Bar */}
      {selectedTripIds.length > 0 && (
        <div className="flex items-center justify-between p-3.5 px-4 bg-brand/10 border border-brand/30 rounded-xl animate-in fade-in slide-in-from-top-1 duration-200 text-surface-100 shadow-md">
          <div className="flex items-center gap-2 text-sm font-medium text-brand">
            <span className="w-6 h-6 rounded-full bg-brand text-white text-xs font-bold flex items-center justify-center">
              {selectedTripIds.length}
            </span>
            <span>trip{selectedTripIds.length > 1 ? 's' : ''} selected</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleDeselectAll}
              className="btn btn-secondary btn-xs text-xs font-medium"
            >
              Clear Selection
            </button>
            {['admin', 'superadmin', 'manager'].includes(user?.role) && (
              <button
                onClick={() => setConfirmBulkDeleteOpen(true)}
                className="btn btn-xs bg-red-500 hover:bg-red-600 text-white font-semibold flex items-center gap-1.5 shadow-sm"
              >
                <Trash2 size={13} /> Delete Selected ({selectedTripIds.length})
              </button>
            )}
          </div>
        </div>
      )}

      {!isLoading && trips.length > 0 && (
        <>
          {/* Desktop Table (hidden on mobile) */}
          <div className="hidden md:block card p-0 overflow-hidden bg-surface-800 border border-surface-700/60 shadow-lg">
            <div className="overflow-x-auto">
              <table className="table w-full text-sm table-fixed" style={{ minWidth: '760px' }}>
                <colgroup>
                  <col style={{ width: '38px' }} />
                  <col style={{ width: '115px' }} />
                  <col />
                  <col style={{ width: '160px' }} />
                  <col style={{ width: '95px' }} />
                  <col style={{ width: '100px' }} />
                  <col style={{ width: '70px' }} />
                </colgroup>
                <thead>
                  <tr className="bg-surface-900/40 border-b border-surface-700/60 text-surface-300">
                    <th style={{ width: '38px' }} className="px-2 py-1.5 text-center">
                      <input
                        type="checkbox"
                        checked={isAllSelected}
                        onChange={handleSelectAll}
                        className="w-4 h-4 rounded border-surface-600 bg-surface-900 text-brand focus:ring-brand/20 cursor-pointer accent-brand"
                        title="Select / Deselect all on page"
                      />
                    </th>
                    <th style={{ width: '115px' }} className="px-2 py-1.5 text-left text-xs font-semibold text-surface-400 uppercase tracking-wider cursor-pointer whitespace-nowrap"
                      onClick={() => handleSort('tripNumber')}>
                      Trip # / ERV <SortIcon field="tripNumber" />
                    </th>
                    <th className="px-2 py-1.5 text-left text-xs font-semibold text-surface-400 uppercase tracking-wider">
                      Route
                    </th>
                    <th style={{ width: '160px' }} className="px-2 py-1.5 text-left text-xs font-semibold text-surface-400 uppercase tracking-wider">
                      Vehicle / Driver
                    </th>
                    <th style={{ width: '95px' }} className="px-2 py-1.5 text-right text-xs font-semibold text-surface-400 uppercase tracking-wider cursor-pointer whitespace-nowrap"
                      onClick={() => handleSort('freight.amount')}>
                      Freight <SortIcon field="freight.amount" />
                    </th>
                    <th style={{ width: '100px' }} className="px-2 py-1.5 text-left text-xs font-semibold text-surface-400 uppercase tracking-wider whitespace-nowrap">
                      Date
                    </th>
                    <th style={{ width: '70px' }} className="px-2 py-1.5 text-right text-xs font-semibold text-surface-400 uppercase tracking-wider whitespace-nowrap">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-700/50">
                  {trips.map(t => {
                    const isSelected = selectedTripIds.includes(t._id);
                    return (
                    <tr key={t._id} className={`hover:bg-surface-700/30 transition-colors ${isSelected ? 'bg-brand/10' : ''}`}>
                      <td className="px-2 py-1.5 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleSelectTrip(t._id)}
                          className="w-4 h-4 rounded border-surface-600 bg-surface-900 text-brand focus:ring-brand/20 cursor-pointer accent-brand"
                        />
                      </td>
                      <td className="px-2 py-1.5 overflow-hidden leading-tight">
                        <Link to={`/trips/${t._id}`} className="text-xs font-mono font-bold text-brand hover:underline truncate block">
                          {getAppNumber(t.tripNumber)}
                        </Link>
                        {t.ervNumber && (
                          <div className="text-[10px] font-mono text-surface-400 mt-0.5 truncate leading-none" title={`ERV: ${t.ervNumber}`}>
                            ERV: {t.ervNumber}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-1.5 overflow-hidden max-w-0">
                        <div
                          className="text-xs text-surface-200 truncate leading-tight"
                          title={`${safe(t.pickupPlant) || safe(t.origin?.city) || '—'} → ${safe(t.destinationAgency) || safe(t.destination?.city) || '—'}`}
                        >
                          <span className="font-medium">{safe(t.pickupPlant) || safe(t.origin?.city) || '—'}</span>
                          <span className="text-surface-500 mx-1">→</span>
                          <span>{safe(t.destinationAgency) || safe(t.destination?.city) || '—'}</span>
                        </div>
                      </td>
                      <td className="px-2 py-1.5 overflow-hidden leading-tight max-w-0">
                        <div className="space-y-0.5">
                          <div className="text-xs font-mono text-surface-200 truncate">{safe(t.vehicle?.registrationNumber) || '—'}</div>
                          <div className="text-[10px] text-surface-400 truncate leading-none">{safe(t.driver?.name) || '—'}</div>
                        </div>
                      </td>
                      <td className="px-2 py-1.5 text-right font-semibold text-surface-100 text-xs whitespace-nowrap leading-tight">
                        {formatCurrency(t.freight?.amount)}
                      </td>
                      <td className="px-2 py-1.5 text-left text-xs text-surface-400 whitespace-nowrap leading-tight">
                        {formatDate(t.scheduledDeparture)}
                      </td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <div className="w-6 h-6 flex items-center justify-center">
                            <Link to={`/trips/${t._id}`}
                              className="p-1 rounded hover:bg-brand/10 text-brand transition"
                              title="View Details">
                              <Eye size={13} />
                            </Link>
                          </div>
                          {['admin', 'superadmin', 'manager', 'dispatcher'].includes(user?.role) && (
                            <div className="w-6 h-6 flex items-center justify-center">
                              <Link to={`/trips/${t._id}/edit`}
                                className="p-1 rounded hover:bg-amber-500/10 text-amber-500 hover:text-amber-400 transition"
                                title="Edit Trip">
                                <Edit2 size={13} />
                              </Link>
                            </div>
                          )}
                          {['admin', 'superadmin', 'manager'].includes(user?.role) && t.status !== 'in_transit' && (
                            <div className="w-6 h-6 flex items-center justify-center">
                              <button
                                onClick={() => handleDeleteClick(t)}
                                className="p-1 rounded hover:bg-red-500/10 text-surface-500 hover:text-red-500 transition"
                                title="Delete Trip">
                                <Trash2 size={13} />
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )})}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card List (visible only on mobile) */}
          <div className="md:hidden space-y-3">
            {trips.map(t => renderMobileCard(t))}
          </div>

          {/* Footer info */}
          <div className="flex items-center justify-between text-xs text-surface-400 pt-1">
            <span>{responseData?.pagination?.total ?? trips.length} trip(s) found</span>
            {responseData?.pagination && (
              <span>Page {responseData.pagination.page} of {responseData.pagination.pages}</span>
            )}
          </div>

          {/* Pagination Controls */}
          {responseData?.pagination?.pages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="p-2 rounded-lg border border-surface-700/60 text-surface-400 hover:text-surface-100 hover:bg-surface-700/50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors bg-surface-800"
              >
                <ChevronLeft size={14} />
              </button>
              {getPaginationRange(responseData.pagination.page, responseData.pagination.pages).map((p, idx) => (
                p === '...' ? (
                  <span key={`dots-${idx}`} className="w-8 h-8 flex items-center justify-center text-surface-400 text-xs select-none">
                    ...
                  </span>
                ) : (
                  <button
                    key={p}
                    onClick={() => setPage(p)}
                    className={`w-8 h-8 rounded-lg text-xs font-medium transition-all ${
                      p === page
                        ? 'bg-brand text-white shadow-sm font-bold'
                        : 'border border-surface-700/60 text-surface-400 hover:text-surface-200 hover:bg-surface-700/50 bg-surface-800'
                    }`}
                  >
                    {p}
                  </button>
                )
              ))}
              <button
                onClick={() => setPage((p) => Math.min(responseData.pagination.pages, p + 1))}
                disabled={page >= responseData.pagination.pages}
                className="p-2 rounded-lg border border-surface-700/60 text-surface-400 hover:text-surface-100 hover:bg-surface-700/50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors bg-surface-800"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          )}
        </>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteOpen && (
        <div className="fixed inset-0 z-[300] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => { setConfirmDeleteOpen(false); setDeletingTripId(null); }} />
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
              <span className="font-mono font-bold text-red-400">{deletingTripNumber}</span>?{' '}
              All associated ledger entries will also be removed.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => { setConfirmDeleteOpen(false); setDeletingTripId(null); }}
                className="btn btn-secondary btn-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                disabled={deleteTripMutation.isPending}
                className="btn btn-sm bg-red-500 hover:bg-red-600 text-white flex items-center gap-1.5"
              >
                <Trash2 size={14} />
                {deleteTripMutation.isPending ? 'Deleting...' : 'Yes, Delete Trip'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Confirmation Modal */}
      {confirmBulkDeleteOpen && (
        <div className="fixed inset-0 z-[300] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setConfirmBulkDeleteOpen(false)} />
          <div className="relative bg-surface-800 border border-surface-700/60 rounded-2xl shadow-2xl w-full max-w-md p-6 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-4 mb-4">
              <div className="p-3 rounded-full bg-red-500/10">
                <Trash2 size={22} className="text-red-500" />
              </div>
              <div>
                <h2 className="text-base font-bold text-surface-100">Delete {selectedTripIds.length} Selected Trip{selectedTripIds.length > 1 ? 's' : ''}?</h2>
                <p className="text-xs text-surface-400 mt-0.5">This action cannot be undone.</p>
              </div>
            </div>
            <p className="text-sm text-surface-300 mb-4">
              Are you sure you want to permanently delete <span className="font-bold text-red-400">{selectedTripIds.length}</span> selected trip{selectedTripIds.length > 1 ? 's' : ''}?
              All associated driver ledger entries for these trips will also be removed.
            </p>
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs mb-6">
              <span className="font-semibold">Note:</span> Any selected trips that are currently <span className="underline font-bold">in transit</span> will automatically be skipped for safety.
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmBulkDeleteOpen(false)}
                className="btn btn-secondary btn-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleBulkDeleteConfirm}
                disabled={bulkDeleteMutation.isPending}
                className="btn btn-sm bg-red-500 hover:bg-red-600 text-white flex items-center gap-1.5"
              >
                <Trash2 size={14} />
                {bulkDeleteMutation.isPending ? 'Deleting...' : `Yes, Delete ${selectedTripIds.length} Trip${selectedTripIds.length > 1 ? 's' : ''}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export PDF Modal */}
      {exportModalOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setExportModalOpen(false)} />

          <div className="relative bg-surface-800 border border-surface-700/60 rounded-2xl shadow-2xl w-full max-w-md flex flex-col animate-in fade-in zoom-in-95 text-surface-100">
            {/* Header */}
            <div className="flex items-center justify-between p-5 border-b border-surface-700/60">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-brand/10 text-brand">
                  <FileText size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-surface-100">Export Plant Truck Details</h2>
                  <p className="text-xs text-surface-400">Select a date to export the last trip of each vehicle</p>
                </div>
              </div>
              <button onClick={() => setExportModalOpen(false)} className="p-1.5 rounded-lg text-surface-400 hover:text-surface-200 hover:bg-surface-700/50 transition">
                <X size={20} />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-surface-400">Report Date</label>
                <div className="relative mt-1">
                  <Calendar size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-surface-400" />
                  <input type="date" value={exportDate} onChange={e => setExportDate(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-sm border border-surface-700/60 rounded-lg bg-surface-900 text-surface-100 focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition" />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-surface-400">Pickup Plant (Optional)</label>
                <select
                  value={exportPlant}
                  onChange={e => setExportPlant(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-surface-700/60 rounded-lg bg-surface-900 text-surface-100 focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition"
                >
                  <option value="">-- All Plants --</option>
                  {plants.map(p => (
                    <option key={p._id} value={p._id}>{p.name}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex justify-end gap-3 p-5 border-t border-surface-700/60 bg-surface-900/10">
              <button type="button" onClick={() => setExportModalOpen(false)} className="btn btn-secondary btn-sm">Cancel</button>
              <button onClick={handleExportPlantPDF} disabled={exportingPDF} className="btn btn-primary btn-sm flex items-center gap-1.5">
                {exportingPDF ? 'Exporting...' : 'Export PDF'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
