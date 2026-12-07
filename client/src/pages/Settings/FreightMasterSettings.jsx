import { useState, useEffect, useMemo } from 'react';
import Pagination from '@components/shared/Pagination';
import {
  usePlants, useCreatePlant, useUpdatePlant, useDeletePlant,
  useFreightRates, useCreateFreightRate, useUpdateFreightRate, useDeleteFreightRate,
  useFreightAuditLogs
} from '@hooks/useData';
import {
  Plus, Search, Edit2, History, MapPin, DollarSign,
  CheckCircle, XCircle, ShieldAlert, ArrowLeftRight, Trash2, Calendar,
  RefreshCw
} from 'lucide-react';
import { formatDateTime } from '@utils';
import toast from 'react-hot-toast';

export default function FreightMasterSettings() {
  const [activeTab, setActiveTab] = useState('rates');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlantFilter, setSelectedPlantFilter] = useState('');
  const [page, setPage] = useState(1);

  // Modals / Editors state
  const [showRateModal, setShowRateModal] = useState(false);
  const [editingRate, setEditingRate] = useState(null);
  const [useCustomFreight525Modal, setUseCustomFreight525Modal] = useState(false);
  const [rateForm, setRateForm] = useState({
    destinationName: '',
    pickupPlant: '',
    km: '',
    freight342: '',
    freight525: '',
    customFreight525: '',
    loadingAmount: '',
    unloadingAmount342: '',
    unloadingAmount525: '',
    rate14_2kg: '',
    rate5kg: '',
    rate10kg: '',
    rate19kg: ''
  });

  const [showPlantForm, setShowPlantForm] = useState(false);
  const [newPlantName, setNewPlantName] = useState('');

  // Lock background body scroll when modal is open
  useEffect(() => {
    if (showRateModal) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [showRateModal]);

  // Fetch data
  const { data: plantsData, isLoading: plantsLoading } = usePlants({ all: 'true' });
  const { data: ratesData, isLoading: ratesLoading, refetch: refetchRates } = useFreightRates({ all: 'true' });
  const { data: logsData, isLoading: logsLoading } = useFreightAuditLogs();

  const plants = plantsData?.data || [];
  const rates = ratesData?.data || [];
  const logs = logsData?.data || [];

  // Mutations
  const createPlantMutation = useCreatePlant();
  const updatePlantMutation = useUpdatePlant();
  const deletePlantMutation = useDeletePlant();

  const createRateMutation = useCreateFreightRate();
  const updateRateMutation = useUpdateFreightRate();
  const deleteRateMutation = useDeleteFreightRate();

  // Filtered rates
  const filteredRates = rates.filter(rate => {
    const matchesSearch = rate.destinationName?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesPlant = selectedPlantFilter ? rate.pickupPlant?._id === selectedPlantFilter : true;
    return matchesSearch && matchesPlant;
  });

  const PER_PAGE = 15;
  const totalPages = Math.ceil(filteredRates.length / PER_PAGE) || 1;
  const paginatedRates = useMemo(() => {
    return filteredRates.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  }, [filteredRates, page]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, selectedPlantFilter]);

  // Handlers
  const handleRateSubmit = async (e) => {
    e.preventDefault();
    if (!rateForm.destinationName || !rateForm.pickupPlant || rateForm.km === '' || rateForm.freight342 === '' || rateForm.freight525 === '') {
      toast.error('Please fill in all fields.');
      return;
    }

    const payload = {
      destinationName: rateForm.destinationName,
      pickupPlant: rateForm.pickupPlant,
      km: Number(rateForm.km),
      freight342: Number(rateForm.freight342),
      freight525: Number(rateForm.freight525),
      // customFreight525: stored separately — does NOT overwrite freight342/freight525 master values
      customFreight525: useCustomFreight525Modal && rateForm.customFreight525 !== '' ? Number(rateForm.customFreight525) : 0,
      loadingAmount: Number(rateForm.loadingAmount) || 0,
      unloadingAmount342: Number(rateForm.unloadingAmount342) || 0,
      unloadingAmount525: Number(rateForm.unloadingAmount525) || 0,
      unloadingAmount: Number(rateForm.unloadingAmount342) || Number(rateForm.unloadingAmount525) || 0,
      rate14_2kg: Number(rateForm.rate14_2kg) || 0,
      rate5kg: Number(rateForm.rate5kg) || 0,
      rate10kg: Number(rateForm.rate10kg) || 0,
      rate19kg: Number(rateForm.rate19kg) || 0
    };

    try {
      if (editingRate) {
        await updateRateMutation.mutateAsync({ id: editingRate._id, ...payload });
      } else {
        await createRateMutation.mutateAsync(payload);
      }
      setShowRateModal(false);
      setEditingRate(null);
      setUseCustomFreight525Modal(false);
      setRateForm({ destinationName: '', pickupPlant: '', km: '', freight342: '', freight525: '', customFreight525: '', loadingAmount: '', unloadingAmount342: '', unloadingAmount525: '', rate14_2kg: '', rate5kg: '', rate10kg: '', rate19kg: '' });
    } catch (err) {
      console.error(err);
    }
  };

  const handleEditRate = (rate) => {
    setEditingRate(rate);
    const r14_2 = rate.rate14_2kg || (rate.freight342 ? Math.round((rate.freight342 / 342) * 100) / 100 : 0);
    const r5 = rate.rate5kg || (r14_2 ? Math.round(r14_2 * 1.46 * 100) / 100 : 0);
    const r10 = rate.rate10kg || (r14_2 ? Math.round(r14_2 * 1.46 * 100) / 100 : 0);
    const r19 = rate.rate19kg || (r14_2 ? Math.round(r14_2 * 1.50 * 100) / 100 : 0);
    setRateForm({
      destinationName: rate.destinationName,
      pickupPlant: rate.pickupPlant?._id || rate.pickupPlant,
      km: rate.km,
      freight342: rate.freight342,
      freight525: rate.freight525,
      customFreight525: rate.customFreight525 || '',
      loadingAmount: rate.loadingAmount || '',
      unloadingAmount342: rate.unloadingAmount342 !== undefined ? rate.unloadingAmount342 : (rate.unloadingAmount || ''),
      unloadingAmount525: rate.unloadingAmount525 !== undefined ? rate.unloadingAmount525 : (rate.unloadingAmount || ''),
      rate14_2kg: String(r14_2),
      rate5kg: String(r5),
      rate10kg: String(r10),
      rate19kg: String(r19)
    });
    // Enable the custom toggle if this rate already has a custom freight set
    setUseCustomFreight525Modal(!!(rate.customFreight525 && rate.customFreight525 > 0));
    setShowRateModal(true);
  };

  const handleCylinderRateChange = (e) => {
    const val = e.target.value;
    if (val !== '') {
      const num = Number(val);
      const r5 = Math.round(num * 1.46 * 100) / 100;
      const r10 = Math.round(num * 1.46 * 100) / 100;
      const r19 = Math.round(num * 1.50 * 100) / 100;
      setRateForm(prev => ({
        ...prev,
        rate14_2kg: val,
        rate5kg: String(r5),
        rate10kg: String(r10),
        rate19kg: String(r19),
        freight342: String(Math.round(num * 342)),
        freight525: String(Math.round(num * 525))
      }));
    } else {
      setRateForm(prev => ({
        ...prev,
        rate14_2kg: '',
        rate5kg: '',
        rate10kg: '',
        rate19kg: '',
        freight342: '',
        freight525: ''
      }));
    }
  };

  const handleToggleRateStatus = async (id) => {
    if (confirm('Are you sure you want to toggle the status of this rate?')) {
      try {
        await deleteRateMutation.mutateAsync(id);
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handlePlantSubmit = async (e) => {
    e.preventDefault();
    if (!newPlantName.trim()) return;

    try {
      await createPlantMutation.mutateAsync({ name: newPlantName.trim() });
      setNewPlantName('');
      setShowPlantForm(false);
    } catch (err) {
      console.error(err);
    }
  };

  const handleTogglePlantStatus = async (plant) => {
    if (confirm(`Are you sure you want to ${plant.isActive ? 'deactivate' : 'activate'} ${plant.name}?`)) {
      try {
        await deletePlantMutation.mutateAsync(plant._id);
      } catch (err) {
        console.error(err);
      }
    }
  };

  return (
    <div className="space-y-5">
      {/* Title */}
      <div>
        <h1 className="text-xl font-bold text-slate-800">Freight Master & Rate Console</h1>
        <p className="text-sm text-slate-500 mt-0.5">Define fixed pickup plants, manage destinations, fixed KM, and automatic freight rates.</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-slate-100 p-1 rounded-xl w-fit">
        <button
          onClick={() => setActiveTab('rates')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
            activeTab === 'rates' ? 'bg-white text-brand shadow-sm shadow-black/5' : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          <DollarSign size={16} /> Rates Database
        </button>
        <button
          onClick={() => setActiveTab('plants')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
            activeTab === 'plants' ? 'bg-white text-brand shadow-sm shadow-black/5' : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          <MapPin size={16} /> Pickup Plants
        </button>
        <button
          onClick={() => setActiveTab('audit')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
            activeTab === 'audit' ? 'bg-white text-brand shadow-sm shadow-black/5' : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          <History size={16} /> Rate Audit Logs
        </button>
      </div>

      {/* Tab CONTENT: Rates Database */}
      {activeTab === 'rates' && (
        <div className="space-y-4">
          {/* Quick Plant Filter Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {/* All Plants Card */}
            <button
              type="button"
              onClick={() => setSelectedPlantFilter('')}
              className={`p-4 rounded-xl border text-left transition-all duration-200 ${
                selectedPlantFilter === ''
                  ? 'border-brand bg-brand/5 ring-2 ring-brand/10 shadow-sm'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-xs font-semibold uppercase tracking-wider ${selectedPlantFilter === '' ? 'text-brand' : 'text-slate-400'}`}>All Plants</span>
                <MapPin className={selectedPlantFilter === '' ? 'text-brand' : 'text-slate-400'} size={16} />
              </div>
              <p className="text-xl font-bold text-slate-800 mt-2">{rates.length}</p>
              <p className="text-xs text-slate-500 mt-0.5">Total Destinations</p>
            </button>

            {/* Individual Plant Cards */}
            {plants.filter(p => p.isActive).map(plant => {
              const count = rates.filter(r => r.pickupPlant?._id === plant._id).length;
              const isSelected = selectedPlantFilter === plant._id;
              return (
                <button
                  key={plant._id}
                  type="button"
                  onClick={() => setSelectedPlantFilter(plant._id)}
                  className={`p-4 rounded-xl border text-left transition-all duration-200 ${
                    isSelected
                      ? 'border-brand bg-brand/5 ring-2 ring-brand/10 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-semibold uppercase tracking-wider truncate max-w-[80%] ${isSelected ? 'text-brand' : 'text-slate-400'}`}>
                      {plant.name.replace(' Plant', '')}
                    </span>
                    <MapPin className={isSelected ? 'text-brand' : 'text-slate-400'} size={16} />
                  </div>
                  <p className="text-xl font-bold text-slate-800 mt-2">{count}</p>
                  <p className="text-xs text-slate-500 mt-0.5">Destinations</p>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 max-w-2xl">
              {/* Search */}
              <div className="relative flex-1 min-w-[200px]">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search destinations..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition bg-white"
                />
              </div>

              {/* Plant Filter */}
              <select
                value={selectedPlantFilter}
                onChange={(e) => setSelectedPlantFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none bg-white min-w-[150px]"
              >
                <option value="">-- All Pickup Plants --</option>
                {plants.filter(p => p.isActive).map(plant => (
                  <option key={plant._id} value={plant._id}>{plant.name}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                onClick={async () => {
                  await refetchRates();
                  toast.success('Rates database refreshed.');
                }}
                disabled={ratesLoading}
                className="p-2 border border-slate-200 hover:bg-slate-50 text-slate-650 rounded-lg transition-colors flex items-center justify-center bg-white"
                title="Refresh Rates"
              >
                <RefreshCw size={15} className={ratesLoading ? 'animate-spin' : ''} />
              </button>
              <button
                onClick={() => {
                  setRateForm({ destinationName: '', pickupPlant: '', km: '', freight342: '', freight525: '', loadingAmount: '', unloadingAmount342: '', unloadingAmount525: '', rate14_2kg: '', rate5kg: '', rate10kg: '', rate19kg: '' });
                  setShowRateModal(true);
                }}
                className="btn btn-primary btn-sm flex items-center gap-1.5"
              >
                <Plus size={16} /> Add Destination
              </button>
            </div>

          </div>

          {/* Table */}
          {ratesLoading ? (
            <div className="card py-12 text-center text-slate-400">Loading rates data...</div>
          ) : filteredRates.length === 0 ? (
            <div className="card py-16 text-center text-slate-400">
              <DollarSign size={40} className="mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-semibold">No freight rates found.</p>
              <p className="text-xs text-slate-400">Try adjusting your filters or add a new rate.</p>
            </div>
          ) : (
            <>
              <div className="card p-0 overflow-hidden border border-slate-200">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-left">
                    <tr>
                      <th className="px-4 py-3 font-semibold text-slate-500">Destination Agency</th>
                      <th className="px-4 py-3 font-semibold text-slate-500">Pickup Plant</th>
                      <th className="px-4 py-3 font-semibold text-slate-500 text-center">KM</th>
                      <th className="px-4 py-3 font-semibold text-slate-500 text-right">Freight (342 Cyl)</th>
                      <th className="px-4 py-3 font-semibold text-slate-500 text-right">Freight (525 Cyl)</th>

                      <th className="px-4 py-3 font-semibold text-slate-500 text-right">Unloading 342 (₹)</th>
                      <th className="px-4 py-3 font-semibold text-slate-500 text-right">Unloading 525 (₹)</th>
                      <th className="px-4 py-3 font-semibold text-slate-500 text-center">Status</th>
                      <th className="px-4 py-3 font-semibold text-slate-500 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedRates.map((rate) => (
                      <tr key={rate._id} className="hover:bg-slate-55/20 transition-colors">
                        <td className="px-4 py-3 font-medium text-slate-800">{rate.destinationName}</td>
                        <td className="px-4 py-3 text-slate-600">{rate.pickupPlant?.name || '—'}</td>
                        <td className="px-4 py-3 text-center text-slate-600 font-mono">
                          {rate.km === 0 ? <span className="px-2 py-0.5 bg-sky-50 text-sky-700 text-xs font-semibold rounded">LOCAL</span> : `${rate.km} km`}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-800">
                          {rate.freight342 > 0 ? (
                            `₹${rate.freight342.toLocaleString('en-IN')}`
                          ) : rate.freight525 > 0 ? (
                            <span className="text-slate-400 font-normal italic" title="Auto-calculated from 525 cylinders rate">
                              ₹{Math.round((rate.freight525 / 525) * 342).toLocaleString('en-IN')}
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-600 ml-1.5 not-italic align-middle">
                                Auto
                              </span>
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-800">
                          {rate.freight525 > 0 ? (
                            <span className="inline-flex items-center gap-1.5">
                              ₹{rate.freight525.toLocaleString('en-IN')}
                              {rate.customFreight525 > 0 && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-600 border border-amber-200" title={`Custom override: ₹${rate.customFreight525.toLocaleString('en-IN')}`}>
                                  Custom
                                </span>
                              )}
                            </span>
                          ) : rate.freight342 > 0 ? (
                            <span className="text-slate-400 font-normal italic" title="Auto-calculated from 342 cylinders rate">
                              ₹{Math.round((rate.freight342 / 342) * 525).toLocaleString('en-IN')}
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-600 ml-1.5 not-italic align-middle">
                                Auto
                              </span>
                            </span>
                          ) : '—'}
                        </td>

                        <td className="px-4 py-3 text-right font-semibold text-slate-800">
                          ₹{(rate.unloadingAmount342 !== undefined ? rate.unloadingAmount342 : (rate.unloadingAmount || 0)).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-800">
                          ₹{(rate.unloadingAmount525 !== undefined ? rate.unloadingAmount525 : (rate.unloadingAmount || 0)).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            rate.isActive ? 'bg-green-50 text-green-700' : 'bg-slate-100 text-slate-400'
                          }`}>
                            {rate.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleEditRate(rate)}
                              className="p-1 text-slate-400 hover:text-brand hover:bg-slate-100 rounded transition"
                              title="Edit Rate"
                            >
                              <Edit2 size={14} />
                            </button>
                            <button
                              onClick={() => handleToggleRateStatus(rate._id)}
                              className={`p-1 rounded transition ${
                                rate.isActive ? 'text-red-400 hover:text-red-600 hover:bg-red-50' : 'text-green-400 hover:text-green-600 hover:bg-green-50'
                              }`}
                              title={rate.isActive ? 'Deactivate' : 'Activate'}
                            >
                              {rate.isActive ? <XCircle size={14} /> : <CheckCircle size={14} />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {filteredRates.length > 0 && (
              <Pagination
                currentPage={page}
                totalPages={totalPages}
                totalEntries={filteredRates.length}
                onPageChange={setPage}
                entityLabel="rate(s)"
              />
            )}
          </>
        )}
        </div>
      )}

      {/* Tab CONTENT: Pickup Plants */}
      {activeTab === 'plants' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Plants List */}
          <div className="md:col-span-2 space-y-3">
            <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider">Configured Pickup Plants</h3>
            
            {plantsLoading ? (
              <div className="card py-6 text-center text-slate-400">Loading plants...</div>
            ) : plants.length === 0 ? (
              <div className="card py-6 text-center text-slate-400">No plants predefined.</div>
            ) : (
              <div className="card p-0 border border-slate-200 overflow-hidden">
                <ul className="divide-y divide-slate-100">
                  {plants.map((plant) => (
                    <li key={plant._id} className="flex items-center justify-between p-4 hover:bg-slate-55/20 transition-colors">
                      <div className="flex items-center gap-3">
                        <div className={`p-2 rounded-lg ${plant.isActive ? 'bg-brand/10 text-brand' : 'bg-slate-100 text-slate-400'}`}>
                          <MapPin size={18} />
                        </div>
                        <div>
                          <p className="font-semibold text-slate-800">{plant.name}</p>
                          <p className="text-xs text-slate-400">Predefined Station</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          plant.isActive ? 'bg-green-50 text-green-700' : 'bg-slate-100 text-slate-400'
                        }`}>
                          {plant.isActive ? 'Active' : 'Inactive'}
                        </span>
                        <button
                          onClick={() => handleTogglePlantStatus(plant)}
                          className={`btn btn-xs ${plant.isActive ? 'btn-secondary text-red-500 hover:bg-red-50' : 'btn-primary'}`}
                        >
                          {plant.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Add Plant Panel */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider">Quick Actions</h3>
            <div className="card">
              <h4 className="font-bold text-slate-800 mb-2 flex items-center gap-1.5">
                <Plus size={16} className="text-brand" /> Add New Plant
              </h4>
              <p className="text-xs text-slate-500 mb-4">Adding a new location creates a new origin plant available for trip calculations.</p>
              
              <form onSubmit={handlePlantSubmit} className="space-y-3">
                <div className="form-group">
                  <label className="form-label text-xs font-medium">Plant Name *</label>
                  <input
                    type="text"
                    placeholder="e.g. Halol Plant"
                    value={newPlantName}
                    onChange={(e) => setNewPlantName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition bg-white"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={createPlantMutation.isPending}
                  className="btn btn-primary btn-sm w-full"
                >
                  {createPlantMutation.isPending ? 'Adding Plant...' : 'Predefine Plant'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Tab CONTENT: Audit Logs */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider">Freight Rate Master Audit Logs</h3>
          
          {logsLoading ? (
            <div className="card py-12 text-center text-slate-400">Loading audit trail...</div>
          ) : logs.length === 0 ? (
            <div className="card py-16 text-center text-slate-400">
              <History size={40} className="mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-semibold">No audit logs recorded.</p>
              <p className="text-xs text-slate-400">Logs will appear automatically whenever freight rates are updated.</p>
            </div>
          ) : (
            <div className="card p-0 border border-slate-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 font-semibold text-slate-500"><Calendar size={13} className="inline mr-1" />Date & Time</th>
                      <th className="px-4 py-3 font-semibold text-slate-500">Destination</th>
                      <th className="px-4 py-3 font-semibold text-slate-500">Plant Origin</th>
                      <th className="px-4 py-3 font-semibold text-slate-500">Field Modified</th>
                      <th className="px-4 py-3 font-semibold text-slate-500 text-right">Previous Value</th>
                      <th className="px-4 py-3 font-semibold text-slate-500 text-right">New Value</th>
                      <th className="px-4 py-3 font-semibold text-slate-500">User</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {logs.map((log) => {
                      const fm = log.freightMaster || {};
                      const plantName = fm.pickupPlant?.name || '—';
                      return (
                        <tr key={log._id} className="hover:bg-slate-55/20 transition-colors">
                          <td className="px-4 py-3 font-mono text-slate-500">
                            {formatDateTime(log.timestamp)}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-800">{fm.destinationName || '—'}</td>
                          <td className="px-4 py-3 text-slate-600">{plantName}</td>
                          <td className="px-4 py-3 font-mono text-slate-600 text-xs">
                            <span className="px-2 py-0.5 bg-slate-100 rounded text-slate-700 capitalize font-medium">{log.changedField}</span>
                          </td>
                          <td className="px-4 py-3 text-right text-red-600 font-semibold">
                            {log.changedField === 'isActive' ? (log.previousValue ? 'Active' : 'Inactive') : (log.previousValue !== undefined ? log.previousValue : '—')}
                          </td>
                          <td className="px-4 py-3 text-right text-green-600 font-semibold">
                            {log.changedField === 'isActive' ? (log.newValue ? 'Active' : 'Inactive') : (log.newValue !== undefined ? log.newValue : '—')}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            <span className="font-semibold">{log.userName}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Dialog: Add / Edit Rate */}
      {showRateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white rounded-xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[calc(100vh-2rem)] animate-in fade-in zoom-in duration-200">
            <div className="flex items-center justify-between px-5 py-4 bg-slate-50 border-b border-slate-100 shrink-0">
              <h3 className="font-bold text-slate-800">{editingRate ? 'Modify Freight Rate' : 'Register Destination Rate'}</h3>
              <button
                onClick={() => setShowRateModal(false)}
                className="text-slate-400 hover:text-slate-600 transition"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleRateSubmit} className="p-5 space-y-4 overflow-y-auto min-h-0">
              {/* Destination Name */}
              <div className="form-group">
                <label className="form-label text-sm font-medium">Destination Agency/Location Name *</label>
                <input
                  type="text"
                  placeholder="e.g. UDAIPUR GAS"
                  value={rateForm.destinationName}
                  onChange={(e) => setRateForm({ ...rateForm, destinationName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition bg-white"
                  required
                />
              </div>

              {/* Pickup Plant */}
              <div className="form-group">
                <label className="form-label text-sm font-medium">Pickup Plant Location *</label>
                <select
                  value={rateForm.pickupPlant}
                  onChange={(e) => setRateForm({ ...rateForm, pickupPlant: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition bg-white"
                  required
                >
                  <option value="">-- Choose Origin Plant --</option>
                  {plants.filter(p => p.isActive).map(plant => (
                    <option key={plant._id} value={plant._id}>{plant.name}</option>
                  ))}
                </select>
              </div>

              {/* KM Distance */}
              <div className="form-group">
                <label className="form-label text-sm font-medium">Fixed Distance KM * (Enter 0 for local)</label>
                <input
                  type="number"
                  placeholder="e.g. 566"
                  value={rateForm.km}
                  onChange={(e) => setRateForm({ ...rateForm, km: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition bg-white"
                  min="0"
                  required
                />
              </div>

              {/* Rate per cylinder for 14.2kg */}
              <div className="form-group">
                <label className="form-label text-sm font-medium">Rate per cylinder for 14.2kg (₹)</label>
                <input
                  type="number"
                  placeholder="e.g. 72"
                  step="any"
                  value={rateForm.rate14_2kg}
                  onChange={handleCylinderRateChange}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition bg-white font-medium"
                  min="0"
                />
              </div>

              {/* Other Cylinder Rates (Auto-calculated) */}
              <div className="grid grid-cols-3 gap-3">
                <div className="form-group">
                  <label className="form-label text-xs font-medium text-slate-500">Rate for 5Kg (₹)</label>
                  <input
                    type="number"
                    value={rateForm.rate5kg}
                    readOnly
                    className="w-full px-3 py-2 text-sm border border-slate-100 rounded-lg bg-slate-50 outline-none text-slate-500"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label text-xs font-medium text-slate-500">Rate for 10Kg (₹)</label>
                  <input
                    type="number"
                    value={rateForm.rate10kg}
                    readOnly
                    className="w-full px-3 py-2 text-sm border border-slate-100 rounded-lg bg-slate-50 outline-none text-slate-500"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label text-xs font-medium text-slate-500">Rate for 19Kg (₹)</label>
                  <input
                    type="number"
                    value={rateForm.rate19kg}
                    readOnly
                    className="w-full px-3 py-2 text-sm border border-slate-100 rounded-lg bg-slate-50 outline-none text-slate-500"
                  />
                </div>
              </div>

              {/* Freight 342 */}
              <div className="form-group">
                <label className="form-label text-sm font-medium">Fixed Freight for 342 cylinders (₹) *</label>
                <input
                  type="number"
                  placeholder="e.g. 24608"
                  value={rateForm.freight342}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val !== '') {
                      const num = Number(val);
                      const computedCylinderRate = num / 342;
                      const rate14_2 = Math.round(computedCylinderRate * 100) / 100;
                      const r5 = Math.round(rate14_2 * 1.46 * 100) / 100;
                      const r10 = Math.round(rate14_2 * 1.46 * 100) / 100;
                      const r19 = Math.round(rate14_2 * 1.50 * 100) / 100;
                      setRateForm({
                        ...rateForm,
                        freight342: val,
                        freight525: String(Math.round(computedCylinderRate * 525)),
                        rate14_2kg: String(rate14_2),
                        rate5kg: String(r5),
                        rate10kg: String(r10),
                        rate19kg: String(r19)
                      });
                    } else {
                      setRateForm({
                        ...rateForm,
                        freight342: '',
                        freight525: '',
                        rate14_2kg: '',
                        rate5kg: '',
                        rate10kg: '',
                        rate19kg: ''
                      });
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition bg-white"
                  min="0"
                  required
                />
              </div>

              {/* Freight 525 */}
              <div className="form-group">
                <label className="form-label text-sm font-medium">Fixed Freight for 525 cylinders (₹) *</label>
                <input
                  type="number"
                  placeholder="e.g. 32989"
                  value={rateForm.freight525}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val !== '') {
                      const num = Number(val);
                      const computedCylinderRate = num / 525;
                      const rate14_2 = Math.round(computedCylinderRate * 100) / 100;
                      const r5 = Math.round(rate14_2 * 1.46 * 100) / 100;
                      const r10 = Math.round(rate14_2 * 1.46 * 100) / 100;
                      const r19 = Math.round(rate14_2 * 1.50 * 100) / 100;
                      setRateForm({
                        ...rateForm,
                        freight525: val,
                        freight342: String(Math.round(computedCylinderRate * 342)),
                        rate14_2kg: String(rate14_2),
                        rate5kg: String(r5),
                        rate10kg: String(r10),
                        rate19kg: String(r19)
                      });
                    } else {
                      setRateForm({
                        ...rateForm,
                        freight525: '',
                        freight342: '',
                        rate14_2kg: '',
                        rate5kg: '',
                        rate10kg: '',
                        rate19kg: ''
                      });
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition bg-white"
                  min="0"
                  required
                />
              </div>

              {/* Custom Freight for 525 Cylinders Override */}
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-sm font-semibold text-slate-700">Custom Freight for 525 Cylinders</label>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Override the auto-calculated value for trips using this destination.
                      <br />
                      <span className="text-amber-600 font-medium">Master value (₹{rateForm.freight525 || '—'}) is preserved unchanged.</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !useCustomFreight525Modal;
                      setUseCustomFreight525Modal(next);
                      if (!next) setRateForm(prev => ({ ...prev, customFreight525: '' }));
                    }}
                    className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      useCustomFreight525Modal ? 'bg-amber-500' : 'bg-slate-300'
                    }`}
                    title={useCustomFreight525Modal ? 'Disable custom freight' : 'Enable custom freight for 525 cyl'}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        useCustomFreight525Modal ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {useCustomFreight525Modal && (
                  <div>
                    <label className="form-label text-xs font-medium text-amber-700">Custom Freight Amount (₹) for 525 Cylinders</label>
                    <input
                      type="number"
                      min="0"
                      placeholder={`e.g. ${rateForm.freight525 || '0'}`}
                      value={rateForm.customFreight525}
                      onChange={(e) => setRateForm({ ...rateForm, customFreight525: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-amber-300 rounded-lg focus:ring-2 focus:ring-amber-400/20 outline-none transition bg-white font-semibold"
                    />
                    {rateForm.customFreight525 && rateForm.freight525 && Number(rateForm.customFreight525) !== Number(rateForm.freight525) && (
                      <p className="text-xs text-amber-600 mt-1">
                        Difference from master rate: {Number(rateForm.customFreight525) > Number(rateForm.freight525) ? '+' : ''}₹{(Number(rateForm.customFreight525) - Number(rateForm.freight525)).toLocaleString('en-IN')}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Unloading Amounts */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="form-group">
                  <label className="form-label text-sm font-medium">Unloading 342 (₹)</label>
                  <input
                    type="number"
                    placeholder="e.g. 300"
                    value={rateForm.unloadingAmount342}
                    onChange={(e) => setRateForm({ ...rateForm, unloadingAmount342: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition bg-white"
                    min="0"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label text-sm font-medium">Unloading 525 (₹)</label>
                  <input
                    type="number"
                    placeholder="e.g. 400"
                    value={rateForm.unloadingAmount525}
                    onChange={(e) => setRateForm({ ...rateForm, unloadingAmount525: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition bg-white"
                    min="0"
                  />
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowRateModal(false)}
                  className="btn btn-secondary btn-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createRateMutation.isPending || updateRateMutation.isPending}
                  className="btn btn-primary btn-sm"
                >
                  {editingRate ? 'Apply Modifications' : 'Create Rate Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
