import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useVehicles, useDeleteVehicle, useFleetAverageReport } from '@hooks/useData';
import { useAuth } from '@hooks/useAuth';
import { formatDate, isExpiringSoon, daysUntil, getStatusBadgeClass, formatStatus } from '@utils';
import {
  FaPlus, FaSearch, FaTruck, FaEye,
  FaExclamationTriangle, FaCheckCircle, FaGasPump,
  FaCog, FaChevronLeft, FaChevronRight, FaTrashAlt,
  FaTachometerAlt
} from 'react-icons/fa';
import ConfirmModal from '@components/shared/ConfirmModal';
import Pagination from '@components/shared/Pagination';

// ── Vehicle type icon map ────────────────────────────────────────────────────
const TYPE_ICONS = {
  truck:     <FaTruck />,
  trailer:   <FaTruck />,
  tanker:    <FaTruck />,
  container: <FaTruck />,
  pickup:    <FaTruck />,
  lcv:       <FaTruck />,
};

// ── Per-page ──────────────────────────────────────────────────────────────────
const PER_PAGE = 15;

export default function FleetPage() {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [page, setPage] = useState(1);
  const [deletingVehicle, setDeletingVehicle] = useState(null);

  const params = useMemo(() => ({
    search: search || undefined,
    status: status || undefined,
    vehicleType: vehicleType || undefined,
    page,
    limit: PER_PAGE,
  }), [search, status, vehicleType, page]);

  const { data: response, isLoading } = useVehicles(params);
  const { data: fleetReportResp } = useFleetAverageReport();
  const deleteMutation = useDeleteVehicle();

  const vehicles = response?.data || [];
  const pagination = response?.pagination || {};
  const totalPages = Math.ceil((pagination.total || 0) / PER_PAGE);

  const averageMap = useMemo(() => {
    const map = {};
    (fleetReportResp?.data || []).forEach((item) => {
      const avg = Number(item.overallAverage) || 0;
      if (item.vehicleId) map[String(item.vehicleId)] = avg;
      if (item.registrationNumber) map[String(item.registrationNumber).trim().toUpperCase()] = avg;
    });
    return map;
  }, [fleetReportResp]);

  const isAdminOrManager = ['admin', 'superadmin', 'manager'].includes(user?.role);
  const isAdmin = ['admin', 'superadmin', 'manager'].includes(user?.role);

  const handleDeleteConfirm = async () => {
    if (!deletingVehicle) return;
    try {
      await deleteMutation.mutateAsync(deletingVehicle._id);
      setDeletingVehicle(null);
    } catch (err) {
      console.error(err);
    }
  };

  // ── Check for any expiring document ────────────────────────────────────────
  const getNextExpiry = (v) => {
    const docs = v.documents || {};
    const dates = [
      { label: 'Insurance', date: docs.insurance?.expiryDate },
      { label: 'Fitness', date: docs.fitness?.expiryDate },
      { label: 'Permit', date: docs.permit?.expiryDate },
      { label: 'Pollution', date: docs.pollution?.expiryDate },
      { label: 'VLTD', date: docs.cylinderInsurance?.expiryDate },
    ].filter((d) => d.date);

    if (dates.length === 0) return null;
    const soonest = dates.sort((a, b) => new Date(a.date) - new Date(b.date))[0];
    const remaining = daysUntil(soonest.date);
    const isExp = remaining !== null && remaining <= 30;
    return { ...soonest, remaining, isExpiring: isExp };
  };

  return (
    <div className="space-y-5">
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-heading font-extrabold text-surface-100">
            Fleet Management
          </h1>
          <p className="text-surface-400 text-sm mt-0.5">
            {pagination.total ?? '—'} vehicle{(pagination.total || 0) !== 1 ? 's' : ''} registered
          </p>
        </div>
        {isAdminOrManager && (
          <Link
            to="/fleet/add"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-primary-600 hover:bg-primary-500 text-white text-sm font-semibold rounded-lg transition-colors shadow-glow"
          >
            <FaPlus size={12} /> Add Vehicle
          </Link>
        )}
      </div>

      {/* ── Filters ─────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <FaSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-surface-500 text-sm" />
          <input
            type="text"
            placeholder="Search by reg. number, make or model…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full pl-9 pr-3 py-2.5 bg-surface-800 border border-surface-600 rounded-lg text-surface-100 text-sm placeholder:text-surface-500 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 transition-all"
          />
        </div>

        <select
          value={status}
          onChange={(e) => { setStatus(e.target.value); setPage(1); }}
          className="bg-surface-800 border border-surface-600 rounded-lg text-surface-100 text-sm px-3 py-2.5 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20"
        >
          <option value="">All Statuses</option>
          <option value="idle">Idle</option>
          <option value="active">Active</option>
          <option value="in_transit">In Transit</option>
          <option value="maintenance">Maintenance</option>
          <option value="retired">Retired</option>
        </select>

        <select
          value={vehicleType}
          onChange={(e) => { setVehicleType(e.target.value); setPage(1); }}
          className="bg-surface-800 border border-surface-600 rounded-lg text-surface-100 text-sm px-3 py-2.5 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20"
        >
          <option value="">All Types</option>
          <option value="truck">Truck</option>
          <option value="trailer">Trailer</option>
          <option value="tanker">Tanker</option>
          <option value="container">Container</option>
          <option value="pickup">Pickup</option>
          <option value="lcv">LCV</option>
        </select>
      </div>

      {/* ── Vehicle Cards Grid ──────────────────────────────────────────── */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="bg-surface-800 border border-surface-700/50 rounded-xl p-5 animate-pulse space-y-3">
              <div className="h-4 w-24 bg-surface-700/50 rounded" />
              <div className="h-6 w-32 bg-surface-700/50 rounded" />
              <div className="h-3 w-20 bg-surface-700/50 rounded" />
              <div className="h-3 w-16 bg-surface-700/50 rounded" />
            </div>
          ))}
        </div>
      ) : vehicles.length > 0 ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {vehicles.map((v) => {
              const nextExp = getNextExpiry(v);
              const vId = String(v._id || v.id || '');
              const vReg = String(v.registrationNumber || '').trim().toUpperCase();
              const overallAvg = (v.overallAverage !== undefined && Number(v.overallAverage) > 0)
                ? Number(v.overallAverage)
                : (averageMap[vId] ?? averageMap[vReg] ?? 0);

              return (
                <div
                  key={v._id}
                  className="group bg-surface-800 border border-surface-700/50 hover:border-primary-500/40 rounded-xl p-5 transition-all duration-300 ease-out hover:-translate-y-1 hover:shadow-xl hover:shadow-primary-900/20"
                >
                  {/* Status + Type row */}
                  <div className="flex items-center justify-between mb-3">
                    <span className={`badge ${getStatusBadgeClass(v.status)} text-xs`}>
                      {formatStatus(v.status)}
                    </span>
                    <span className="text-xs text-surface-500 capitalize flex items-center gap-1">
                      {TYPE_ICONS[v.vehicleType] || <FaTruck />}
                      {v.vehicleType}
                    </span>
                  </div>

                  {/* Vehicle Number */}
                  <h3 className="text-lg font-heading font-bold text-surface-100 font-mono tracking-wide mb-1.5">
                    {v.registrationNumber}
                  </h3>

                  {/* Make/Model */}
                  <p className="text-sm text-surface-400 mb-3">
                    {v.make} {v.model} • {v.year}
                  </p>

                  {/* Details */}
                  <div className="space-y-1.5 text-xs text-surface-500 mb-3">
                    <div className="flex items-center gap-2">
                      <FaGasPump size={10} />
                      <span className="capitalize">{v.fuelType}</span>
                      <span className="text-surface-600">•</span>
                      <span>{v.capacity?.value}{v.capacity?.unit}</span>
                    </div>
                    {v.currentDriver?.name ? (
                      <div className="flex items-center gap-2">
                        <FaCog size={10} />
                        <span>{v.currentDriver.name}</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-surface-600">
                        <FaCog size={10} />
                        <span>Unassigned</span>
                      </div>
                    )}
                  </div>

                  {/* Overall Average */}
                  <div className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-surface-900/60 border border-surface-700/50 mb-3">
                    <span className="flex items-center gap-1.5 text-surface-400 font-medium">
                      <FaTachometerAlt size={11} className="text-emerald-400" />
                      <span>Overall Average</span>
                    </span>
                    <span className="font-mono font-bold text-emerald-400">
                      {overallAvg > 0 ? `${overallAvg.toFixed(2)} km/L` : '0.00 km/L'}
                    </span>
                  </div>

                  {/* Expiry warning */}
                  {nextExp && (
                    <div className={`flex items-center gap-1.5 text-xs py-1.5 px-2 rounded-md mb-3 ${
                      nextExp.isExpiring
                        ? 'bg-red-500/10 text-red-400 border border-red-500/20'
                        : 'bg-green-500/10 text-green-400 border border-green-500/20'
                    }`}>
                      {nextExp.isExpiring ? (
                        <FaExclamationTriangle size={10} />
                      ) : (
                        <FaCheckCircle size={10} />
                      )}
                      {nextExp.label} {nextExp.isExpiring
                        ? `expires in ${nextExp.remaining}d`
                        : `valid (${nextExp.remaining}d)`}
                    </div>
                  )}

                  {/* View details and delete action buttons */}
                  <div className="flex gap-2 w-full">
                    <Link
                      to={`/fleet/${v._id}`}
                      className="flex items-center justify-center gap-1.5 flex-1 py-2 rounded-lg border border-surface-600 text-surface-300 text-sm hover:bg-primary-600 hover:border-primary-500 hover:text-white transition-all duration-300"
                    >
                      <FaEye size={12} /> View Details
                    </Link>
                    {isAdmin && (
                      <button
                        onClick={() => setDeletingVehicle(v)}
                        disabled={deleteMutation.isPending}
                        className="flex items-center justify-center p-2 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/20 hover:border-red-500/50 transition-all duration-300"
                        title="Delete Vehicle"
                      >
                        <FaTrashAlt size={12} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* ── Pagination ───────────────────────────────────────────────── */}
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalEntries={pagination.total ?? vehicles.length}
            onPageChange={setPage}
            entityLabel="vehicle(s)"
          />
        </>
      ) : (
        <div className="py-16 text-center">
          <FaTruck className="mx-auto text-surface-600 text-4xl mb-4" />
          <h3 className="text-lg font-heading font-semibold text-surface-300 mb-1">No vehicles found</h3>
          <p className="text-surface-500 text-sm">Try adjusting your search or filters.</p>
        </div>
      )}

      <ConfirmModal
        open={!!deletingVehicle}
        onClose={() => setDeletingVehicle(null)}
        onConfirm={handleDeleteConfirm}
        title="Retire Vehicle"
        message={`Are you sure you want to retire vehicle ${deletingVehicle?.registrationNumber}? This will mark the vehicle as inactive and remove it from active listings.`}
        confirmLabel="Retire"
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
